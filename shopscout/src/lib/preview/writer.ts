import { CopySchema, placeholder, TEMPLATE_DEFAULTS, type Copy, type Facts, type Template } from "./content";
import { findViolations } from "./claims";

/**
 * Calls the model once. Returns the raw object it produced (unvalidated), or
 * throws if the reply was unusable (refusal, cut off, schema failure, bad JSON).
 */
export type ModelCaller = (input: { system: string; prompt: string; feedback: string | null }) => Promise<unknown>;

export type WriteResult = {
  copy: Copy;
  source: "claude" | "sample" | "fallback";
  attempts: number;
  /** Why earlier attempts were rejected, shown in the editor. */
  notes: string[];
};

export const SYSTEM_PROMPT = `You write short website copy for a small local business, for a concept preview site.

Use only the facts you are given. Never invent anything: no reviews, ratings or testimonials, no awards, no prices or discounts, no staff names or titles, no qualifications or certifications, no years in business or founding dates, no numbers, and no medical or health claims (nothing about curing, healing, pain, safety, results or guarantees). No superlatives such as best, leading or top-rated.

When a fact the page needs is missing, write a placeholder in double square brackets saying what to add, for example [[ADD: opening hours]] or [[ADD: what makes this business different]]. A placeholder is always better than a guess.

Services: list only services named in the facts, in plain words. If no services are given, return one service whose title and description are placeholders.

Write in clear, warm, plain English. Keep the headline under 60 characters and the call to action under 30.`;

export function buildPrompt(facts: Facts, template: Template): string {
  const v = (x: string | null) => (x && x.trim() ? x.trim() : "(not given)");
  return [
    `Template: ${template} website`,
    `Kind of business: ${facts.niche}`,
    `City: ${facts.city}`,
    `Business name: ${v(facts.name)}`,
    `Services (from the business): ${v(facts.services)}`,
    `Address: ${v(facts.address)}`,
    "",
    "Write the headline, subheadline, about text, services and call to action.",
  ].join("\n");
}

/**
 * Claude writes the copy; Zod validates the shape and our claim check rejects
 * invented facts. One retry with the reasons; then a safe template fallback.
 */
export async function writeCopy(facts: Facts, template: Template, callModel: ModelCaller | null): Promise<WriteResult> {
  if (!callModel) return { copy: sampleCopy(facts, template), source: "sample", attempts: 0, notes: [] };

  const notes: string[] = [];
  let feedback: string | null = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    let raw: unknown;
    try {
      raw = await callModel({ system: SYSTEM_PROMPT, prompt: buildPrompt(facts, template), feedback });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notes.push(`Attempt ${attempt}: ${msg}`);
      feedback = "Your previous reply could not be used. Reply again with valid output that matches the schema.";
      continue;
    }

    const parsed = CopySchema.safeParse(raw);
    if (!parsed.success) {
      const problems = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "reply"}: ${i.message}`);
      notes.push(`Attempt ${attempt}: invalid shape (${problems.join("; ")})`);
      feedback = `Your previous reply did not match the schema: ${problems.join("; ")}. Fix these and reply again.`;
      continue;
    }

    const violations = findViolations(parsed.data, facts);
    if (violations.length) {
      const list = violations.slice(0, 8).map((x) => `"${x.text}" in ${x.field} (${x.rule})`);
      notes.push(`Attempt ${attempt}: invented facts (${list.join("; ")})`);
      feedback = `Your previous reply contained claims that are not in the facts: ${list.join("; ")}. Remove them or use [[ADD: ...]] placeholders.`;
      continue;
    }

    return { copy: parsed.data, source: "claude", attempts: attempt, notes };
  }

  return { copy: sampleCopy(facts, template), source: "fallback", attempts: 2, notes };
}

/** Deterministic copy from my facts only. Used with no API key, and as the safe fallback. */
export function sampleCopy(facts: Facts, template: Template): Copy {
  const name = facts.name?.trim() || placeholder("business name");
  const services = (facts.services ?? "")
    .split(/[\n,;•]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 8)
    .map((s) => ({ title: s.slice(0, 60), description: placeholder(`one line about ${s.slice(0, 40)}`) }));

  const kind = facts.niche.trim().toLowerCase();
  const lines: Record<Template, { headline: string; sub: string; about: string }> = {
    clinic: {
      headline: `${name} in ${facts.city}`,
      sub: `Your local ${kind} in ${facts.city}. Call us to book a visit.`,
      about: `${name} is a ${kind} in ${facts.city}. ${placeholder("a few sentences about the clinic, in the owner's words")}`,
    },
    restaurant: {
      headline: `${name}, ${facts.city}`,
      sub: `Come and eat with us in ${facts.city}.`,
      about: `${name} is a ${kind} in ${facts.city}. ${placeholder("what the food and the place are like")}`,
    },
    service: {
      headline: `${name} in ${facts.city}`,
      sub: `Local ${kind} serving ${facts.city}.`,
      about: `${name} is a ${kind} working in ${facts.city}. ${placeholder("what the business does and how it works with customers")}`,
    },
  };

  return {
    headline: lines[template].headline.slice(0, 90),
    subheadline: lines[template].sub,
    about: lines[template].about,
    services: services.length ? services : [{ title: placeholder("a service"), description: placeholder("one line about it") }],
    callToAction: TEMPLATE_DEFAULTS[template].cta,
  };
}
