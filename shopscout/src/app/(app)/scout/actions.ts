"use server";

import { z } from "zod";
import { requireViewer } from "@/lib/session";
import { scoutSetup } from "@/lib/scout-service";
import { runSearch, type SearchOutcome } from "@/lib/search";
import { PlacesApiError } from "@/lib/places/google";

const SearchInput = z.object({
  niche: z.string().trim().min(2, "Enter a niche, e.g. dentist").max(80),
  city: z.string().trim().min(2, "Enter a city").max(80),
});

export type SearchActionResult =
  | ({ ok: true; sample: boolean; niche: string; city: string } & SearchOutcome)
  | { ok: false; error: string; usage?: number; limit?: number };

/** Runs only when the user presses Search. Never called on map movement. */
export async function searchAction(input: { niche: string; city: string }): Promise<SearchActionResult> {
  const parsed = SearchInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid search" };

  const { store } = await requireViewer();
  const setup = scoutSetup();

  // Google rule: real Places results may only be shown on a Google Map.
  if (!setup.sample && !(process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "").trim()) {
    return {
      ok: false,
      error: "Set NEXT_PUBLIC_GOOGLE_MAPS_KEY first: Google Places results can only be shown on a Google Map.",
    };
  }

  try {
    const outcome = await runSearch(parsed.data, { store, ...setup });
    return { ok: true, sample: setup.sample, ...parsed.data, ...outcome };
  } catch (err) {
    const usage = await store.usageThisMonth(setup.group).catch(() => undefined);
    const message =
      err instanceof PlacesApiError
        ? err.message
        : err instanceof Error && err.name === "TimeoutError"
          ? "Google Places did not answer in time. Try again."
          : "Search failed. Check the server log.";
    if (!(err instanceof PlacesApiError)) console.error("searchAction failed:", err instanceof Error ? err.message : err);
    return { ok: false, error: message, usage, limit: setup.limit };
  }
}

const SaveInput = z.object({
  placeId: z.string().trim().min(1).max(300),
  niche: z.string().trim().min(1).max(80),
  city: z.string().trim().min(1).max(80),
  websiteState: z.enum(["none", "social_only", "has_site"]),
});

export type SaveActionResult = { ok: true; created: boolean } | { ok: false; error: string };

/** Stores place_id plus my own search context. Nothing else from Google is saved. */
export async function saveLeadAction(input: z.input<typeof SaveInput>): Promise<SaveActionResult> {
  const parsed = SaveInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid lead" };

  const { store } = await requireViewer();
  if (!scoutSetup().sample && parsed.data.placeId.startsWith("sample_")) {
    return { ok: false, error: "Sample businesses can't be saved while a Google key is set." };
  }
  try {
    const { created } = await store.saveLead(parsed.data);
    return { ok: true, created };
  } catch (err) {
    console.error("saveLeadAction failed:", err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not save the lead." };
  }
}
