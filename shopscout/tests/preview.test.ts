import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assembleContent,
  ContentSchema,
  effectiveState,
  expiryFrom,
  publishIssues,
  suggestTemplate,
  type Copy,
  type Facts,
} from "@/lib/preview/content";
import { findViolations } from "@/lib/preview/claims";
import { buildPrompt, sampleCopy, writeCopy, type ModelCaller } from "@/lib/preview/writer";
import { sniffImage } from "@/lib/preview/service";
import { LocalFileStore } from "@/lib/store/local";

const facts: Facts = {
  name: "Brightsmile Family Dental",
  phone: "01711-000001",
  email: "hello@brightsmile.example",
  address: "12 Lantern Road, Mirpur 10, Dhaka",
  services: "Check-ups, Teeth cleaning, Fillings, Braces",
  niche: "dentist",
  city: "Dhaka",
};

const good: Copy = {
  headline: "Brightsmile Family Dental in Mirpur",
  subheadline: "A family dental clinic on Lantern Road, Dhaka.",
  about: "Brightsmile Family Dental looks after families in Mirpur 10. [[ADD: a few words from the owner]]",
  services: [
    { title: "Check-ups", description: "Regular dental check-ups for the whole family." },
    { title: "Fillings", description: "Fillings for cavities." },
  ],
  callToAction: "Call to book a visit",
};

describe("preview expiry", () => {
  const now = new Date("2026-12-31T12:00:00Z");
  it("is live for 7 days, then expired", () => {
    const expiresAt = expiryFrom(now);
    expect(new Date(expiresAt).getTime() - now.getTime()).toBe(7 * 24 * 3600 * 1000);
    expect(effectiveState({ status: "live", expiresAt }, now)).toBe("live");
    expect(effectiveState({ status: "live", expiresAt }, new Date("2027-01-07T11:59:59Z"))).toBe("live");
    expect(effectiveState({ status: "live", expiresAt }, new Date("2027-01-07T12:00:00Z"))).toBe("expired");
  });
  it("drafts stay drafts, live without a date counts as expired", () => {
    expect(effectiveState({ status: "draft", expiresAt: null }, now)).toBe("draft");
    expect(effectiveState({ status: "live", expiresAt: null }, now)).toBe("expired");
  });
});

describe("invented-claim check", () => {
  it("accepts copy built only from my facts", () => {
    expect(findViolations(good, facts)).toEqual([]);
  });

  it.each([
    ["reviews", "Our patients leave 5-star reviews"],
    ["awards", "Award-winning dental care"],
    ["prices", "Check-ups from ৳500"],
    ["prices", "Affordable family dentistry"],
    ["staff", "Led by Dr. Rahman"],
    ["staff", "Our dentists are friendly"],
    ["staff", "Chef Karim cooks every day"],
    ["qualifications", "Our certified team"],
    ["years", "Serving Dhaka since 2009"],
    ["years", "Over 15 years of experience"],
    ["medical", "Painless treatment, guaranteed results"],
    ["superlative", "The best dentist in Mirpur"],
  ])("flags %s: %s", (_kind, text) => {
    expect(findViolations({ ...good, about: text }, facts).length).toBeGreaterThan(0);
  });

  it("allows words that are in my verified facts", () => {
    const f = { ...facts, name: "Best Smile Dental", services: "Painless extraction" };
    expect(findViolations({ ...good, headline: "Best Smile Dental", services: [{ title: "Painless extraction", description: "" }] }, f)).toEqual([]);
  });

  it("does not flag plain words like 'a dentist in Dhaka'", () => {
    expect(findViolations({ ...good, about: "Brightsmile Family Dental is a dentist in Dhaka." }, facts)).toEqual([]);
  });

  it("ignores text inside placeholders", () => {
    expect(findViolations({ ...good, about: "[[ADD: years in business, prices, awards]]" }, facts)).toEqual([]);
  });

  it("numbers must come from my facts", () => {
    expect(findViolations({ ...good, about: "In Mirpur 10 on Lantern Road" }, facts)).toEqual([]);
    expect(findViolations({ ...good, about: "Over 2000 happy families" }, facts).map((v) => v.rule)).toContain("numbers not in my facts");
  });
});

