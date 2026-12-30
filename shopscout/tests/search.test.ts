import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runSearch, type SearchDeps } from "@/lib/search";
import { SAMPLE_PLACES, samplePageFetcher } from "@/lib/places/sample";
import { LocalFileStore } from "@/lib/store/local";
import { PLACES_SERVICES, SAMPLE_SERVICES } from "@/lib/store/types";
import { lacksWebsite } from "@/lib/website-state";

let dir: string;
let store: LocalFileStore;
const q = { niche: "dentist", city: "Dhaka" };

function deps(over: Partial<SearchDeps> = {}): SearchDeps {
  return { store, fetchPage: samplePageFetcher, service: "sample_text_search", group: SAMPLE_SERVICES, limit: 900, ...over };
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "shopscout-"));
  store = new LocalFileStore(path.join(dir, "db.json"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("sample data", () => {
  it("has 25 invented businesses with unique ids", () => {
    expect(SAMPLE_PLACES).toHaveLength(25);
    expect(new Set(SAMPLE_PLACES.map((p) => p.placeId)).size).toBe(25);
  });
});

describe("runSearch", () => {
  it("pages through all pages, counting each page as one request", async () => {
    const out = await runSearch(q, deps());
    expect(out.pagesFetched).toBe(3);
    expect(out.usage).toBe(3);
    expect(await store.usageThisMonth(SAMPLE_SERVICES)).toBe(3);
    expect(out.blocked).toBe(false);
  });

  it("skips permanently closed businesses but keeps temporarily closed ones", async () => {
    const out = await runSearch(q, deps());
    expect(out.skippedClosed).toBe(2);
    expect(out.results).toHaveLength(23);
    expect(out.results.find((r) => r.placeId === "sample_08")).toBeUndefined();
    expect(out.results.find((r) => r.placeId === "sample_15")?.temporarilyClosed).toBe(true);
  });

  it("No website filter leaves only businesses without a real website", async () => {
    const out = await runSearch(q, deps());
    const noSite = out.results.filter((r) => lacksWebsite(r.websiteState));
    expect(noSite).toHaveLength(18); // 12 none (incl. temporarily closed) + 6 social only
    expect(noSite.every((r) => r.websiteState === "none" || r.websiteState === "social_only")).toBe(true);
  });

  it("marks leads that are already saved", async () => {
    await store.saveLead({ placeId: "sample_01", niche: "dentist", city: "Dhaka", websiteState: "none" });
    const out = await runSearch(q, deps());
    expect(out.results.find((r) => r.placeId === "sample_01")?.saved).toBe(true);
    expect(out.results.filter((r) => r.saved)).toHaveLength(1);
  });
});

describe("duplicates", () => {
  it("running the same search twice and saving again creates no duplicates", async () => {
    const first = await runSearch(q, deps());
    const lead = first.results.find((r) => r.websiteState === "none")!;
    const save = () => store.saveLead({ placeId: lead.placeId, niche: q.niche, city: q.city, websiteState: lead.websiteState });

    expect(await save()).toEqual({ created: true });
    const second = await runSearch(q, deps());
    expect(second.results.find((r) => r.placeId === lead.placeId)?.saved).toBe(true);
    expect(await save()).toEqual({ created: false });
    expect(await store.countLeads()).toBe(1);
  });

  it("a page that repeats a place does not list it twice", async () => {
    const fetchPage = vi.fn(async (_q: unknown, token: string | null) =>
      token
        ? { places: [SAMPLE_PLACES[0]], nextPageToken: null }
        : { places: [SAMPLE_PLACES[0], SAMPLE_PLACES[1]], nextPageToken: "p2" },
    );
    const out = await runSearch(q, deps({ fetchPage }));
    expect(out.results.map((r) => r.placeId)).toEqual(["sample_01", "sample_02"]);
  });
});

describe("monthly usage limit", () => {
  it("with limit 1, fetches one page then stops; the next search is fully blocked", async () => {
    const fetchPage = vi.fn(samplePageFetcher);
    const first = await runSearch(q, deps({ limit: 1, fetchPage }));
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(first.pagesFetched).toBe(1);
    expect(first.blocked).toBe(true);
    expect(first.incomplete).toBe(true);

    const second = await runSearch(q, deps({ limit: 1, fetchPage }));
    expect(fetchPage).toHaveBeenCalledTimes(1); // no new request reached the API
    expect(second.pagesFetched).toBe(0);
    expect(second.blocked).toBe(true);
    expect(second.results).toEqual([]);
    expect(await store.usageThisMonth(SAMPLE_SERVICES)).toBe(1);
  });

  it("with limit 0 nothing is fetched", async () => {
    const fetchPage = vi.fn(samplePageFetcher);
    const out = await runSearch(q, deps({ limit: 0, fetchPage }));
    expect(fetchPage).not.toHaveBeenCalled();
    expect(out.blocked).toBe(true);
  });

  it("parallel searches cannot overshoot the limit", async () => {
    const outs = await Promise.all(Array.from({ length: 5 }, () => runSearch(q, deps({ limit: 4 }))));
    const pages = outs.reduce((n, o) => n + o.pagesFetched, 0);
    expect(pages).toBe(4);
    expect(await store.usageThisMonth(SAMPLE_SERVICES)).toBe(4);
  });

  it("sample searches never count against the real Places quota", async () => {
    await runSearch(q, deps());
    expect(await store.usageThisMonth(PLACES_SERVICES)).toBe(0);
  });

  it("the count resets in a new month", async () => {
    let now = new Date("2026-12-31T23:00:00Z");
    const s = new LocalFileStore(path.join(dir, "months.json"), () => now);
    await runSearch(q, deps({ store: s, limit: 3 }));
    expect((await runSearch(q, deps({ store: s, limit: 3 }))).blocked).toBe(true);
    now = new Date("2027-01-01T01:00:00Z");
    const next = await runSearch(q, deps({ store: s, limit: 3 }));
    expect(next.blocked).toBe(false);
    expect(next.pagesFetched).toBe(3);
  });
});
