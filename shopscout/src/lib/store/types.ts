import type { WebsiteState } from "../website-state";

/** api_usage.service values. Sample searches have their own bucket so testing never eats real quota. */
export const PLACES_SERVICES = ["places_text_search", "places_details"] as const;
export const SAMPLE_SERVICES = ["sample_text_search"] as const;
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
}

/** Billing months are counted in UTC: "2026-12". */
export function currentMonth(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}
