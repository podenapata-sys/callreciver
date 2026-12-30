import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyStatusChange, type Lead, type LeadPatch, type LeadStatus, type Outreach } from "../pipeline";
import crypto from "node:crypto";
import { ContentSchema, type Preview, type PreviewContent, type Template } from "../preview/content";
import type { ConsumeResult, NewLead, NewOutreach, PublicPreview, PublicReader, Store, UploadMime, UsageService } from "./types";
import { currentMonth } from "./types";

/**
 * Supabase store. Uses the signed-in user's session (publishable key + cookies),
 * never the service role key, so row level security applies to every query.
 */
export class SupabaseStore implements Store {
  constructor(
    private readonly db: SupabaseClient,
    private readonly ownerId: string,
  ) {}

  async consumeUsage(service: UsageService, group: readonly UsageService[], limit: number): Promise<ConsumeResult> {
    const { data, error } = await this.db.rpc("consume_api_usage", {
      p_service: service,
      p_group: [...group],
      p_limit: limit,
    });
    if (error) throw new Error(`Usage check failed: ${error.message}`);
    const row = (Array.isArray(data) ? data[0] : data) as { allowed: boolean; used: number } | undefined;
    if (!row) throw new Error("Usage check returned nothing");
    return { allowed: row.allowed, used: row.used };
  }

  async usageThisMonth(group: readonly UsageService[]): Promise<number> {
    const { data, error } = await this.db
      .from("api_usage")
      .select("request_count")
      .eq("month", currentMonth())
      .in("service", [...group]);
    if (error) throw new Error(`Usage read failed: ${error.message}`);
    return (data ?? []).reduce((sum, r) => sum + (r.request_count as number), 0);
  }

  async saveLead(lead: NewLead): Promise<{ created: boolean }> {
    const { data, error } = await this.db
      .from("leads")
      .upsert(
        {
          owner_id: this.ownerId,
          place_id: lead.placeId,
          niche: lead.niche,
          city: lead.city,
          website_state: lead.websiteState,
        },
        { onConflict: "owner_id,place_id", ignoreDuplicates: true },
      )
      .select("id");
    if (error) throw new Error(`Saving lead failed: ${error.message}`);
    return { created: (data ?? []).length > 0 };
  }

  async savedPlaceIds(placeIds: string[]): Promise<Set<string>> {
    if (placeIds.length === 0) return new Set();
    const { data, error } = await this.db.from("leads").select("place_id").in("place_id", placeIds);
    if (error) throw new Error(`Reading saved leads failed: ${error.message}`);
    return new Set((data ?? []).map((r) => r.place_id as string));
  }

  async listLeads(): Promise<Lead[]> {
    const { data, error } = await this.db.from("leads").select(LEAD_COLUMNS).order("updated_at", { ascending: false });
    if (error) throw new Error(`Reading leads failed: ${error.message}`);
    return (data ?? []).map(toLead);
  }

  async getLead(id: string): Promise<Lead | null> {
    const { data, error } = await this.db.from("leads").select(LEAD_COLUMNS).eq("id", id).maybeSingle();
    if (error) {
      if (error.code === "22P02") return null; // not a valid uuid
      throw new Error(`Reading lead failed: ${error.message}`);
    }
    return data ? toLead(data) : null;
  }

