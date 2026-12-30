import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { applyStatusChange, type Lead, type LeadPatch, type LeadStatus, type Outreach } from "../pipeline";
import { effectiveState, type Preview, type PreviewContent, type Template } from "../preview/content";
import {
  currentMonth,
  type ConsumeResult,
  type NewLead,
  type NewOutreach,
  type PublicPreview,
  type PublicReader,
  type Store,
  type UploadMime,
  type UsageService,
} from "./types";

type LocalData = {
  leads: Lead[];
  outreach: Outreach[];
  previews: Preview[];
  previewImages: { id: string; previewId: string; mime: UploadMime }[];
  apiUsage: { month: string; service: UsageService; requestCount: number }[];
};

/** Fills in fields added after a lead was first written (older local files). */
function normalizeLead(raw: Partial<Lead> & Pick<Lead, "id" | "placeId" | "niche" | "city" | "websiteState">): Lead {
  const created = raw.createdAt ?? new Date(0).toISOString();
  return {
    status: "new",
    verifiedName: null,
    verifiedPhone: null,
    verifiedEmail: null,
    verifiedAddress: null,
    verifiedServices: null,
    notes: null,
    nextFollowUp: null,
    dealUpfront: null,
    dealMonthly: null,
    currency: null,
    contactedAt: null,
    repliedAt: null,
    wonAt: null,
    doNotContact: false,
    updatedAt: created,
    ...raw,
    createdAt: created,
  };
}

/**
 * Development-only store: a JSON file, used when Supabase is not configured.
 * No login, no row level security, so it refuses to run in production.
 * Calls are serialised in-process so the usage check-and-count is atomic here.
 */
export function newSlug(): string {
  return crypto.randomBytes(16).toString("base64url"); // 128 bits, unguessable
}

export class LocalFileStore implements Store, PublicReader {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private read(): LocalData {
    if (!fs.existsSync(this.file)) return { leads: [], outreach: [], previews: [], previewImages: [], apiUsage: [] };
    const raw = JSON.parse(fs.readFileSync(this.file, "utf8")) as Partial<LocalData>;
    return {
      leads: (raw.leads ?? []).map(normalizeLead),
      outreach: raw.outreach ?? [],
      previews: raw.previews ?? [],
      previewImages: raw.previewImages ?? [],
      apiUsage: raw.apiUsage ?? [],
    };
  }

