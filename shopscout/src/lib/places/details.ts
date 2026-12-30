import "server-only";
import { PlacesApiError } from "./google";
import { SAMPLE_PLACES } from "./sample";
import type { BusinessStatus } from "./types";

/**
 * Place Details (New), fetched live every time a saved lead is opened. Never stored.
 * Docs: developers.google.com/maps/documentation/places/web-service/place-details
 * Phone and website fields put each lookup in the Place Details Enterprise SKU.
 */
export const DETAILS_FIELD_MASK = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "businessStatus",
  "googleMapsUri",
  "nationalPhoneNumber",
  "internationalPhoneNumber",
  "websiteUri",
].join(",");

export type PlaceDetails = {
  placeId: string;
  name: string;
  address: string;
  location: { lat: number; lng: number } | null;
  businessStatus: BusinessStatus;
  mapsUri: string | null;
  phone: string | null;
  internationalPhone: string | null;
  websiteUri: string | null;
};

export type DetailsFetcher = (placeId: string) => Promise<PlaceDetails | null>;

export function detailsUrl(placeId: string): string {
  return `https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`;
}

export function createGoogleDetailsFetcher(apiKey: string, fetchImpl: typeof fetch = fetch): DetailsFetcher {
  return async (placeId) => {
    const res = await fetchImpl(detailsUrl(placeId), {
      method: "GET",
      headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": DETAILS_FIELD_MASK },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      let detail = "";
      try {
        const body = (await res.json()) as { error?: { message?: string; status?: string } };
        detail = body.error?.status ? `${body.error.status}: ${body.error.message ?? ""}` : "";
      } catch {
        /* non-JSON error body */
      }
      throw new PlacesApiError(`Google Place Details failed (HTTP ${res.status}) ${detail}`.trim(), res.status);
    }
    const r = (await res.json()) as {
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      businessStatus?: BusinessStatus;
      googleMapsUri?: string;
      nationalPhoneNumber?: string;
      internationalPhoneNumber?: string;
      websiteUri?: string;
    };
    const lat = r.location?.latitude;
    const lng = r.location?.longitude;
    return {
      placeId: r.id ?? placeId,
      name: r.displayName?.text ?? "(no name)",
      address: r.formattedAddress ?? "",
      location: typeof lat === "number" && typeof lng === "number" ? { lat, lng } : null,
      businessStatus: r.businessStatus ?? "BUSINESS_STATUS_UNSPECIFIED",
      mapsUri: r.googleMapsUri ?? null,
      phone: r.nationalPhoneNumber ?? null,
      internationalPhone: r.internationalPhoneNumber ?? null,
      websiteUri: r.websiteUri ?? null,
    };
  };
}

/** Sample details for the 25 invented businesses. Costs nothing. */
export const sampleDetailsFetcher: DetailsFetcher = async (placeId) => {
  const p = SAMPLE_PLACES.find((s) => s.placeId === placeId);
  if (!p) return null;
  const n = Number(placeId.replace("sample_", ""));
  return {
    placeId: p.placeId,
    name: p.name,
    address: p.address,
    location: p.location,
    businessStatus: p.businessStatus,
    mapsUri: null,
    phone: `01700-0000${String(n).padStart(2, "0")}`,
    internationalPhone: null,
    websiteUri: p.websiteUri,
  };
};
