import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocalFileStore } from "@/lib/store/local";
import { createGoogleDetailsFetcher, DETAILS_FIELD_MASK, sampleDetailsFetcher } from "@/lib/places/details";
import { loadLeadDetails } from "@/lib/lead-details";
import { computeNumbers } from "@/lib/pipeline";
import { PLACES_SERVICES, SAMPLE_SERVICES } from "@/lib/store/types";


let dir: string;
let file: string;
let store: LocalFileStore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "shopscout-m2-"));
  file = path.join(dir, "db.json");
  store = new LocalFileStore(file);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

async function oneLead() {
  await store.saveLead({ placeId: "sample_01", niche: "dentist", city: "Dhaka", websiteState: "none" });
  return (await store.listLeads())[0];
}

describe("lead store", () => {
  it("moves a lead from new to won and Numbers follows", async () => {
    const lead = await oneLead();
    expect(lead.status).toBe("new");
    expect(computeNumbers(await store.listLeads())).toMatchObject({ contacted: 0, won: 0 });

    await store.updateLead(lead.id, { dealUpfront: 25000, dealMonthly: 3000, currency: "BDT" });
    for (const s of ["contacted", "replied", "meeting", "won"] as const) await store.setLeadStatus(lead.id, s);

    const won = (await store.getLead(lead.id))!;
    expect(won.status).toBe("won");
    expect(won.contactedAt && won.repliedAt && won.wonAt).toBeTruthy();
    expect(computeNumbers(await store.listLeads())).toEqual({
      contacted: 1,
      replied: 1,
      won: 1,
      upfront: { BDT: 25000 },
      monthly: { BDT: 3000 },
    });
  });

  it("updates hand-edited fields and bumps updatedAt", async () => {
    const lead = await oneLead();
    await new Promise((r) => setTimeout(r, 5));
    const updated = await store.updateLead(lead.id, { verifiedName: "Brightsmile", notes: "Call after 5pm", nextFollowUp: "2027-01-03", websiteState: "weak" });
    expect(updated).toMatchObject({ verifiedName: "Brightsmile", notes: "Call after 5pm", nextFollowUp: "2027-01-03", websiteState: "weak" });
    expect(updated!.updatedAt > lead.updatedAt).toBe(true);
  });

  it("unknown ids return null", async () => {
    expect(await store.getLead("nope")).toBeNull();
    expect(await store.updateLead("nope", { notes: "x" })).toBeNull();
    expect(await store.setLeadStatus("nope", "won")).toBeNull();
  });

  it("logs outreach newest first, and refuses an unknown lead", async () => {
    const lead = await oneLead();
    await store.addOutreach({ leadId: lead.id, channel: "whatsapp", draft: "Hi, I made you a preview", sentAt: "2026-12-30T08:00:00.000Z", outcome: null });
    await new Promise((r) => setTimeout(r, 5));
    await store.addOutreach({ leadId: lead.id, channel: "call", draft: "Follow-up call", sentAt: null, outcome: "No answer" });
    const log = await store.listOutreach(lead.id);
    expect(log.map((o) => o.channel)).toEqual(["call", "whatsapp"]);
    await expect(store.addOutreach({ leadId: "nope", channel: "email", draft: "x", sentAt: null, outcome: null })).rejects.toThrow();
  });

  it("reads lead files written by Milestone 1 (missing new fields)", async () => {
    fs.writeFileSync(
      file,
      JSON.stringify({
        leads: [{ placeId: "sample_02", niche: "physio", city: "Dhaka", websiteState: "social_only", id: "old-1", status: "new", createdAt: "2026-12-30T00:00:00.000Z" }],
        apiUsage: [],
      }),
    );
    const [lead] = await store.listLeads();
    expect(lead).toMatchObject({ id: "old-1", notes: null, dealUpfront: null, contactedAt: null, updatedAt: "2026-12-30T00:00:00.000Z" });
    expect(await store.listOutreach("old-1")).toEqual([]);
  });
});

