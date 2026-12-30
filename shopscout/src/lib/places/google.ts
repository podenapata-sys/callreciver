import "server-only";
import type { BusinessStatus, PageFetcher, PlaceResult, PlacesPage } from "./types";

/**
 * Places API (New) Text Search.
 * Docs: developers.google.com/maps/documentation/places/web-service/text-search
 *
 * Billing note: `places.websiteUri` puts every page request in the
 * Text Search Enterprise SKU. We need it to tell which businesses lack a
 * website, so we ask for nothing else from that tier.
 */
export const TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";

export const TEXT_SEARCH_FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.businessStatus",
  "places.websiteUri",
  "nextPageToken",
].join(",");

/** Google returns at most 20 per page and 60 in total. */
export const PAGE_SIZE = 20;

type RawPlace = {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  businessStatus?: BusinessStatus;
  websiteUri?: string;
};

export class PlacesApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PlacesApiError";
  }
}

export function buildTextSearchBody(textQuery: string, pageToken: string | null) {
  // All params except pageToken/pageSize must match the first request, or Google
  // returns INVALID_ARGUMENT, so the body is built the same way every time.
  return {
    textQuery,
    pageSize: PAGE_SIZE,
    ...(pageToken ? { pageToken } : {}),
  };
}

export function mapPlace(raw: RawPlace): PlaceResult | null {
  if (!raw.id) return null;
  const lat = raw.location?.latitude;
  const lng = raw.location?.longitude;
  return {
    placeId: raw.id,
    name: raw.displayName?.text ?? "(no name)",
    address: raw.formattedAddress ?? "",
    location: typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null,
    websiteUri: raw.websiteUri ?? null,
    businessStatus: raw.businessStatus ?? "BUSINESS_STATUS_UNSPECIFIED",
  };
}

export function createGooglePageFetcher(apiKey: string, fetchImpl: typeof fetch = fetch): PageFetcher {
  return async (query, pageToken): Promise<PlacesPage> => {
    const textQuery = `${query.niche} in ${query.city}`;
    const res = await fetchImpl(TEXT_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": TEXT_SEARCH_FIELD_MASK,
      },
      body: JSON.stringify(buildTextSearchBody(textQuery, pageToken)),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });

    if (!res.ok) {
      // Google's error body never contains our key, but keep only its message.
      let detail = "";
      try {
        const body = (await res.json()) as { error?: { message?: string; status?: string } };
        detail = body.error?.status ? `${body.error.status}: ${body.error.message ?? ""}` : "";
      } catch {
        /* non-JSON error body */
      }
      throw new PlacesApiError(`Google Places request failed (HTTP ${res.status}) ${detail}`.trim(), res.status);
    }

    const data = (await res.json()) as { places?: RawPlace[]; nextPageToken?: string };
    return {
      places: (data.places ?? []).map(mapPlace).filter((p): p is PlaceResult => p !== null),
      nextPageToken: data.nextPageToken || null,
    };
  };
}
