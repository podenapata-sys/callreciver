import "server-only";
import path from "node:path";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { assertLocalModeAllowed, localMode } from "./config";
import { LocalFileStore } from "./store/local";
import { SupabaseStore } from "./store/supabase";
import type { Store } from "./store/types";
import { createClient } from "./supabase/server";

export type Viewer = { id: string; email: string | null; local: boolean };

const LOCAL_DB_FILE = path.join(process.cwd(), ".data", "local-db.json");
let localStore: LocalFileStore | null = null;

/** Dev-only local database (Supabase not configured). One instance per server process. */
export function getLocalStore(): LocalFileStore {
  assertLocalModeAllowed();
  localStore ??= new LocalFileStore(LOCAL_DB_FILE);
  return localStore;
}

/**
 * The data access layer entry point: verifies who is signed in and returns a
 * store scoped to them. Call it in every page, server action and route handler.
 */
export async function requireViewer(): Promise<{ viewer: Viewer; store: Store }> {
  await connection(); // private data: always render per request, never at build time
  if (localMode()) {
    return { viewer: { id: "local", email: null, local: true }, store: getLocalStore() };
  }

  const supabase = await createClient();
  // getClaims() verifies the token signature; never trust getSession() on the server.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) redirect("/login");

  return {
    viewer: { id: claims.sub, email: (claims.email as string | undefined) ?? null, local: false },
    store: new SupabaseStore(supabase, claims.sub),
  };
}
