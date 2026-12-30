import { classifyWebsite, type WebsiteState } from "./website-state";
import type { PageFetcher, SearchQuery } from "./places/types";
import type { Store, UsageService } from "./store/types";

/** Google returns at most 3 pages (60 results). This guards against a runaway loop. */
export const MAX_PAGES = 3;

export type ScoutResult = {
  placeId: string;
  name: string;
  address: string;
  location: { lat: number; lng: number } | null;
  websiteState: Exclude<WebsiteState, "weak">;
  temporarilyClosed: boolean;
  saved: boolean;
};

export type SearchOutcome = {
  results: ScoutResult[];
  pagesFetched: number;
  skippedClosed: number;
  usage: number;
  limit: number;
  /** True when the monthly limit stopped the search (before page 1 or part-way). */
  blocked: boolean;
  /** True when Google had more pages that we did not fetch because of the limit. */
  incomplete: boolean;
};

export type SearchDeps = {
  store: Store;
  fetchPage: PageFetcher;
  service: UsageService;
  group: readonly UsageService[];
  limit: number;
};

/**
 * Runs one search: pages through every result page Google offers, counting each
 * page as one request and stopping as soon as the monthly limit is reached.
 * Permanently closed businesses are dropped. Nothing is stored here.
 */
export async function runSearch(query: SearchQuery, deps: SearchDeps): Promise<SearchOutcome> {
  const seen = new Map<string, ScoutResult>();
  let pageToken: string | null = null;
  let pagesFetched = 0;
  let skippedClosed = 0;
  let blocked = false;
  let incomplete = false;
  let usage = 0;

  do {
    const consumed = await deps.store.consumeUsage(deps.service, deps.group, deps.limit);
    usage = consumed.used;
    if (!consumed.allowed) {
      blocked = true;
      incomplete = pagesFetched > 0;
      break;
    }

    const page = await deps.fetchPage(query, pageToken);
    pagesFetched += 1;

    for (const place of page.places) {
      if (place.businessStatus === "CLOSED_PERMANENTLY") {
        skippedClosed += 1;
        continue;
      }
      if (seen.has(place.placeId)) continue;
      seen.set(place.placeId, {
        placeId: place.placeId,
        name: place.name,
        address: place.address,
        location: place.location,
        websiteState: classifyWebsite(place.websiteUri),
        temporarilyClosed: place.businessStatus === "CLOSED_TEMPORARILY",
        saved: false,
      });
    }
    pageToken = page.nextPageToken;
  } while (pageToken && pagesFetched < MAX_PAGES);

  const results = [...seen.values()];
  if (results.length > 0) {
    const saved = await deps.store.savedPlaceIds(results.map((r) => r.placeId));
    for (const r of results) r.saved = saved.has(r.placeId);
  }

  return { results, pagesFetched, skippedClosed, usage, limit: deps.limit, blocked, incomplete };
}
