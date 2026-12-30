"use server";

import { z } from "zod";
import { appTimeZone } from "@/lib/config";
import { DraftSchema, draftReady, writeDraft, type Draft } from "@/lib/outreach/draft";
import { requestOrigin } from "@/lib/origin";
import { afterSent, OUTREACH_CHANNELS, todayIn, type Lead, type Outreach } from "@/lib/pipeline";
import { effectiveState } from "@/lib/preview/content";
import { factsFromLead, modelCaller } from "@/lib/preview/service";
import { requireViewer } from "@/lib/session";
import type { Store } from "@/lib/store/types";

const Id = z.uuid();
const Channel = z.enum(OUTREACH_CHANNELS);
type Fail = { ok: false; error: string };
const DNC: Fail = { ok: false, error: "This lead is marked Do not contact." };

/** Drafts a message with Claude (or the free sample writer). Nothing is sent. */
export async function draftOutreachAction(
  leadId: string,
  channel: string,
): Promise<{ ok: true; draft: Draft; source: "claude" | "sample" | "fallback"; notes: string[]; previewUrl: string | null } | Fail> {
  const parsed = z.object({ leadId: Id, channel: Channel }).safeParse({ leadId, channel });
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  const { store } = await requireViewer();
  const lead = await store.getLead(parsed.data.leadId);
  if (!lead) return { ok: false, error: "Lead not found" };
  if (lead.doNotContact) return DNC;

  const preview = await store.getPreviewByLead(lead.id);
  const previewUrl = preview && effectiveState(preview) === "live" ? `${await requestOrigin()}/p/${preview.slug}` : null;
  const senderName = (process.env.AGENCY_SENDER_NAME ?? "").trim() || null;

  const res = await writeDraft(parsed.data.channel, { ...factsFromLead(lead), previewUrl, senderName }, modelCaller(DraftSchema));
  return { ok: true, draft: res.draft, source: res.source, notes: res.notes, previewUrl };
}

const MessageInput = z.object({
  leadId: Id,
  channel: Channel,
  subject: z.string().trim().max(120),
  body: z.string().trim().min(1, "Write the message first").max(4800),
});

function asLogText(channel: string, subject: string, body: string) {
  return channel === "email" && subject ? `Subject: ${subject}\n\n${body}` : body;
}

/** New lead -> contacted; follow-up 3 days from today (business time zone). */
async function applySent(store: Store, lead: Lead): Promise<Lead> {
  const next = afterSent(lead, todayIn(appTimeZone()));
  let updated = lead;
  if (next.status) updated = (await store.setLeadStatus(lead.id, next.status)) ?? updated;
  return (await store.updateLead(lead.id, { nextFollowUp: next.nextFollowUp })) ?? updated;
}

/** I sent it by hand (copied, or opened in mail/WhatsApp). Logs it and updates the lead. */
export async function markSentAction(input: z.input<typeof MessageInput>): Promise<{ ok: true; outreach: Outreach; lead: Lead } | Fail> {
  const parsed = MessageInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message" };
  if (!draftReady({ subject: parsed.data.subject, body: parsed.data.body })) {
    return { ok: false, error: "Fill or remove the [[placeholders]] first." };
  }

  const { store } = await requireViewer();
  const lead = await store.getLead(parsed.data.leadId);
  if (!lead) return { ok: false, error: "Lead not found" };
  if (lead.doNotContact) return DNC;

  const outreach = await store.addOutreach({
    leadId: lead.id,
    channel: parsed.data.channel,
    draft: asLogText(parsed.data.channel, parsed.data.subject, parsed.data.body),
    sentAt: new Date().toISOString(),
    outcome: null,
  });
  return { ok: true, outreach, lead: await applySent(store, lead) };
}

/** Keeps a draft in the log without sending. */
export async function saveDraftAction(input: z.input<typeof MessageInput>): Promise<{ ok: true; outreach: Outreach } | Fail> {
  const parsed = MessageInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message" };
  const { store } = await requireViewer();
  const lead = await store.getLead(parsed.data.leadId);
  if (!lead) return { ok: false, error: "Lead not found" };
  if (lead.doNotContact) return DNC;
  const outreach = await store.addOutreach({
    leadId: lead.id,
    channel: parsed.data.channel,
    draft: asLogText(parsed.data.channel, parsed.data.subject, parsed.data.body),
    sentAt: null,
    outcome: null,
  });
  return { ok: true, outreach };
}

/** Marks a saved draft in the log as sent. */
export async function markLoggedSentAction(outreachId: string): Promise<{ ok: true; outreach: Outreach; lead: Lead } | Fail> {
  if (!Id.safeParse(outreachId).success) return { ok: false, error: "Invalid request" };
  const { store } = await requireViewer();
  const o = await store.getOutreach(outreachId);
  const lead = o && (await store.getLead(o.leadId));
  if (!o || !lead) return { ok: false, error: "Not found" };
  if (lead.doNotContact) return DNC;
  if (o.sentAt) return { ok: false, error: "Already marked sent" };
  if (!draftReady({ subject: "", body: o.draft })) return { ok: false, error: "This draft still has [[placeholders]]." };
  const sent = await store.markOutreachSent(o.id, new Date().toISOString());
  if (!sent) return { ok: false, error: "Not found" };
  return { ok: true, outreach: sent, lead: await applySent(store, lead) };
}

export async function setDoNotContactAction(leadId: string, value: boolean): Promise<{ ok: true; lead: Lead } | Fail> {
  const parsed = z.object({ leadId: Id, value: z.boolean() }).safeParse({ leadId, value });
  if (!parsed.success) return { ok: false, error: "Invalid request" };
  const { store } = await requireViewer();
  const lead = await store.updateLead(parsed.data.leadId, { doNotContact: parsed.data.value });
  return lead ? { ok: true, lead } : { ok: false, error: "Lead not found" };
}
