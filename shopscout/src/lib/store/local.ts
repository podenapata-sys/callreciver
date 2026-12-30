import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { currentMonth, type ConsumeResult, type NewLead, type Store, type UsageService } from "./types";

type LocalLead = NewLead & { id: string; status: "new"; createdAt: string };
type LocalData = {
  leads: LocalLead[];
  apiUsage: { month: string; service: UsageService; requestCount: number }[];
};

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
    if (!fs.existsSync(this.file)) return { leads: [], apiUsage: [] };
    return JSON.parse(fs.readFileSync(this.file, "utf8")) as LocalData;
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
      data.leads.push({ ...lead, id: crypto.randomUUID(), status: "new", createdAt: this.now().toISOString() });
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

  /** For tests and the dev page. */
  countLeads(): Promise<number> {
    return this.exclusive(() => this.read().leads.length);
  }
}