  async updateLead(id: string, patch: LeadPatch): Promise<Lead | null> {
    const row: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) row[PATCH_COLUMNS[key as keyof LeadPatch]] = value;
    }
    const { data, error } = await this.db.from("leads").update(row).eq("id", id).select(LEAD_COLUMNS).maybeSingle();
    if (error) throw new Error(`Updating lead failed: ${error.message}`);
    return data ? toLead(data) : null;
  }

  async setLeadStatus(id: string, status: LeadStatus, now: Date = new Date()): Promise<Lead | null> {
    const lead = await this.getLead(id);
    if (!lead) return null;
    const next = applyStatusChange(lead, status, now);
    const { data, error } = await this.db
      .from("leads")
      .update({ status: next.status, contacted_at: next.contactedAt, replied_at: next.repliedAt, won_at: next.wonAt })
      .eq("id", id)
      .select(LEAD_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(`Changing status failed: ${error.message}`);
    return data ? toLead(data) : null;
  }

  async listOutreach(leadId: string): Promise<Outreach[]> {
    const { data, error } = await this.db
      .from("outreach")
      .select("id, lead_id, channel, draft, sent_at, outcome, created_at")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(`Reading outreach failed: ${error.message}`);
    return (data ?? []).map(toOutreach);
  }

  async addOutreach(entry: NewOutreach): Promise<Outreach> {
    const { data, error } = await this.db
      .from("outreach")
      .insert({
        owner_id: this.ownerId,
        lead_id: entry.leadId,
        channel: entry.channel,
        draft: entry.draft,
        sent_at: entry.sentAt,
        outcome: entry.outcome,
      })
      .select("id, lead_id, channel, draft, sent_at, outcome, created_at")
      .single();
    if (error) throw new Error(`Logging outreach failed: ${error.message}`);
    return toOutreach(data);
  }

  async getOutreach(id: string): Promise<Outreach | null> {
    const { data, error } = await this.db
      .from("outreach")
      .select("id, lead_id, channel, draft, sent_at, outcome, created_at")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      if (error.code === "22P02") return null;
      throw new Error(`Reading outreach failed: ${error.message}`);
    }
    return data ? toOutreach(data) : null;
  }

  async markOutreachSent(id: string, sentAt: string): Promise<Outreach | null> {
    const { data, error } = await this.db
      .from("outreach")
      .update({ sent_at: sentAt })
      .eq("id", id)
      .select("id, lead_id, channel, draft, sent_at, outcome, created_at")
      .maybeSingle();
    if (error) throw new Error(`Marking sent failed: ${error.message}`);
    return data ? toOutreach(data) : null;
  }

  async getPreviewByLead(leadId: string): Promise<Preview | null> {
    const { data, error } = await this.db.from("previews").select(PREVIEW_COLUMNS).eq("lead_id", leadId).maybeSingle();
    if (error) throw new Error(`Reading preview failed: ${error.message}`);
    return data ? toPreview(data) : null;
  }

  async getPreview(id: string): Promise<Preview | null> {
    const { data, error } = await this.db.from("previews").select(PREVIEW_COLUMNS).eq("id", id).maybeSingle();
    if (error) {
      if (error.code === "22P02") return null;
      throw new Error(`Reading preview failed: ${error.message}`);
    }
    return data ? toPreview(data) : null;
  }

  async createPreview(input: { leadId: string; template: Template; content: PreviewContent }): Promise<Preview> {
    const { data, error } = await this.db
      .from("previews")
      .insert({
        owner_id: this.ownerId,
        lead_id: input.leadId,
        slug: crypto.randomBytes(16).toString("base64url"),
        template: input.template,
        content: input.content,
        status: "draft",
      })
      .select(PREVIEW_COLUMNS)
      .single();
    if (error) throw new Error(error.code === "23505" ? "This lead already has a preview" : `Creating preview failed: ${error.message}`);
    return toPreview(data);
  }

  async savePreview(id: string, input: { template: Template; content: PreviewContent }): Promise<Preview | null> {
    const { data, error } = await this.db
      .from("previews")
      .update({ template: input.template, content: input.content })
      .eq("id", id)
      .select(PREVIEW_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(`Saving preview failed: ${error.message}`);
    return data ? toPreview(data) : null;
  }

  async setPreviewStatus(id: string, status: "draft" | "live", expiresAt: string | null): Promise<Preview | null> {
    const { data, error } = await this.db
      .from("previews")
      .update({ status, expires_at: expiresAt })
      .eq("id", id)
      .select(PREVIEW_COLUMNS)
      .maybeSingle();
    if (error) throw new Error(`Publishing failed: ${error.message}`);
    return data ? toPreview(data) : null;
  }

  async addUpload(previewId: string, file: { mime: UploadMime; bytes: Buffer }): Promise<{ id: string }> {
    const { data, error } = await this.db
      .from("preview_images")
      .insert({ owner_id: this.ownerId, preview_id: previewId, mime: file.mime, bytes: toByteaHex(file.bytes) })
      .select("id")
      .single();
    if (error) throw new Error(`Upload failed: ${error.message}`);
    return { id: String(data.id) };
  }

  async getUpload(id: string): Promise<{ mime: UploadMime; bytes: Buffer } | null> {
    const { data, error } = await this.db.from("preview_images").select("mime, bytes").eq("id", id).maybeSingle();
    if (error) {
      if (error.code === "22P02") return null;
      throw new Error(`Reading image failed: ${error.message}`);
    }
    return data ? { mime: data.mime as UploadMime, bytes: fromBytea(data.bytes) } : null;
  }

  async deleteUpload(id: string): Promise<void> {
    const { error } = await this.db.from("preview_images").delete().eq("id", id);
    if (error && error.code !== "22P02") throw new Error(`Deleting image failed: ${error.message}`);
  }
}

