import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDraftPrompt,
  draftProblems,
  draftReady,
  mailtoHref,
  sampleDraft,
  telLink,
  whatsappHref,
  whatsappNumber,
  writeDraft,
  type Draft,
  type OutreachFacts,
} from "@/lib/outreach/draft";
import { addDays, afterSent, OUTREACH_CHANNELS } from "@/lib/pipeline";
import type { ModelCaller } from "@/lib/preview/writer";
import { LocalFileStore } from "@/lib/store/local";

const LINK = "https://scout.example.com/p/AbCdEfGhIjKlMnOpQrStUv";
const facts: OutreachFacts = {
  name: "Brightsmile Family Dental",
  phone: "01711-000001",
  email: "hello@brightsmile.example",
  address: "12 Lantern Road, Dhaka",
  services: "Check-ups, Fillings",
  niche: "dentist",
  city: "Dhaka",
  previewUrl: LINK,
  senderName: "Rahim",
};

const goodWa: Draft = {
  subject: "",
  body: `Hello Brightsmile Family Dental, this is Rahim from FutureStack Solutions. I made a free concept website for your clinic: ${LINK} It's only a draft and there's no obligation. Would you like to talk about it?`,
};

describe("after marking sent", () => {
  it("a new lead becomes contacted with a follow-up in 3 days", () => {
    expect(afterSent({ status: "new" }, "2026-12-30")).toEqual({ status: "contacted", nextFollowUp: "2027-01-02" });
  });
  it("a lead further along keeps its status but still gets the follow-up", () => {
    expect(afterSent({ status: "replied" }, "2026-12-30")).toEqual({ status: null, nextFollowUp: "2027-01-02" });
    expect(afterSent({ status: "meeting" }, "2027-02-27")).toEqual({ status: null, nextFollowUp: "2027-03-02" });
  });
  it("adds calendar days across months and years", () => {
    expect(addDays("2026-12-31", 3)).toBe("2027-01-03");
    expect(addDays("2028-02-27", 3)).toBe("2028-03-01");
  });
});

describe("sample drafts (no API key)", () => {
  it.each(OUTREACH_CHANNELS)("%s draft is valid, includes the link and invents nothing", (channel) => {
    const d = sampleDraft(channel, facts);
    expect(draftProblems(channel, d, facts)).toEqual([]);
    expect(d.body).toContain(LINK);
    expect(draftReady(d)).toBe(true);
    expect(channel === "email" ? d.subject.length > 3 : d.subject === "").toBe(true);
  });

  it("without a live preview or my name, placeholders block sending", () => {
    const d = sampleDraft("whatsapp", { ...facts, previewUrl: null, senderName: null });
    expect(d.body).toContain("[[ADD: preview link]]");
    expect(d.body).toContain("[[ADD: your name]]");
    expect(draftReady(d)).toBe(false);
  });
});

