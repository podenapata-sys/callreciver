import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { applyStatusChange, type Lead, type LeadPatch, type LeadStatus, type Outreach } from "../pipeline";
import type { ConsumeResult, NewLead, NewOutreach, Store, UsageService } from "./types";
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
}

const LEAD_COLUMNS =
  "id, place_id, niche, city, status, website_state, verified_name, verified_phone, verified_email, verified_address, verified_services, notes, next_follow_up, deal_upfront, deal_monthly, currency, contacted_at, replied_at, won_at, created_at, updated_at";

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