describe("writeCopy (Claude output validation)", () => {
  const caller = (...replies: (unknown | Error)[]) => {
    const fn = vi.fn<ModelCaller>(async () => {
      const r = replies.shift();
      if (r instanceof Error) throw r;
      return r;
    });
    return fn;
  };

  it("uses valid output on the first try", async () => {
    const call = caller(good);
    const res = await writeCopy(facts, "clinic", call);
    expect(res).toMatchObject({ source: "claude", attempts: 1, copy: good });
    expect(call.mock.calls[0][0].feedback).toBeNull();
  });

  it("retries once when the shape is invalid, with the reason as feedback", async () => {
    const call = caller({ headline: "x" }, good);
    const res = await writeCopy(facts, "clinic", call);
    expect(res).toMatchObject({ source: "claude", attempts: 2 });
    expect(call.mock.calls[1][0].feedback).toMatch(/did not match the schema/);
    expect(res.notes[0]).toMatch(/invalid shape/);
  });

  it("retries once when the copy invents facts", async () => {
    const call = caller({ ...good, about: "Award-winning care since 2009, from ৳500." }, good);
    const res = await writeCopy(facts, "clinic", call);
    expect(res.source).toBe("claude");
    expect(call.mock.calls[1][0].feedback).toMatch(/not in the facts/);
    expect(res.notes[0]).toMatch(/invented facts/);
  });

  it("falls back to safe template copy after two bad replies", async () => {
    const call = caller("not json at all", { ...good, headline: "The best dentist in Dhaka" });
    const res = await writeCopy(facts, "clinic", call);
    expect(call).toHaveBeenCalledTimes(2); // retry once, never more
    expect(res.source).toBe("fallback");
    expect(findViolations(res.copy, facts)).toEqual([]);
  });

  it("falls back when the model call itself fails twice (refusal, schema failure)", async () => {
    const call = caller(new Error('Claude stopped with "refusal"'), new Error('Claude stopped with "schema_enforcement_failed"'));
    const res = await writeCopy(facts, "clinic", call);
    expect(res.source).toBe("fallback");
    expect(res.notes).toHaveLength(2);
  });

  it("with no API key, the sample writer uses facts and placeholders only", async () => {
    const res = await writeCopy({ ...facts, services: null, name: null }, "service", null);
    expect(res.source).toBe("sample");
    expect(res.copy.headline).toMatch(/\[\[ADD: business name\]\]/);
    expect(res.copy.services[0].title).toMatch(/\[\[ADD/);
  });

  it("the prompt holds only verified facts and search context", () => {
    const prompt = buildPrompt(facts, "clinic");
    expect(prompt).toContain("Brightsmile Family Dental");
    expect(prompt).toContain("Check-ups, Teeth cleaning");
    expect(prompt).not.toMatch(/notes|google/i);
    expect(buildPrompt({ ...facts, services: null }, "clinic")).toContain("Services (from the business): (not given)");
  });
});

describe("publish blockers", () => {
  const content = () => assembleContent(good, facts, "clinic");

  it("blocks while any placeholder remains, then allows when filled or removed", () => {
    const c = content();
    expect(publishIssues(c).map((i) => i.field)).toEqual(["About"]);
    expect(publishIssues({ ...c, about: "Brightsmile looks after families in Mirpur 10." })).toEqual([]);
  });

  it("missing verified facts become placeholders that block publishing", () => {
    const c = assembleContent(sampleCopy({ ...facts, name: null, phone: null, address: null }, "clinic"), { ...facts, name: null, phone: null, address: null }, "clinic");
    const fields = publishIssues(c).map((i) => i.field);
    expect(fields).toEqual(expect.arrayContaining(["Business name", "Phone", "Address"]));
  });

  it("booking and chatbot slots are off by default and checked when turned on", () => {
    const c = { ...content(), about: "Plain text." };
    expect(c.booking.enabled).toBe(false);
    expect(c.chatbot.enabled).toBe(false);
    expect(publishIssues({ ...c, booking: { ...c.booking, enabled: true, url: "" } })[0].field).toBe("Booking button");
    expect(publishIssues({ ...c, booking: { ...c.booking, enabled: true, url: "https://cal.com/brightsmile" } })).toEqual([]);
    expect(publishIssues({ ...c, chatbot: { enabled: true, scriptUrls: ["https://evil.example/x.js"] } })[0].message).toMatch(/Not a Botpress/);
    expect(publishIssues({ ...c, chatbot: { enabled: true, scriptUrls: ["https://cdn.botpress.cloud/webchat/v3.3/inject.js", "https://files.bpcontent.cloud/2026/01/01/x.js"] } })).toEqual([]);
  });

  it("images need alt text; stock images need an allowed host and a credit", () => {
    const c = { ...content(), about: "Plain text." };
    const stock = { id: "s1", kind: "stock" as const, url: "https://images.unsplash.com/photo-1", alt: "Dental chair", credit: "Photo by A on Unsplash" };
    expect(publishIssues({ ...c, images: [stock] })).toEqual([]);
    expect(publishIssues({ ...c, images: [{ ...stock, alt: "" }] })[0].message).toMatch(/alt text/);
    expect(publishIssues({ ...c, images: [{ ...stock, url: "https://lh3.googleusercontent.com/p/abc" }] })[0].message).toMatch(/Unsplash or Pexels/);
    expect(publishIssues({ ...c, images: [{ ...stock, credit: "" }] })[0].message).toMatch(/credit/);
  });

  it("content schema rejects non-https links", () => {
    const c = content();
    expect(ContentSchema.safeParse({ ...c, booking: { ...c.booking, url: "http://x.example" } }).success).toBe(false);
    expect(ContentSchema.safeParse({ ...c, booking: { ...c.booking, url: "javascript:alert(1)" } }).success).toBe(false);
  });
});

describe("templates and uploads", () => {
  it("suggests a template from the niche", () => {
    expect(suggestTemplate("Dentist")).toBe("clinic");
    expect(suggestTemplate("physiotherapy")).toBe("clinic");
    expect(suggestTemplate("biryani restaurant")).toBe("restaurant");
    expect(suggestTemplate("plumber")).toBe("service");
  });

  it("checks real file type from the bytes", () => {
    expect(sniffImage(Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "binary"))).toBe("image/webp");
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffImage(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });
});

describe("public read path (local store)", () => {
  let dir: string;
  let now = new Date("2026-12-31T12:00:00Z");
  let store: LocalFileStore;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "shopscout-m3-"));
    now = new Date("2026-12-31T12:00:00Z");
    store = new LocalFileStore(path.join(dir, "db.json"), () => now);
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  async function setup() {
    await store.saveLead({ placeId: "sample_01", niche: "dentist", city: "Dhaka", websiteState: "none" });
    const [lead] = await store.listLeads();
    const p = await store.createPreview({ leadId: lead.id, template: "clinic", content: assembleContent(good, facts, "clinic") });
    const img = await store.addUpload(p.id, { mime: "image/webp", bytes: Buffer.from("RIFF\0\0\0\0WEBPdata", "binary") });
    return { lead, p, img };
  }

  it("slugs are random and unguessable", async () => {
    const { p } = await setup();
    expect(p.slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("one preview per lead", async () => {
    const { lead } = await setup();
    await expect(store.createPreview({ leadId: lead.id, template: "clinic", content: assembleContent(good, facts, "clinic") })).rejects.toThrow(/already/);
  });

  it("drafts are invisible; live is visible; after 7 days it shows as expired", async () => {
    const { p, img } = await setup();
    expect(await store.getPublicPreview(p.slug)).toBeNull();
    expect(await store.getPublicImage(p.slug, img.id)).toBeNull();
    expect(await store.getPublicPreview("doesnotexist000000000")).toBeNull();

    await store.setPreviewStatus(p.id, "live", expiryFrom(now));
    expect(await store.getPublicPreview(p.slug)).toMatchObject({ state: "live", template: "clinic" });
    expect((await store.getPublicImage(p.slug, img.id))?.mime).toBe("image/webp");

    now = new Date("2027-01-07T12:00:01Z");
    expect(await store.getPublicPreview(p.slug)).toEqual({ state: "expired" });
    expect(await store.getPublicImage(p.slug, img.id)).toBeNull();

    // Extending makes it live again for 7 days from now
    await store.setPreviewStatus(p.id, "live", expiryFrom(now));
    expect((await store.getPublicPreview(p.slug))?.state).toBe("live");
  });

  it("counts views only while live", async () => {
    const { p } = await setup();
    await store.recordView(p.slug);
    expect((await store.getPreview(p.id))!.viewCount).toBe(0);
    await store.setPreviewStatus(p.id, "live", expiryFrom(now));
    await store.recordView(p.slug);
    await store.recordView(p.slug);
    expect((await store.getPreview(p.id))!.viewCount).toBe(2);
  });

  it("an image id from another preview is never served", async () => {
    const a = await setup();
    await store.saveLead({ placeId: "sample_02", niche: "physio", city: "Dhaka", websiteState: "none" });
    const lead2 = (await store.listLeads()).find((l) => l.placeId === "sample_02")!;
    const p2 = await store.createPreview({ leadId: lead2.id, template: "clinic", content: assembleContent(good, facts, "clinic") });
    await store.setPreviewStatus(p2.id, "live", expiryFrom(now));
    expect(await store.getPublicImage(p2.slug, a.img.id)).toBeNull();
  });
});
