import "server-only";
import { headers } from "next/headers";

/** This app's own origin, for building preview links (e.g. https://scout.example.com). */
export async function requestOrigin(): Promise<string> {
  const fixed = (process.env.APP_ORIGIN ?? "").trim().replace(/\/$/, "");
  if (fixed) return fixed;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
