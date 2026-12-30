import { z } from "zod";

export const TEMPLATES = ["clinic", "restaurant", "service"] as const;
export type Template = (typeof TEMPLATES)[number];
export const TEMPLATE_LABEL: Record<Template, string> = {
  clinic: "Clinic",
  restaurant: "Restaurant",
  service: "Local service",
};

export const PREVIEW_DAYS = 7;

/** A missing fact. Publishing is blocked while any of these remain. */
export const PLACEHOLDER_RE = /\[\[[^\]]*\]\]/g;
export const placeholder = (what: string) => `[[ADD: ${what}]]`;
export const hasPlaceholder = (s: string) => /\[\[[^\]]*\]\]/.test(s);

/**
 * What Claude writes. Only marketing copy: contact details are copied from my
 * verified fields by code, never by the model.
 */
export const CopySchema = z.object({
  headline: z.string().min(3).max(90),
  subheadline: z.string().min(3).max(200),
  about: z.string().min(10).max(900),
  services: z
    .array(z.object({ title: z.string().min(2).max(60), description: z.string().max(220) }))
    .max(8),
  callToAction: z.string().min(2).max(40),
});
export type Copy = z.infer<typeof CopySchema>;

const https = z
  .string()
  .trim()
  .max(500)
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/i.test(v), "Must be an https:// link");

export const ImageSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(["upload", "stock"]),
  /** Stock images only: the licensed image URL. */
  url: z.string().max(1000).default(""),
  alt: z.string().max(200).default(""),
  /** Stock images only: photographer and source, e.g. "Photo by A. Rahman on Unsplash". */
  credit: z.string().max(200).default(""),
});
export type PreviewImage = z.infer<typeof ImageSchema>;

export const ContentSchema = CopySchema.extend({
  businessName: z.string().max(120),
  contact: z.object({
    phone: z.string().max(60),
    email: z.string().max(200),
    address: z.string().max(400),
  }),
  images: z.array(ImageSchema).max(8),
  booking: z.object({ enabled: z.boolean(), url: https, label: z.string().max(40) }),
  chatbot: z.object({ enabled: z.boolean(), scriptUrls: z.array(https).max(3) }),
});
export type PreviewContent = z.infer<typeof ContentSchema>;

export type PreviewStatus = "draft" | "live" | "expired";

export type Preview = {
  id: string;
  leadId: string;
  slug: string;
  template: Template;
  content: PreviewContent;
  status: PreviewStatus;
  expiresAt: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Facts Claude may use: my verified fields and the search context. Never Google data or private notes. */
export type Facts = {
  name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  services: string | null;
  niche: string;
  city: string;
};

/** Live only until expires_at. A live preview past its date reads as expired everywhere. */
export function effectiveState(p: Pick<Preview, "status" | "expiresAt">, now: Date = new Date()): PreviewStatus {
  if (p.status !== "live") return p.status;
  return p.expiresAt && new Date(p.expiresAt).getTime() > now.getTime() ? "live" : "expired";
}

export function expiryFrom(now: Date): string {
  return new Date(now.getTime() + PREVIEW_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function suggestTemplate(niche: string): Template {
  const n = niche.toLowerCase();
  if (/(dent|clinic|doctor|physio|therap|eye|optic|skin|derma|medical|health|hearing|vet|pediatric|cardio|hospital|pharma)/.test(n)) return "clinic";
  if (/(restaurant|cafe|café|coffee|bakery|food|pizza|kitchen|diner|grill|biryani|sweet|tea|bar)/.test(n)) return "restaurant";
  return "service";
}

export const TEMPLATE_DEFAULTS: Record<Template, { cta: string; servicesTitle: string; bookingLabel: string }> = {
  clinic: { cta: "Call to book a visit", servicesTitle: "Treatments", bookingLabel: "Book an appointment" },
  restaurant: { cta: "Call to reserve", servicesTitle: "What we serve", bookingLabel: "Reserve a table" },
  service: { cta: "Call for a quote", servicesTitle: "Services", bookingLabel: "Book a visit" },
};

/** Builds full content: copy from the writer, contact details straight from my verified fields. */
export function assembleContent(copy: Copy, facts: Facts, template: Template): PreviewContent {
  return {
    ...copy,
    businessName: facts.name?.trim() || placeholder("business name"),
    contact: {
      phone: facts.phone?.trim() || placeholder("phone number"),
      email: facts.email?.trim() ?? "",
      address: facts.address?.trim() || placeholder("address"),
    },
    images: [],
    booking: { enabled: false, url: "", label: TEMPLATE_DEFAULTS[template].bookingLabel },
    chatbot: { enabled: false, scriptUrls: [] },
  };
}

export type Issue = { field: string; message: string };

/** Everything that blocks publishing. Empty list = ready. */
export function publishIssues(c: PreviewContent): Issue[] {
  const issues: Issue[] = [];
  const check = (field: string, value: string) => {
    for (const m of value.match(PLACEHOLDER_RE) ?? []) issues.push({ field, message: `Fill or remove ${m}` });
  };
  check("Business name", c.businessName);
  check("Headline", c.headline);
  check("Subheadline", c.subheadline);
  check("About", c.about);
  check("Call to action", c.callToAction);
  c.services.forEach((s, i) => {
    check(`Service ${i + 1} title`, s.title);
    check(`Service ${i + 1} description`, s.description);
  });
  check("Phone", c.contact.phone);
  check("Email", c.contact.email);
  check("Address", c.contact.address);
  c.images.forEach((img, i) => {
    check(`Image ${i + 1} description`, img.alt);
    if (!img.alt.trim()) issues.push({ field: `Image ${i + 1}`, message: "Describe the image (alt text) for screen readers" });
    if (img.kind === "stock") {
      if (!isAllowedStockUrl(img.url)) issues.push({ field: `Image ${i + 1}`, message: "Stock images must come from Unsplash or Pexels" });
      if (!img.credit.trim()) issues.push({ field: `Image ${i + 1}`, message: "Add the photo credit for this stock image" });
    }
  });

  if (!c.businessName.trim()) issues.push({ field: "Business name", message: "Business name is required" });
  if (!c.contact.phone.trim() && !c.contact.email.trim()) issues.push({ field: "Contact", message: "Add a phone number or email" });
  if (c.booking.enabled && !/^https:\/\//i.test(c.booking.url)) issues.push({ field: "Booking button", message: "Add an https:// booking link, or turn the button off" });
  if (c.chatbot.enabled) {
    if (c.chatbot.scriptUrls.length === 0) issues.push({ field: "Chatbot", message: "Add the Botpress script links, or turn the chatbot off" });
    c.chatbot.scriptUrls.forEach((u) => {
      if (!isAllowedBotpressUrl(u)) issues.push({ field: "Chatbot", message: `Not a Botpress script link: ${u}` });
    });
  }
  return issues;
}

const STOCK_HOSTS = ["images.unsplash.com", "images.pexels.com"];
export function isAllowedStockUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && STOCK_HOSTS.includes(u.hostname);
  } catch {
    return false;
  }
}

/** Botpress webchat scripts are served from these hosts. */
export function isAllowedBotpressUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname;
    return u.protocol === "https:" && (h === "cdn.botpress.cloud" || h.endsWith(".botpress.cloud") || h.endsWith(".bpcontent.cloud"));
  } catch {
    return false;
  }
}
