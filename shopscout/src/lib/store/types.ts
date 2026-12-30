import type { WebsiteState } from "../website-state";
import type { Lead, LeadPatch, LeadStatus, Outreach, OutreachChannel } from "../pipeline";

/** api_usage.service values. Sample searches have their own bucket so testing never eats real quota. */
export const PLACES_SERVICES = ["places_text_search", "places_details"] as const;
export const SAMPLE_SERVICES = ["sample_text_search", "sample_place_details"] as const;
export type UsageService = (typeof PLACES_SERVICES)[number] | (typeof SAMPLE_SERVICES)[number];

export type NewLead = {
  placeId: string;
  niche: string;
  city: string;
  websiteState: WebsiteState;
};

export type ConsumeResult = { allowed: boolean; used: number };

export interface Store {
  /**
   * Atomically count one request for `service` this month, unless the total across
   * `group` has already reached `limit`. Returns whether the request may go ahead.
   */
  consumeUsage(service: UsageService, group: readonly UsageService[], limit: number): Promise<ConsumeResult>;
  /** Requests used this month across `group`. */
  usageThisMonth(group: readonly UsageService[]): Promise<number>;
  /** Saves a lead. Saving the same place_id again does nothing. */
  saveLead(lead: NewLead): Promise<{ created: boolean }>;
  /** Which of these place IDs are already saved as leads. */
  savedPlaceIds(placeIds: string[]): Promise<Set<string>>;

  listLeads(): Promise<Lead[]>;
  getLead(id: string): Promise<Lead | null>;
  /** Hand-edited fields. Returns the updated lead, or null if it doesn't exist. */
  updateLead(id: string, patch: LeadPatch): Promise<Lead | null>;
  /** Changes status and stamps/clears stage dates (see applyStatusChange). */
  setLeadStatus(id: string, status: LeadStatus, now?: Date): Promise<Lead | null>;

  listOutreach(leadId: string): Promise<Outreach[]>;
  addOutreach(entry: NewOutreach): Promise<Outreach>;
}

export type NewOutreach = {
  leadId: string;
  channel: OutreachChannel;
  draft: string;
  sentAt: string | null;
  outcome: string | null;
};

/** Billing months are counted in UTC: "2026-12". */
export function currentMonth(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}
