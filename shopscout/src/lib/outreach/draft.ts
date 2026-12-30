import { z } from "zod";
import type { OutreachChannel } from "../pipeline";
import { checkTexts } from "../preview/claims";
import { hasPlaceholder, placeholder, type Facts } from "../preview/content";
import type { ModelCaller } from "../preview/writer";

export const AGENCY = "FutureStack Solutions";

/** What Claude returns. `subject` is only used for email. */
export const DraftSchema = z.object({
  subject: z.string().max(120),
  body: z.string().min(20).max(1500),
});
export type Draft = z.infer<typeof DraftSchema>;

export type OutreachFacts = Facts & {
  /** Live preview link, or null if the preview isn't published. */
  previewUrl: string | null;
  /** My name for the sign-off, e.g. "Rahim". */
  senderName: string | null;
};

const LIMITS: Record<OutreachChannel, { body: number; subject: boolean }> = {
  whatsapp: { body: 700, subject: false },
  email: { body: 1500, subject: true },
  call: { body: 1500, subject: false },
};

export const DRAFT_SYSTEM_PROMPT = `You write one short, honest first message from a small web design agency to a local business that has no website yet. The agency has already made a free concept preview site for them.

Rules:
- Use only the facts you are given. Never invent anything about the business: no reviews, ratings, awards, staff names, qualifications, years in business, prices, results, numbers or medical claims. Don't praise them with things you can't know.
- Don't mention Google, Google Maps, or how you found them.
- Say plainly that the preview is a concept you made without being asked, that it is not live as their website, and that there is no obligation.
- No prices, discounts, deadlines or pressure. No superlatives such as best or leading.
- If a fact you need is missing, write a placeholder in double square brackets, for example [[ADD: your name]].
- Plain, warm, respectful English. No emojis. No hashtags.`;

const CHANNEL_GUIDE: Record<OutreachChannel, string> = {
  whatsapp: "Channel: WhatsApp message. Under 90 words. No subject (leave subject empty). Greeting, one line on who you are, the preview link once, one simple question at the end.",
  email: "Channel: email. Subject under 60 characters, plain, no clickbait. Body under 150 words: greeting, who you are, the preview link once, one simple question, sign-off with the sender's name and the agency.",
  call: "Channel: phone call script for the sender to read. Under 180 words. No subject (leave subject empty). Short opener, who you are, two or three plain talking points, a question, and how you will send the link (ask for WhatsApp or email).",
};

export function buildDraftPrompt(channel: OutreachChannel, f: OutreachFacts): string {
  const v = (x: string | null) => (x && x.trim() ? x.trim() : "(not given)");
  return [
    CHANNEL_GUIDE[channel],
    "",
    `Agency: ${AGENCY}`,
    `Sender's name: ${v(f.senderName)}`,
    `Preview link: ${f.previewUrl ?? "(not published yet: use the placeholder [[ADD: preview link]])"}`,
    "",
    `Business name: ${v(f.name)}`,
    `Kind of business: ${f.niche}`,
    `City: ${f.city}`,
    `Services (from the business): ${v(f.services)}`,
  ].join("\n");
}

/** Problems that make a draft unusable. Empty list = valid. */
export function draftProblems(channel: OutreachChannel, d: Draft, f: OutreachFacts): string[] {
  const p: string[] = [];
  const lim = LIMITS[channel];
  if (d.body.length > lim.body) p.push(`body is ${d.body.length} characters, the limit for ${channel} is ${lim.body}`);
  if (lim.subject && d.subject.trim().length < 3) p.push("email needs a subject");
  if (!lim.subject && d.subject.trim()) p.push(`${channel} has no subject; leave it empty`);
  if (f.previewUrl && !d.body.includes(f.previewUrl)) p.push(`include the preview link ${f.previewUrl} exactly once`);
  if (/google/i.test(d.body + d.subject)) p.push("don't mention Google");
  const known = [f.previewUrl ?? "", f.senderName ?? "", AGENCY];
  for (const v of checkTexts([["subject", d.subject], ["body", d.body]], f, known)) {
    p.push(`"${v.text}" in ${v.field} (${v.rule})`);
  }
  return p;
}

export type DraftResult = { draft: Draft; source: "claude" | "sample" | "fallback"; attempts: number; notes: string[] };