describe("writeDraft (Claude output validation)", () => {
  const caller = (...replies: (unknown | Error)[]) =>
    vi.fn<ModelCaller>(async () => {
      const r = replies.shift();
      if (r instanceof Error) throw r;
      return r;
    });

  it("accepts a valid draft first time", async () => {
    const res = await writeDraft("whatsapp", facts, caller(goodWa));
    expect(res).toMatchObject({ source: "claude", attempts: 1, draft: goodWa });
  });

  it.each([
    ["bad shape", { body: "hi" }, /schema/],
    ["invented rating", { subject: "", body: `${goodWa.body} Your patients rate you 5 stars!` }, /rules/],
    ["invented years", { subject: "", body: `${goodWa.body} You have served Dhaka since 2010.` }, /rules/],
    ["a price", { subject: "", body: `${goodWa.body} A full site costs ৳15000.` }, /rules/],
    ["missing link", { subject: "", body: "Hello, this is Rahim from FutureStack Solutions. I made you a website concept. Want to see it?" }, /preview link/],
    ["mentions Google", { subject: "", body: `${goodWa.body} I found you on Google Maps.` }, /Google/],
    ["too long for WhatsApp", { subject: "", body: `${goodWa.body} ${"More words here. ".repeat(40)}` }, /limit for whatsapp/],
    ["subject on WhatsApp", { subject: "Hello", body: goodWa.body }, /no subject/],
  ])("retries once when the draft has %s", async (_name, bad, feedbackRe) => {
    const call = caller(bad, goodWa);
    const res = await writeDraft("whatsapp", facts, call);
    expect(res.source).toBe("claude");
    expect(res.attempts).toBe(2);
    expect(call.mock.calls[1][0].feedback).toMatch(feedbackRe);
  });

  it("email needs a subject", async () => {
    const call = caller({ subject: "", body: goodWa.body }, { subject: "A website idea", body: goodWa.body });
    const res = await writeDraft("email", facts, call);
    expect(res.attempts).toBe(2);
    expect(call.mock.calls[1][0].feedback).toMatch(/subject/);
  });

  it("falls back to the safe sample after two bad replies or failed calls", async () => {
    const res = await writeDraft("whatsapp", facts, caller(new Error('Claude stopped with "refusal"'), { body: "x" }));
    expect(res.source).toBe("fallback");
    expect(draftProblems("whatsapp", res.draft, facts)).toEqual([]);
  });

  it("no API key uses the sample writer without calling anything", async () => {
    expect((await writeDraft("call", facts, null)).source).toBe("sample");
  });

  it("prompt has my verified details, the link and my name, and nothing private", () => {
    const p = buildDraftPrompt("email", facts);
    expect(p).toContain(LINK);
    expect(p).toContain("Sender's name: Rahim");
    expect(p).toContain("Business name: Brightsmile Family Dental");
    expect(p).not.toMatch(/notes|google|address/i);
    expect(buildDraftPrompt("email", { ...facts, previewUrl: null })).toContain("[[ADD: preview link]]");
  });
});

describe("open in mail app / WhatsApp / phone", () => {
  it("turns local numbers into WhatsApp's international format", () => {
    expect(whatsappNumber("01711-000001")).toBe("8801711000001");
    expect(whatsappNumber("+880 1711 000001")).toBe("8801711000001");
    expect(whatsappNumber("00447700900123")).toBe("447700900123");
    expect(whatsappNumber("07700 900123", "44")).toBe("447700900123");
    expect(whatsappNumber("[[ADD: phone number]]")).toBeNull();
    expect(whatsappNumber("12")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });

  it("builds links with the text encoded", () => {
    expect(whatsappHref("01711-000001", "Hi & welcome?")).toBe("https://wa.me/8801711000001?text=Hi%20%26%20welcome%3F");
    expect(mailtoHref("hello@brightsmile.example", "A website idea", "Line 1\nLine 2")).toBe(
      "mailto:hello%40brightsmile.example?subject=A%20website%20idea&body=Line%201%0ALine%202",
    );
    expect(mailtoHref("not-an-email", "s", "b")).toBeNull();
    expect(mailtoHref(null, "s", "b")).toBeNull();
    expect(telLink("01711-000001")).toBe("tel:01711000001");
  });
});

describe("store: drafts, sending, do not contact", () => {
  let dir: string;
  let store: LocalFileStore;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "shopscout-m4-"));
    store = new LocalFileStore(path.join(dir, "db.json"));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("logs a draft, then marks it sent", async () => {
    await store.saveLead({ placeId: "sample_01", niche: "dentist", city: "Dhaka", websiteState: "none" });
    const [lead] = await store.listLeads();
    const o = await store.addOutreach({ leadId: lead.id, channel: "whatsapp", draft: goodWa.body, sentAt: null, outcome: null });
    expect((await store.getOutreach(o.id))?.sentAt).toBeNull();
    const sent = await store.markOutreachSent(o.id, "2026-12-30T10:00:00.000Z");
    expect(sent?.sentAt).toBe("2026-12-30T10:00:00.000Z");
    expect(await store.markOutreachSent("nope", "x")).toBeNull();
  });

  it("do not contact is off by default and can be switched", async () => {
    await store.saveLead({ placeId: "sample_02", niche: "physio", city: "Dhaka", websiteState: "none" });
    const [lead] = await store.listLeads();
    expect(lead.doNotContact).toBe(false);
    expect((await store.updateLead(lead.id, { doNotContact: true }))?.doNotContact).toBe(true);
  });
});
