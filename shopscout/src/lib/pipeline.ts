import type { WebsiteState } from "./website-state";

export const LEAD_STATUSES = ["new", "contacted", "replied", "meeting", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const STATUS_LABEL: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  replied: "Replied",
  meeting: "Meeting",
  won: "Won",
  lost: "Lost",
};

export type Lead = {
  id: string;
  placeId: string;
  niche: string;
  city: string;
  status: LeadStatus;
  websiteState: WebsiteState;
  verifiedName: string | null;
  verifiedPhone: string | null;
  verifiedEmail: string | null;
  verifiedAddress: string | null;
  verifiedServices: string | null;
  notes: string | null;
  nextFollowUp: string | null; // YYYY-MM-DD
  dealUpfront: number | null;
  dealMonthly: number | null;
  currency: string | null;
  contactedAt: string | null;
  repliedAt: string | null;
  wonAt: string | null;
  /** Hides the lead from all outreach. */
  doNotContact: boolean;
  createdAt: string;
  updatedAt: string;
};

export const OUTREACH_CHANNELS = ["email", "whatsapp", "call"] as const;
export type OutreachChannel = (typeof OUTREACH_CHANNELS)[number];
export const CHANNEL_LABEL: Record<OutreachChannel, string> = { email: "Email", whatsapp: "WhatsApp", call: "Call" };

export type Outreach = {
  id: string;
  leadId: string;
  channel: OutreachChannel;
  draft: string;
  sentAt: string | null;
  outcome: string | null;
  createdAt: string;
};

/** Fields the lead page can change by hand. */
export type LeadPatch = Partial<
  Pick<
    Lead,
    | "websiteState"
    | "verifiedName"
    | "verifiedPhone"
    | "verifiedEmail"
    | "verifiedAddress"
    | "verifiedServices"
    | "notes"
    | "nextFollowUp"
    | "dealUpfront"
    | "dealMonthly"
    | "currency"
    | "doNotContact"
  >
>;

export type StagePatch = Pick<Lead, "status" | "contactedAt" | "repliedAt" | "wonAt">;

const STAGES = [
  { status: "contacted", field: "contactedAt" },
  { status: "replied", field: "repliedAt" },
  { status: "won", field: "wonAt" },
] as const;
const RANK: Record<Exclude<LeadStatus, "lost">, number> = { new: 0, contacted: 1, replied: 2, meeting: 3, won: 4 };
const STAGE_RANK = { contactedAt: 1, repliedAt: 2, wonAt: 4 } as const;

/**
 * Moves a lead to `next` and keeps the stage dates honest:
 * - reaching a stage (even by skipping ahead) stamps every stage up to it, once;
 * - moving back below a stage clears it, so a mistaken click doesn't inflate Numbers;
 * - `lost` keeps whatever stages the lead already reached.
 */
export function applyStatusChange(lead: StagePatch, next: LeadStatus, now: Date): StagePatch {
  const out: StagePatch = { status: next, contactedAt: lead.contactedAt, repliedAt: lead.repliedAt, wonAt: lead.wonAt };
  if (next === "lost") return out;
  const rank = RANK[next];
  for (const s of STAGES) {
    if (STAGE_RANK[s.field] <= rank) out[s.field] ??= now.toISOString();
    else out[s.field] = null;
  }
  return out;
}

/** Today's date as YYYY-MM-DD in the given time zone (default Asia/Dhaka). */
export function todayIn(timeZone = "Asia/Dhaka", now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** A follow-up is overdue when its date is before today and the lead is still open. */
export function isOverdue(lead: Pick<Lead, "nextFollowUp" | "status">, today: string): boolean {
  return Boolean(lead.nextFollowUp) && lead.nextFollowUp! < today && lead.status !== "won" && lead.status !== "lost";
}

/** Card order inside a column: overdue first, then soonest follow-up, then newest. */
export function sortForColumn<T extends Pick<Lead, "nextFollowUp" | "status" | "updatedAt">>(leads: T[], today: string): T[] {
  return [...leads].sort((a, b) => {
    const od = Number(isOverdue(b, today)) - Number(isOverdue(a, today));
    if (od) return od;
    if (a.nextFollowUp !== b.nextFollowUp) {
      if (!a.nextFollowUp) return 1;
      if (!b.nextFollowUp) return -1;
      return a.nextFollowUp < b.nextFollowUp ? -1 : 1;
    }
    return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0;
  });
}

export type Numbers = {
  contacted: number;
  replied: number;
  won: number;
  /** Won deals only, summed per currency. */
  upfront: Record<string, number>;
  monthly: Record<string, number>;
};

export function computeNumbers(leads: Pick<Lead, "status" | "contactedAt" | "repliedAt" | "wonAt" | "dealUpfront" | "dealMonthly" | "currency">[]): Numbers {
  const n: Numbers = { contacted: 0, replied: 0, won: 0, upfront: {}, monthly: {} };
  for (const l of leads) {
    if (l.contactedAt) n.contacted += 1;
    if (l.repliedAt) n.replied += 1;
    if (l.status === "won") {
      n.won += 1;
      const cur = l.currency || "—";
      if (l.dealUpfront) n.upfront[cur] = round2((n.upfront[cur] ?? 0) + l.dealUpfront);
      if (l.dealMonthly) n.monthly[cur] = round2((n.monthly[cur] ?? 0) + l.dealMonthly);
    }
  }
  return n;
}

function round2(x: number) {
  return Math.round(x * 100) / 100;
}

/** Leads have no Google name stored (data rule), so the title is my verified name or the search context. */
export function leadTitle(lead: Pick<Lead, "verifiedName" | "niche" | "city">): string {
  return lead.verifiedName?.trim() || `Unnamed ${lead.niche} · ${lead.city}`;
}

export function formatMoney(amount: number, currency: string | null): string {
  const n = amount.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return currency && currency !== "—" ? `${currency} ${n}` : n;
}

/** "2026-12-31" -> "31 Dec 2026" (date only, no time zone shift). */
export function formatDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "2026-12-31" + 3 days -> "2027-01-03" (calendar days, no time zone shift). */
export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const FOLLOW_UP_DAYS = 3;

/**
 * After I mark a message sent: a new lead becomes contacted, and the follow-up is
 * set 3 days from today. A lead already further along keeps its status (moving it
 * back would undo stages it reached).
 */
export function afterSent(lead: Pick<Lead, "status">, today: string): { status: LeadStatus | null; nextFollowUp: string } {
  return { status: lead.status === "new" ? "contacted" : null, nextFollowUp: addDays(today, FOLLOW_UP_DAYS) };
}
