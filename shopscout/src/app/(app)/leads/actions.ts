"use server";

import { z } from "zod";
import { appTimeZone } from "@/lib/config";
import { afterSent, LEAD_STATUSES, OUTREACH_CHANNELS, todayIn, type Lead, type Outreach } from "@/lib/pipeline";
import { requireViewer } from "@/lib/session";
import { WEBSITE_STATES } from "@/lib/website-state";

// No revalidatePath here on purpose: re-rendering the lead page would fetch
// Google details again and spend a Places request. Pages are dynamic, so
// Pipeline and Numbers are fresh on every visit anyway.

const Id = z.uuid().or(z.string().regex(/^[0-9a-f-]{36}$/i));

/** "" -> null, trimmed text otherwise. */
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();

const optMoney = z
  .union([z.string(), z.number(), z.null()])
  .transform((v, ctx) => {
    if (v === null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
    if (!Number.isFinite(n) || n < 0 || n > 1e10) {
      ctx.addIssue({ code: "custom", message: "Deal values must be 0 or more" });
      return z.NEVER;
    }
    return Math.round(n * 100) / 100;
  });

const LeadPatchInput = z
  .object({
    websiteState: z.enum(WEBSITE_STATES),
    verifiedName: optText(200),
    verifiedPhone: optText(60),
    verifiedEmail: z
      .string()
      .trim()
      .max(200)
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .refine((v) => v === null || z.email().safeParse(v).success, "Email doesn't look right"),
    verifiedAddress: optText(400),
    verifiedServices: optText(1000),
    notes: optText(5000),
    nextFollowUp: z
      .string()
      .trim()
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid date"),
    dealUpfront: optMoney,
    dealMonthly: optMoney,
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .refine((v) => v === null || /^[A-Z]{3}$/.test(v), "Currency is a 3-letter code, e.g. BDT or USD"),
  })
  .partial();

export type LeadPatchInputType = z.input<typeof LeadPatchInput>;
type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export async function updateLeadAction(id: string, input: LeadPatchInputType): Promise<Result<Lead>> {
  const idOk = Id.safeParse(id);
  const parsed = LeadPatchInput.safeParse(input);
  if (!idOk.success) return { ok: false, error: "Lead not found" };
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };

  const { store } = await requireViewer();
  const lead = await store.updateLead(id, parsed.data);
  return lead ? { ok: true, data: lead } : { ok: false, error: "Lead not found" };
}

export async function setStatusAction(id: string, status: string): Promise<Result<Lead>> {
  const parsed = z.object({ id: Id, status: z.enum(LEAD_STATUSES) }).safeParse({ id, status });
  if (!parsed.success) return { ok: false, error: "Invalid status" };

  const { store } = await requireViewer();
  const lead = await store.setLeadStatus(parsed.data.id, parsed.data.status);
  return lead ? { ok: true, data: lead } : { ok: false, error: "Lead not found" };
}

const OutreachInput = z.object({
  leadId: Id,
  channel: z.enum(OUTREACH_CHANNELS),
  draft: z.string().trim().min(1, "Write what you sent or said").max(5000),
  sentAt: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .refine((v) => v === null || !Number.isNaN(Date.parse(v)), "Use a valid date and time")
    .transform((v) => (v === null ? null : new Date(v).toISOString())),
  outcome: optText(1000),
});

export async function addOutreachAction(
  input: z.input<typeof OutreachInput>,
): Promise<{ ok: true; data: Outreach; lead: Lead } | { ok: false; error: string }> {
  const parsed = OutreachInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid entry" };

  const { store } = await requireViewer();
  const lead = await store.getLead(parsed.data.leadId);
  if (!lead) return { ok: false, error: "Lead not found" };
  if (lead.doNotContact) return { ok: false, error: "This lead is marked Do not contact." };
  try {
    const data = await store.addOutreach(parsed.data);
    let updated = lead;
    if (data.sentAt) {
      // Logging a sent message counts as marking it sent: contacted + follow-up in 3 days.
      const next = afterSent(lead, todayIn(appTimeZone()));
      if (next.status) updated = (await store.setLeadStatus(lead.id, next.status)) ?? updated;
      updated = (await store.updateLead(lead.id, { nextFollowUp: next.nextFollowUp })) ?? updated;
    }
    return { ok: true, data, lead: updated };
  } catch (err) {
    console.error("addOutreachAction failed:", err instanceof Error ? err.message : err);
    return { ok: false, error: "Could not log the message." };
  }
}