describe("live Google details", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  it("GETs one place with the field mask in a header", async () => {
    const fetchMock = vi.fn(async () => json({ id: "ChIJ1", displayName: { text: "Smile" }, nationalPhoneNumber: "01711-000000", websiteUri: "https://fb.com/x" }));
    const d = await createGoogleDetailsFetcher("k", fetchMock as unknown as typeof fetch)("ChIJ1/odd id");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://places.googleapis.com/v1/places/ChIJ1%2Fodd%20id");
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>)["X-Goog-FieldMask"]).toBe(DETAILS_FIELD_MASK);
    expect(DETAILS_FIELD_MASK).not.toMatch(/places\.|\s/); // Place Details masks have no "places." prefix
    expect(d).toMatchObject({ name: "Smile", phone: "01711-000000", websiteUri: "https://fb.com/x" });
  });

  it("404 means the place is gone", async () => {
    const fetchMock = vi.fn(async () => json({ error: { status: "NOT_FOUND" } }, 404));
    expect(await createGoogleDetailsFetcher("k", fetchMock as unknown as typeof fetch)("x")).toBeNull();
  });

  const deps = (over = {}) => ({ store, fetchDetails: sampleDetailsFetcher, service: "sample_place_details" as const, group: SAMPLE_SERVICES, limit: 900, sample: true, ...over });

  it("each open counts one request", async () => {
    const a = await loadLeadDetails("sample_01", deps());
    const b = await loadLeadDetails("sample_01", deps());
    expect(a).toMatchObject({ kind: "ok", used: 1, details: { name: "Brightsmile Family Dental" } });
    expect(b).toMatchObject({ kind: "ok", used: 2 });
    expect(await store.usageThisMonth(SAMPLE_SERVICES)).toBe(2);
  });

  it("is blocked at the monthly limit without calling Google", async () => {
    const fetchDetails = vi.fn(sampleDetailsFetcher);
    expect((await loadLeadDetails("sample_01", deps({ limit: 1, fetchDetails }))).kind).toBe("ok");
    expect(await loadLeadDetails("sample_01", deps({ limit: 1, fetchDetails }))).toEqual({ kind: "blocked", used: 1, limit: 1 });
    expect(fetchDetails).toHaveBeenCalledTimes(1);
  });

  it("shares one limit with searches", async () => {
    await store.consumeUsage("places_text_search", PLACES_SERVICES, 2);
    await store.consumeUsage("places_text_search", PLACES_SERVICES, 2);
    const fetchDetails = vi.fn();
    const res = await loadLeadDetails("ChIJreal", { store, fetchDetails, service: "places_details", group: PLACES_SERVICES, limit: 2, sample: false });
    expect(res.kind).toBe("blocked");
    expect(fetchDetails).not.toHaveBeenCalled();
  });

  it("never sends a sample id to Google and doesn't count it", async () => {
    const fetchDetails = vi.fn();
    const res = await loadLeadDetails("sample_03", { store, fetchDetails, service: "places_details", group: PLACES_SERVICES, limit: 900, sample: false });
    expect(res.kind).toBe("skipped");
    expect(fetchDetails).not.toHaveBeenCalled();
    expect(await store.usageThisMonth(PLACES_SERVICES)).toBe(0);
  });

  it("an API error still counts the request and returns a message", async () => {
    const fetchDetails = vi.fn(async () => {
      const e = new Error("Google Place Details failed (HTTP 403) PERMISSION_DENIED: bad key");
      e.name = "PlacesApiError";
      throw e;
    });
    const res = await loadLeadDetails("ChIJ1", { store, fetchDetails, service: "places_details", group: PLACES_SERVICES, limit: 900, sample: false });
    expect(res).toEqual({ kind: "error", message: "Google Place Details failed (HTTP 403) PERMISSION_DENIED: bad key", used: 1 });
  });
});
