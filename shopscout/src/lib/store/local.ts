import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { applyStatusChange, type Lead, type LeadPatch, type LeadStatus, type Outreach } from "../pipeline";
import { currentMonth, type ConsumeResult, type NewLead, type NewOutreach, type Store, type UsageService } from "./types";

type LocalData = {
  leads: Lead[];
  outreach: Outreach[];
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
export class LocalFileStore implements Store {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private read(): LocalData {
    if (!fs.existsSync(this.file)) return { leads: [], outreach: [], apiUsage: [] };
    const raw = JSON.parse(fs.readFileSync(this.file, "utf8")) as Partial<LocalData>;
    return {
      leads: (raw.leads ?? []).map(normalizeLead),
      outreach: raw.outreach ?? [],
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

  /** For tests. */
  countLeads(): Promise<number> {
    return this.exclusive(() => this.read().leads.length);
  }
}
