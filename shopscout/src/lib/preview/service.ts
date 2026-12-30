import "server-only";
import type { Lead } from "../pipeline";
import { createClaudeCaller } from "./claude";
import { CopySchema, type Facts } from "./content";
import type { z } from "zod";
import type { ModelCaller } from "./writer";

/** Claude when ANTHROPIC_API_KEY is set; otherwise null (the free sample writer is used). */
export function modelCaller(schema: z.ZodType = CopySchema): ModelCaller | null {
  const key = (process.env.ANTHROPIC_API_KEY ?? "").trim();
  if (!key) return null;
  const model = (process.env.CLAUDE_MODEL ?? "").trim() || "claude-sonnet-5-6";
  return createClaudeCaller(key, model, schema);
}

export function writerMode(): "claude" | "sample" {
  return (process.env.ANTHROPIC_API_KEY ?? "").trim() ? "claude" : "sample";
}

/** Only my verified fields and the search context. Never Google data, never private notes. */
export function factsFromLead(lead: Lead): Facts {
  return {
    name: lead.verifiedName,
    phone: lead.verifiedPhone,
    email: lead.verifiedEmail,
    address: lead.verifiedAddress,
    services: lead.verifiedServices,
    niche: lead.niche,
    city: lead.city,
  };
}

/** Checks the file really is the image type it claims (magic bytes), not just its name. */
export function sniffImage(bytes: Buffer): "image/webp" | "image/jpeg" | "image/png" | null {
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}

export const MAX_UPLOAD_BYTES = 700_000;
