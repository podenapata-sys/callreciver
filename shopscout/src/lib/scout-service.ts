import "server-only";
import { googlePlacesKey, monthlySearchLimit, sampleMode } from "./config";
import { createGooglePageFetcher } from "./places/google";
import { samplePageFetcher } from "./places/sample";
import type { PageFetcher } from "./places/types";
import { PLACES_SERVICES, SAMPLE_SERVICES, type UsageService } from "./store/types";

/** Which fetcher and which usage bucket the app uses right now. */
export function scoutSetup(): {
  sample: boolean;
  fetchPage: PageFetcher;
  service: UsageService;
  group: readonly UsageService[];
  limit: number;
} {
  const sample = sampleMode();
  return sample
    ? { sample, fetchPage: samplePageFetcher, service: "sample_text_search", group: SAMPLE_SERVICES, limit: monthlySearchLimit() }
    : {
        sample,
        fetchPage: createGooglePageFetcher(googlePlacesKey()),
        service: "places_text_search",
        group: PLACES_SERVICES,
        limit: monthlySearchLimit(),
      };
}
