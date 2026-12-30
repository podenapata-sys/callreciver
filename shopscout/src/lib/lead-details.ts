import type { DetailsFetcher, PlaceDetails } from "./places/details";
import type { Store, UsageService } from "./store/types";

export type DetailsResult =
  | { kind: "ok"; details: PlaceDetails; used: number }
  | { kind: "blocked"; used: number; limit: number }
  | { kind: "not_found"; used: number }
  | { kind: "skipped"; reason: string }
  | { kind: "error"; message: string; used: number };

/**
 * Fetches one lead's Google details live. Counts the request first and refuses
 * at the monthly limit, the same way searches do. Nothing is stored.
 */
export async function loadLeadDetails(
  placeId: string,
  deps: { store: Store; fetchDetails: DetailsFetcher; service: UsageService; group: readonly UsageService[]; limit: number; sample: boolean },
): Promise<DetailsResult> {
  const isSampleId = placeId.startsWith("sample_");
  if (!deps.sample && isSampleId) {
    return { kind: "skipped", reason: "This is a sample business, so there is nothing to look up on Google." };
  }

  const consumed = await deps.store.consumeUsage(deps.service, deps.group, deps.limit);
  if (!consumed.allowed) return { kind: "blocked", used: consumed.used, limit: deps.limit };

  try {
    const details = await deps.fetchDetails(placeId);
    return details ? { kind: "ok", details, used: consumed.used } : { kind: "not_found", used: consumed.used };
  } catch (err) {
    const message = err instanceof Error && err.name === "PlacesApiError" ? err.message : "Could not load Google details.";
    return { kind: "error", message, used: consumed.used };
  }
}