  private write(data: LocalData) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  private exclusive<T>(fn: () => T): Promise<T> {
    const run = this.queue.then(fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  consumeUsage(service: UsageService, group: readonly UsageService[], limit: number): Promise<ConsumeResult> {
    return this.exclusive(() => {
      const data = this.read();
      const month = currentMonth(this.now());
      const used = data.apiUsage
        .filter((u) => u.month === month && group.includes(u.service))
        .reduce((sum, u) => sum + u.requestCount, 0);
      if (used >= limit) return { allowed: false, used };
      const row = data.apiUsage.find((u) => u.month === month && u.service === service);
      if (row) row.requestCount += 1;
      else data.apiUsage.push({ month, service, requestCount: 1 });
      this.write(data);
      return { allowed: true, used: used + 1 };
    });
  }

  usageThisMonth(group: readonly UsageService[]): Promise<number> {
    return this.exclusive(() => {
      const month = currentMonth(this.now());
      return this.read()
        .apiUsage.filter((u) => u.month === month && group.includes(u.service))
        .reduce((sum, u) => sum + u.requestCount, 0);
    });
  }

  saveLead(lead: NewLead): Promise<{ created: boolean }> {
    return this.exclusive(() => {
      const data = this.read();
      if (data.leads.some((l) => l.placeId === lead.placeId)) return { created: false };
      const ts = this.now().toISOString();
      data.leads.push(normalizeLead({ ...lead, id: crypto.randomUUID(), createdAt: ts, updatedAt: ts }));
      this.write(data);
      return { created: true };
    });
  }

  savedPlaceIds(placeIds: string[]): Promise<Set<string>> {
    return this.exclusive(() => {
      const wanted = new Set(placeIds);
      return new Set(this.read().leads.map((l) => l.placeId).filter((id) => wanted.has(id)));
    });
  }

  listLeads(): Promise<Lead[]> {
    return this.exclusive(() => this.read().leads);
  }

  getLead(id: string): Promise<Lead | null> {
    return this.exclusive(() => this.read().leads.find((l) => l.id === id) ?? null);
  }

  updateLead(id: string, patch: LeadPatch): Promise<Lead | null> {
    return this.exclusive(() => {
      const data = this.read();
      const lead = data.leads.find((l) => l.id === id);
      if (!lead) return null;
      Object.assign(lead, patch, { updatedAt: this.now().toISOString() });
      this.write(data);
      return lead;
    });
  }

  setLeadStatus(id: string, status: LeadStatus, now: Date = this.now()): Promise<Lead | null> {
    return this.exclusive(() => {
      const data = this.read();
      const lead = data.leads.find((l) => l.id === id);
      if (!lead) return null;
      Object.assign(lead, applyStatusChange(lead, status, now), { updatedAt: now.toISOString() });
      this.write(data);
      return lead;
    });
  }

  listOutreach(leadId: string): Promise<Outreach[]> {
    return this.exclusive(() =>
      this.read()
        .outreach.filter((o) => o.leadId === leadId)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    );
  }

  addOutreach(entry: NewOutreach): Promise<Outreach> {
    return this.exclusive(() => {
      const data = this.read();
      if (!data.leads.some((l) => l.id === entry.leadId)) throw new Error("Lead not found");
      const row: Outreach = { ...entry, id: crypto.randomUUID(), createdAt: this.now().toISOString() };
      data.outreach.push(row);
      this.write(data);
      return row;
    });
  }

  getOutreach(id: string): Promise<Outreach | null> {
    return this.exclusive(() => this.read().outreach.find((o) => o.id === id) ?? null);
  }

  markOutreachSent(id: string, sentAt: string): Promise<Outreach | null> {
    return this.exclusive(() => {
      const data = this.read();
      const o = data.outreach.find((x) => x.id === id);
      if (!o) return null;
      o.sentAt = sentAt;
      this.write(data);
      return o;
    });
  }

  private uploadPath(id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("bad image id");
    return path.join(path.dirname(this.file), "uploads", id);
  }

  getPreviewByLead(leadId: string): Promise<Preview | null> {
    return this.exclusive(() => this.read().previews.find((p) => p.leadId === leadId) ?? null);
  }

  getPreview(id: string): Promise<Preview | null> {
    return this.exclusive(() => this.read().previews.find((p) => p.id === id) ?? null);
  }

  createPreview(input: { leadId: string; template: Template; content: PreviewContent }): Promise<Preview> {
    return this.exclusive(() => {
      const data = this.read();
      if (!data.leads.some((l) => l.id === input.leadId)) throw new Error("Lead not found");
      if (data.previews.some((p) => p.leadId === input.leadId)) throw new Error("This lead already has a preview");
      const ts = this.now().toISOString();
      const row: Preview = {
        id: crypto.randomUUID(),
        leadId: input.leadId,
        slug: newSlug(),
        template: input.template,
        content: input.content,
        status: "draft",
        expiresAt: null,
        viewCount: 0,
        lastViewedAt: null,
        createdAt: ts,
        updatedAt: ts,
      };
      data.previews.push(row);
      this.write(data);
      return row;
    });
  }

  savePreview(id: string, input: { template: Template; content: PreviewContent }): Promise<Preview | null> {
    return this.exclusive(() => {
      const data = this.read();
      const p = data.previews.find((x) => x.id === id);
      if (!p) return null;
      Object.assign(p, input, { updatedAt: this.now().toISOString() });
      this.write(data);
      return p;
    });
  }

  setPreviewStatus(id: string, status: "draft" | "live", expiresAt: string | null): Promise<Preview | null> {
    return this.exclusive(() => {
      const data = this.read();
      const p = data.previews.find((x) => x.id === id);
      if (!p) return null;
      Object.assign(p, { status, expiresAt, updatedAt: this.now().toISOString() });
      this.write(data);
      return p;
    });
  }

  addUpload(previewId: string, file: { mime: UploadMime; bytes: Buffer }): Promise<{ id: string }> {
    return this.exclusive(() => {
      const data = this.read();
      if (!data.previews.some((p) => p.id === previewId)) throw new Error("Preview not found");
      const id = crypto.randomUUID();
      fs.mkdirSync(path.dirname(this.uploadPath(id)), { recursive: true });
      fs.writeFileSync(this.uploadPath(id), file.bytes);
      data.previewImages.push({ id, previewId, mime: file.mime });
      this.write(data);
      return { id };
    });
  }

  getUpload(id: string): Promise<{ mime: UploadMime; bytes: Buffer } | null> {
    return this.exclusive(() => {
      const meta = this.read().previewImages.find((i) => i.id === id);
      if (!meta || !fs.existsSync(this.uploadPath(id))) return null;
      return { mime: meta.mime, bytes: fs.readFileSync(this.uploadPath(id)) };
    });
  }

  deleteUpload(id: string): Promise<void> {
    return this.exclusive(() => {
      const data = this.read();
      data.previewImages = data.previewImages.filter((i) => i.id !== id);
      this.write(data);
      fs.rmSync(this.uploadPath(id), { force: true });
    });
  }

  // ---- public reader: live previews only ----

  getPublicPreview(slug: string): Promise<PublicPreview | null> {
    return this.exclusive(() => {
      const p = this.read().previews.find((x) => x.slug === slug);
      if (!p) return null;
      const state = effectiveState(p, this.now());
      if (state === "live") return { state: "live", template: p.template, content: p.content };
      if (state === "expired") return { state: "expired" };
      return null; // drafts are invisible
    });
  }

  getPublicImage(slug: string, imageId: string): Promise<{ mime: UploadMime; bytes: Buffer } | null> {
    return this.exclusive(() => {
      const data = this.read();
      const p = data.previews.find((x) => x.slug === slug);
      if (!p || effectiveState(p, this.now()) !== "live") return null;
      const meta = data.previewImages.find((i) => i.id === imageId && i.previewId === p.id);
      if (!meta || !fs.existsSync(this.uploadPath(meta.id))) return null;
      return { mime: meta.mime, bytes: fs.readFileSync(this.uploadPath(meta.id)) };
    });
  }

  recordView(slug: string): Promise<void> {
    return this.exclusive(() => {
      const data = this.read();
      const p = data.previews.find((x) => x.slug === slug);
      if (!p || effectiveState(p, this.now()) !== "live") return;
      p.viewCount += 1;
      p.lastViewedAt = this.now().toISOString();
      this.write(data);
    });
  }

  /** For tests. */
  countLeads(): Promise<number> {
    return this.exclusive(() => this.read().leads.length);
  }
}
