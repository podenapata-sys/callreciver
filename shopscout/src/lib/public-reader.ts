import "server-only";
import { createClient } from "@supabase/supabase-js";
import { localMode } from "./config";
import { getLocalStore } from "./session";
import { SupabasePublicReader } from "./store/supabase";
import type { PublicReader } from "./store/types";

/** Anonymous read path for /p/[slug]. Never uses cookies or the service role key. */
export function getPublicReader(): PublicReader {
  if (localMode()) return getLocalStore();
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return new SupabasePublicReader(db);
}
