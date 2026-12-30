/** One business as returned by a search. Shown on screen only, never stored (except placeId). */
export type PlaceResult = {
  placeId: string;
  name: string;
  address: string;
  location: { lat: number; lng: number } | null;
  websiteUri: string | null;
  businessStatus: BusinessStatus;
};

/** Google Places API (New) BusinessStatus enum values. */
export type BusinessStatus =
  | "BUSINESS_STATUS_UNSPECIFIED"
  | "OPERATIONAL"
  | "CLOSED_TEMPORARILY"
  | "CLOSED_PERMANENTLY"
  | "FUTURE_OPENING";

export type PlacesPage = {
  places: PlaceResult[];
  nextPageToken: string | null;
};

export type SearchQuery = { niche: string; city: string };

/** Fetches one page of results. `pageToken` is null for the first page. */
export type PageFetcher = (query: SearchQuery, pageToken: string | null) => Promise<PlacesPage>;
