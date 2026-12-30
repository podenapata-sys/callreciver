import "server-only";

/**
 * Server-side view of the environment. Secret values never leave this module
 * except to the server code that needs them.
 */
const clean = (v: string | undefined) => (v ?? "").trim();

export function supabaseConfigured(): boolean {
  return Boolean(clean(process.env.NEXT_PUBLIC_SUPABASE_URL) && clean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY));
}

/** Local file mode: no Supabase keys. Development only. */
export function localMode(): boolean {
  return !supabaseConfigured();
}

export function assertLocalModeAllowed() {
  if (localMode() && process.env.NODE_ENV === "production") {
    throw new Error(
      "Supabase is not configured. The local file database only runs with `npm run dev`. " +
        "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY for production.",
    );
  }
}

/** Sample data mode: no Google Places key. */
export function sampleMode(): boolean {
  return !clean(process.env.GOOGLE_PLACES_KEY);
}

export function googlePlacesKey(): string {
  return clean(process.env.GOOGLE_PLACES_KEY);
}

export function monthlySearchLimit(): number {
  const n = Number(clean(process.env.MONTHLY_SEARCH_LIMIT) || "900");
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 900;
}

/** Time zone used for "today" (follow-ups and overdue). Default Asia/Dhaka. */
export function appTimeZone(): string {
  const tz = clean(process.env.APP_TIMEZONE) || "Asia/Dhaka";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz;
  } catch {
    return "Asia/Dhaka";
  }
}
