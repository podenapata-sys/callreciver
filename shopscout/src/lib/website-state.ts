export const WEBSITE_STATES = ["none", "social_only", "weak", "has_site"] as const;
export type WebsiteState = (typeof WEBSITE_STATES)[number];

/**
 * Hosts that are a social profile or a link-in-bio page, not a real website.
 * A business whose only link points here is `social_only`.
 */
const SOCIAL_HOSTS = [
  "facebook.com",
  "fb.com",
  "fb.me",
  "m.me",
  "instagram.com",
  "instagr.am",
  "tiktok.com",
  "twitter.com",
  "x.com",
  "threads.net",
  "youtube.com",
  "youtu.be",
  "linkedin.com",
  "pinterest.com",
  "snapchat.com",
  "whatsapp.com",
  "wa.me",
  "t.me",
  "telegram.me",
  "linktr.ee",
  "beacons.ai",
  "bio.link",
  "lnk.bio",
  "taplink.cc",
  "yelp.com",
];

function hostOf(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
}

/**
 * Classify a business by the website URL Google returns.
 * - no URL                       -> none
 * - social profile / link-in-bio -> social_only
 * - anything else                -> has_site
 * `weak` is never set automatically; only by hand on a saved lead.
 */
export function classifyWebsite(url: string | null | undefined): Exclude<WebsiteState, "weak"> {
  if (!url || !url.trim()) return "none";
  const host = hostOf(url);
  if (!host) return "has_site"; // unparseable but present: treat as a site, never hide it as a lead
  const isSocial = SOCIAL_HOSTS.some((s) => host === s || host.endsWith(`.${s}`));
  return isSocial ? "social_only" : "has_site";
}

/** The "No website" filter keeps businesses with no real website. */
export function lacksWebsite(state: WebsiteState): boolean {
  return state === "none" || state === "social_only";
}

export const WEBSITE_STATE_LABEL: Record<WebsiteState, string> = {
  none: "No website",
  social_only: "Social only",
  weak: "Weak site",
  has_site: "Has website",
};