/** Claude drafts; Zod + our checks validate; one retry with the reasons; then a safe sample. */
export async function writeDraft(channel: OutreachChannel, f: OutreachFacts, callModel: ModelCaller | null): Promise<DraftResult> {
  if (!callModel) return { draft: sampleDraft(channel, f), source: "sample", attempts: 0, notes: [] };

  const notes: string[] = [];
  let feedback: string | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let raw: unknown;
    try {
      raw = await callModel({ system: DRAFT_SYSTEM_PROMPT, prompt: buildDraftPrompt(channel, f), feedback });
    } catch (err) {
      notes.push(`Attempt ${attempt}: ${err instanceof Error ? err.message : String(err)}`);
      feedback = "Your previous reply could not be used. Reply again with valid output that matches the schema.";
      continue;
    }
    const parsed = DraftSchema.safeParse(raw);
    if (!parsed.success) {
      const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "reply"}: ${i.message}`);
      notes.push(`Attempt ${attempt}: invalid shape (${issues.join("; ")})`);
      feedback = `Your previous reply did not match the schema: ${issues.join("; ")}. Fix these and reply again.`;
      continue;
    }
    const problems = draftProblems(channel, parsed.data, f);
    if (problems.length) {
      notes.push(`Attempt ${attempt}: ${problems.slice(0, 6).join("; ")}`);
      feedback = `Your previous reply broke these rules: ${problems.slice(0, 8).join("; ")}. Fix them and reply again.`;
      continue;
    }
    return { draft: parsed.data, source: "claude", attempts: attempt, notes };
  }
  return { draft: sampleDraft(channel, f), source: "fallback", attempts: 2, notes };
}

/** Plain message from my facts only. Used with no API key and as the safe fallback. */
export function sampleDraft(channel: OutreachChannel, f: OutreachFacts): Draft {
  const name = f.name?.trim() || placeholder("business name");
  const me = f.senderName?.trim() || placeholder("your name");
  const link = f.previewUrl ?? placeholder("preview link");

  if (channel === "whatsapp") {
    return {
      subject: "",
      body: `Hello ${name}, this is ${me} from ${AGENCY}. I noticed you don't have a website yet, so I made a free concept of what one could look like for ${name}: ${link}\n\nIt's only a draft and not live as your site, and there's no obligation. Would you like to see what it would take to make it yours?`,
    };
  }
  if (channel === "email") {
    return {
      subject: `A website idea for ${name}`,
      body: `Hello ${name},\n\nI'm ${me} from ${AGENCY}. I made a free concept website for ${name} in ${f.city}, so you can see what it could look like:\n\n${link}\n\nIt's only a draft, it isn't live as your website, and there's no obligation. Would you be open to a short chat about it?\n\nThank you,\n${me}\n${AGENCY}`,
    };
  }
  return {
    subject: "",
    body: `Hello, is this ${name}? My name is ${me}, I'm calling from ${AGENCY}, a small web design team.\n\n- I saw you don't have a website yet, so I made a free concept of one for your business.\n- It's only a draft, not live, and there's no obligation.\n- I'd like to send you the link so you can look when you have time.\n\nCan I send it to you on WhatsApp or by email?\n\n(Link to send: ${link})`,
  };
}

/** Ready to send = no placeholders left. */
export function draftReady(d: Draft): boolean {
  return !hasPlaceholder(d.subject) && !hasPlaceholder(d.body);
}

/** WhatsApp wants an international number without "+". Local numbers starting with 0 get the country code. */
export function whatsappNumber(phone: string | null, countryCode = "880"): string | null {
  if (!phone || hasPlaceholder(phone)) return null;
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (trimmed.startsWith("+")) {
    /* already international */
  } else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = countryCode + digits.slice(1);
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export function whatsappHref(phone: string | null, text: string, countryCode = "880"): string | null {
  const n = whatsappNumber(phone, countryCode);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}

export function mailtoHref(email: string | null, subject: string, body: string): string | null {
  if (!email || hasPlaceholder(email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return null;
  return `mailto:${encodeURIComponent(email.trim())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function telLink(phone: string | null): string | null {
  if (!phone || hasPlaceholder(phone)) return null;
  const d = phone.replace(/[^\d+]/g, "");
  return d.length >= 6 ? `tel:${d}` : null;
}
