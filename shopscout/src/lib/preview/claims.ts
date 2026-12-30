import { PLACEHOLDER_RE, type Copy, type Facts } from "./content";

/**
 * Claude must never invent reviews, awards, prices, staff, qualifications,
 * years in business or medical claims. These patterns catch the common forms.
 * A match is allowed only if the same words appear in my verified facts.
 */
const RULES: { rule: string; re: RegExp }[] = [
  { rule: "reviews or ratings", re: /\b(reviews?|testimonials?|rated|ratings?|stars?|five[- ]star|5[- ]star)\b|★/gi },
  { rule: "awards", re: /\b(award[- ]?winning|awards?|recognised|recognized as|voted)\b/gi },
  { rule: "prices", re: /(৳|\$|£|€|₹)\s?\d|\b\d+\s?(tk|taka|bdt|usd|dollars?)\b|\b(prices?|pricing|affordable|cheapest|discounts?|free of charge|% off)\b/gi },
  // Case-sensitive on purpose: a title followed by a Capitalised name ("Dr. Rahman"), not "a dentist in Dhaka".
  { rule: "staff names or titles", re: /\b([Dd]r\.?|[Dd]octor|[Dd]entist|[Ss]urgeon|[Cc]hef|[Pp]rof\.?|Mr\.?|Mrs\.?|Ms\.?)\s+[A-Z][a-z]+|\b[Oo]ur (team of|(doctors|dentists|staff|specialists|chefs) (are|include))\b/g },
  { rule: "qualifications", re: /\b(certified|accredited|licensed|qualified|board[- ]certified|degree|mbbs|bds|fcps|diploma)\b/gi },
  { rule: "years in business", re: /\b(since\s+(19|20)\d{2}|established|founded|\d+\+?\s+years?|decades?|years of experience)\b/gi },
  { rule: "medical claims", re: /\b(cure[sd]?|heal(s|ed|ing)?|painless|pain[- ]free|guarantee[sd]?|100%|risk[- ]free|safe and effective|clinically proven|miracle|permanent results?)\b/gi },
  { rule: "superlatives", re: /\b(best|#1|number one|leading|top[- ]rated|finest|most trusted)\b/gi },
];

export type Violation = { rule: string; text: string; field: string };

function factsText(f: Facts, extraKnown: string[]): string {
  return [f.name, f.phone, f.email, f.address, f.services, f.niche, f.city, ...extraKnown]
    .filter(Boolean)
    .join(" \n ")
    .toLowerCase();
}

/**
 * Lists every invented-looking claim in the given text fields. Text inside
 * [[placeholders]] is ignored. `extraKnown` is text that may appear freely
 * (for outreach: my preview link, my name, my agency's name).
 */
export function checkTexts(fields: [string, string][], facts: Facts, extraKnown: string[] = []): Violation[] {
  const known = factsText(facts, extraKnown);
  const knownDigits = known.replace(/\D/g, " ");
  const out: Violation[] = [];
  for (const [field, raw] of fields) {
    const text = raw.replace(PLACEHOLDER_RE, " ");
    for (const { rule, re } of RULES) {
      for (const m of text.matchAll(re)) {
        if (!known.includes(m[0].toLowerCase().trim())) out.push({ rule, text: m[0], field });
      }
    }
    // Any number must come from my facts (blocks invented counts, years, prices).
    for (const m of text.matchAll(/\d[\d,.]*/g)) {
      const digits = m[0].replace(/\D/g, "");
      if (digits && !knownDigits.split(/\s+/).some((d) => d.includes(digits))) out.push({ rule: "numbers not in my facts", text: m[0], field });
    }
  }
  return out;
}

/** Website copy check. */
export function findViolations(copy: Copy, facts: Facts): Violation[] {
  return checkTexts(
    [
      ["headline", copy.headline],
      ["subheadline", copy.subheadline],
      ["about", copy.about],
      ["callToAction", copy.callToAction],
      ...copy.services.flatMap((s, i): [string, string][] => [
        [`services[${i}].title`, s.title],
        [`services[${i}].description`, s.description],
      ]),
    ],
    facts,
  );
}
