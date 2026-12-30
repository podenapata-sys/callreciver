import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Pattern from supabase.com/docs/guides/auth/server-side/nextjs (checked 2026-12-30).
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component. Safe to ignore: proxy.ts refreshes sessions.
        }
      },
    },
  });
}