const LEAD_COLUMNS =
  "id, place_id, niche, city, status, website_state, verified_name, verified_phone, verified_email, verified_address, verified_services, notes, next_follow_up, deal_upfront, deal_monthly, currency, contacted_at, replied_at, won_at, do_not_contact, created_at, updated_at";

const PATCH_COLUMNS: Record<keyof LeadPatch, string> = {
  websiteState: "website_state",
  verifiedName: "verified_name",
  verifiedPhone: "verified_phone",
  verifiedEmail: "verified_email",
  verifiedAddress: "verified_address",
  verifiedServices: "verified_services",
  notes: "notes",
  nextFollowUp: "next_follow_up",
  dealUpfront: "deal_upfront",
  dealMonthly: "deal_monthly",
  currency: "currency",
  doNotContact: "do_not_contact",
};

type Row = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

function toLead(r: Row): Lead {
  return {
    id: String(r.id),
    placeId: String(r.place_id),
    niche: String(r.niche),
    city: String(r.city),
    status: r.status as Lead["status"],
    websiteState: r.website_state as Lead["websiteState"],
    verifiedName: str(r.verified_name),
    verifiedPhone: str(r.verified_phone),
    verifiedEmail: str(r.verified_email),
    verifiedAddress: str(r.verified_address),
    verifiedServices: str(r.verified_services),
    notes: str(r.notes),
    nextFollowUp: str(r.next_follow_up),
    dealUpfront: num(r.deal_upfront),
    dealMonthly: num(r.deal_monthly),
    currency: str(r.currency),
    contactedAt: str(r.contacted_at),
    repliedAt: str(r.replied_at),
    wonAt: str(r.won_at),
    doNotContact: r.do_not_contact === true,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

function toOutreach(r: Row): Outreach {
  return {
    id: String(r.id),
    leadId: String(r.lead_id),
    channel: r.channel as Outreach["channel"],
    draft: String(r.draft),
    sentAt: str(r.sent_at),
    outcome: str(r.outcome),
    createdAt: String(r.created_at),
  };
}

/**
 * Public reader for /p/[slug]: publishable key, no session, and only the three
 * security-definer functions. It cannot read any table directly.
 */
export class SupabasePublicReader implements PublicReader {
  constructor(private readonly db: SupabaseClient) {}

  async getPublicPreview(slug: string): Promise<PublicPreview | null> {
    const { data, error } = await this.db.rpc("get_public_preview", { p_slug: slug });
    if (error) throw new Error(`Reading preview failed: ${error.message}`);
    if (!data) return null;
    const row = data as { state: string; template?: Template; content?: unknown };
    if (row.state === "expired") return { state: "expired" };
    const content = ContentSchema.safeParse(row.content);
    if (row.state !== "live" || !content.success || !row.template) return null;
    return { state: "live", template: row.template, content: content.data };
  }

  async getPublicImage(slug: string, imageId: string): Promise<{ mime: UploadMime; bytes: Buffer } | null> {
    const { data, error } = await this.db.rpc("get_public_preview_image", { p_slug: slug, p_image_id: imageId });
    if (error) {
      if (error.code === "22P02") return null;
      throw new Error(`Reading image failed: ${error.message}`);
    }
    const row = (Array.isArray(data) ? data[0] : data) as { mime: string; bytes: unknown } | undefined;
    return row ? { mime: row.mime as UploadMime, bytes: fromBytea(row.bytes) } : null;
  }

  async recordView(slug: string): Promise<void> {
    await this.db.rpc("record_preview_view", { p_slug: slug });
  }
}

const PREVIEW_COLUMNS = "id, lead_id, slug, template, content, status, expires_at, view_count, last_viewed_at, created_at, updated_at";

function toPreview(r: Row): Preview {
  return {
    id: String(r.id),
    leadId: String(r.lead_id),
    slug: String(r.slug),
    template: r.template as Template,
    content: ContentSchema.parse(r.content),
    status: r.status as Preview["status"],
    expiresAt: str(r.expires_at),
    viewCount: Number(r.view_count ?? 0),
    lastViewedAt: str(r.last_viewed_at),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

/** PostgREST sends and returns bytea as a "\\x..." hex string. */
export function toByteaHex(bytes: Buffer): string {
  return `\\x${bytes.toString("hex")}`;
}
export function fromBytea(v: unknown): Buffer {
  const s = String(v ?? "");
  return s.startsWith("\\x") ? Buffer.from(s.slice(2), "hex") : Buffer.from(s, "base64");
}
