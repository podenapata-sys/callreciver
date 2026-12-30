import "server-only";
import { googlePlacesKey, monthlySearchLimit, sampleMode } from "./config";
import { createGoogleDetailsFetcher, sampleDetailsFetcher, type DetailsFetcher } from "./places/details";
import { createGooglePageFetcher } from "./places/google";
import { samplePageFetcher } from "./places/sample";
import type { PageFetcher } from "./places/types";
import { PLACES_SERVICES, SAMPLE_SERVICES, type UsageService } from "./store/types";

type Setup = {
  sample: boolean;
  /** Every Places request (search pages and detail lookups) counts against one monthly limit. */
  group: readonly UsageService[];
  limit: number;
};

/** Search: which fetcher and which usage bucket the app uses right now. */
export function scoutSetup(): Setup & { fetchPage: PageFetcher; service: UsageService } {
  const sample = sampleMode();
  const limit = monthlySearchLimit();
  return sample
    ? { sample, fetchPage: samplePageFetcher, service: "sample_text_search", group: SAMPLE_SERVICES, limit }
    : { sample, fetchPage: createGooglePageFetcher(googlePlacesKey()), service: "places_text_search", group: PLACES_SERVICES, limit };
}

/** Live detail lookups for a saved lead. */
export function detailsSetup(): Setup & { fetchDetails: DetailsFetcher; service: UsageService } {
  const sample = sampleMode();
  const limit = monthlySearchLimit();
  return sample
    ? { sample, fetchDetails: sampleDetailsFetcher, service: "sample_place_details", group: SAMPLE_SERVICES, limit }
    : {
        sample,
        fetchDetails: createGoogleDetailsFetcher(googlePlacesKey()),
        service: "places_details",
        group: PLACES_SERVICES,
        limit,
      };
}
