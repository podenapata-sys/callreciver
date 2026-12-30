import { describe, expect, it, vi } from "vitest";
import {
  createGooglePageFetcher,
  PlacesApiError,
  TEXT_SEARCH_FIELD_MASK,
  TEXT_SEARCH_URL,
} from "@/lib/places/google";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("Google Text Search request", () => {
  it("asks only for the fields we need, with the key in a header", async () => {
    const fetchMock = vi.fn(async () => json({ places: [], nextPageToken: "abc" }));
    const page = await createGooglePageFetcher("test-key", fetchMock as unknown as typeof fetch)(
      { niche: "dentist", city: "Dhaka" },
      null,
    );

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(url).toBe(TEXT_SEARCH_URL);
    expect(init.method).toBe("POST");
    expect(headers["X-Goog-Api-Key"]).toBe("test-key");
    expect(headers["X-Goog-FieldMask"]).toBe(TEXT_SEARCH_FIELD_MASK);
    expect(TEXT_SEARCH_FIELD_MASK).not.toMatch(/\s/); // Google rejects spaces in the mask
    expect(TEXT_SEARCH_FIELD_MASK.split(",").sort()).toEqual(
      [
        "nextPageToken",
        "places.businessStatus",
        "places.displayName",
        "places.formattedAddress",
        "places.id",
        "places.location",
        "places.websiteUri",
      ].sort(),
    );
    expect(url).not.toContain("test-key");
    expect(JSON.parse(init.body as string)).toEqual({ textQuery: "dentist in Dhaka", pageSize: 20 });
    expect(page.nextPageToken).toBe("abc");
  });

  it("next page repeats the same params and adds pageToken", async () => {
    const fetchMock = vi.fn(async () => json({ places: [] }));
    const fetchPage = createGooglePageFetcher("k", fetchMock as unknown as typeof fetch);
    await fetchPage({ niche: "dentist", city: "Dhaka" }, null);
    await fetchPage({ niche: "dentist", city: "Dhaka" }, "tok");
    const bodies = fetchMock.mock.calls.map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string));
    expect(bodies[1]).toEqual({ ...bodies[0], pageToken: "tok" });
  });

  it("maps Google's place shape and tolerates missing fields", async () => {
    const fetchMock = vi.fn(async () =>
      json({
        places: [
          {
            id: "ChIJ1",
            displayName: { text: "Smile Dental", languageCode: "en" },
            formattedAddress: "Road 1, Dhaka",
            location: { latitude: 23.7, longitude: 90.4 },
            businessStatus: "OPERATIONAL",
            websiteUri: "https://facebook.com/smile",
          },
          { id: "ChIJ2" },
          { displayName: { text: "no id, dropped" } },
        ],
      }),
    );
    const page = await createGooglePageFetcher("k", fetchMock as unknown as typeof fetch)({ niche: "a", city: "b" }, null);
    expect(page.places).toEqual([
      {
        placeId: "ChIJ1",
        name: "Smile Dental",
        address: "Road 1, Dhaka",
        location: { lat: 23.7, lng: 90.4 },
        websiteUri: "https://facebook.com/smile",
        businessStatus: "OPERATIONAL",
      },
      {
        placeId: "ChIJ2",
        name: "(no name)",
        address: "",
        location: null,
        websiteUri: null,
        businessStatus: "BUSINESS_STATUS_UNSPECIFIED",
      },
    ]);
    expect(page.nextPageToken).toBeNull();
  });

  it("turns an API error into a readable message", async () => {
    const fetchMock = vi.fn(async () =>
      json({ error: { code: 403, status: "PERMISSION_DENIED", message: "API key not valid." } }, 403),
    );
    const call = createGooglePageFetcher("k", fetchMock as unknown as typeof fetch)({ niche: "a", city: "b" }, null);
    await expect(call).rejects.toBeInstanceOf(PlacesApiError);
    await expect(call).rejects.toThrow("PERMISSION_DENIED: API key not valid.");
  });
});
