import { describe, expect, it } from "vitest";
import { classifyWebsite, lacksWebsite } from "@/lib/website-state";

describe("classifyWebsite", () => {
  it("no URL is none", () => {
    expect(classifyWebsite(null)).toBe("none");
    expect(classifyWebsite(undefined)).toBe("none");
    expect(classifyWebsite("")).toBe("none");
    expect(classifyWebsite("   ")).toBe("none");
  });

  it.each([
    "https://www.facebook.com/somebiz",
    "http://m.facebook.com/somebiz",
    "facebook.com/somebiz",
    "https://web.facebook.com/somebiz",
    "https://fb.me/somebiz",
    "https://www.instagram.com/somebiz/",
    "https://www.tiktok.com/@somebiz",
    "https://wa.me/8801700000000",
    "https://linktr.ee/somebiz",
    "https://x.com/somebiz",
    "https://youtube.com/@somebiz",
    "HTTPS://WWW.FACEBOOK.COM/SomeBiz",
  ])("%s is social_only", (url) => {
    expect(classifyWebsite(url)).toBe("social_only");
  });

  it.each([
    "https://brightsmiledental.com",
    "https://www.example.com.bd/",
    "smileclinic.org",
    // Look-alike domains are real sites, not social profiles
    "https://notfacebook.com",
    "https://facebook.com.evil.example",
    "https://myinstagram.shop",
  ])("%s is has_site", (url) => {
    expect(classifyWebsite(url)).toBe("has_site");
  });

  it("never returns weak (only set by hand)", () => {
    const all = ["", "https://facebook.com/a", "https://a.com"].map(classifyWebsite);
    expect(all).not.toContain("weak");
  });
});

describe("lacksWebsite (No website filter)", () => {
  it("keeps none and social_only, hides weak and has_site", () => {
    expect(lacksWebsite("none")).toBe(true);
    expect(lacksWebsite("social_only")).toBe(true);
    expect(lacksWebsite("weak")).toBe(false);
    expect(lacksWebsite("has_site")).toBe(false);
  });
});
