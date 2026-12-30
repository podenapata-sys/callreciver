"use client";

import { useId, useState, useTransition } from "react";
import { draftReady, mailtoHref, telLink, whatsappHref, type Draft } from "@/lib/outreach/draft";
import { CHANNEL_LABEL, formatDate, OUTREACH_CHANNELS, STATUS_LABEL, type Lead, type Outreach, type OutreachChannel } from "@/lib/pipeline";
import { addOutreachAction } from "../actions";
import { draftOutreachAction, markLoggedSentAction, markSentAction, saveDraftAction } from "./outreach-actions";

const input = "w-full min-w-0 rounded-md border border-line bg-white px-3 py-2 text-sm text-ink";
const btn = "rounded-md px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50";
const TAB_LABEL: Record<OutreachChannel, string> = { whatsapp: "WhatsApp", email: "Email", call: "Call script" };

type Props = {
  lead: Lead;
  onLeadChange: (l: Lead) => void;
  initial: Outreach[];
  writer: "claude" | "sample";
  countryCode: string;
  timeZone: string;
};

export function OutreachPanel({ lead, onLeadChange, initial, writer, countryCode, timeZone }: Props) {
  const [items, setItems] = useState(initial);
  const [channel, setChannel] = useState<OutreachChannel>(lead.verifiedPhone ? "whatsapp" : lead.verifiedEmail ? "email" : "whatsapp");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [opened, setOpened] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const subjectId = useId();
  const bodyId = useId();

  const sentLog = (o: Outreach, l: Lead) => {
    setItems((xs) => [o, ...xs.filter((x) => x.id !== o.id)]);
    onLeadChange(l);
    setMsg({ ok: true, text: `Logged as sent. Status: ${STATUS_LABEL[l.status]} · follow-up ${l.nextFollowUp ? formatDate(l.nextFollowUp) : "none"}` });
  };

  if (lead.doNotContact) {
    return (
      <section className="rounded-lg border border-line bg-white p-4" aria-labelledby="outreach-h">
        <h2 id="outreach-h" className="text-sm font-semibold">Outreach</h2>
        <p className="mt-1 text-sm text-muted">Do not contact is on, so drafting and logging are hidden for this lead.</p>
        <History items={items} timeZone={timeZone} />
      </section>
    );
  }

  const ready = draft ? draftReady(draft) : false;
  const text = draft ? (channel === "email" ? draft.body : draft.body) : "";
  const openHref = !draft
    ? null
    : channel === "email"
      ? mailtoHref(lead.verifiedEmail, draft.subject, draft.body)
      : channel === "whatsapp"
        ? whatsappHref(lead.verifiedPhone, draft.body, countryCode)
        : telLink(lead.verifiedPhone);
  const openLabel = channel === "email" ? "Open in mail app" : channel === "whatsapp" ? "Open WhatsApp" : "Call now";
  const missingContact =
    channel === "email" ? (!lead.verifiedEmail ? "Add a verified email to open your mail app." : null) : !lead.verifiedPhone ? "Add a verified phone to open WhatsApp or call." : null;

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-white p-4" aria-labelledby="outreach-h">
      <h2 id="outreach-h" className="text-sm font-semibold">Outreach</h2>

      <div role="tablist" aria-label="Channel" className="flex flex-wrap gap-1">
        {OUTREACH_CHANNELS.map((c) => (
          <button
            key={c}
            role="tab"
            type="button"
            aria-selected={channel === c}
            onClick={() => {
              setChannel(c);
              setDraft(null);
              setOpened(false);
              setNotes([]);
            }}
            className={`rounded-md px-3 py-1.5 text-sm ${channel === c ? "bg-ink font-semibold text-white" : "border border-line text-muted hover:text-ink"}`}
          >
            {TAB_LABEL[c]}
          </button>
        ))}
      </div>

      {!draft ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={pending}
            className={`${btn} bg-accent text-white hover:bg-accent-hover`}
            onClick={() =>
              start(async () => {
                setMsg(null);
                const res = await draftOutreachAction(lead.id, channel);
                if (!res.ok) return setMsg({ ok: false, text: res.error });
                setDraft(res.draft);
                setPreviewUrl(res.previewUrl);
                setNotes(res.source === "fallback" ? [...res.notes, "Used the safe sample message instead."] : res.notes);
                setOpened(false);
              })
            }
          >
            {pending ? (writer === "claude" ? "Claude is drafting…" : "Drafting…") : writer === "claude" ? `Draft ${TAB_LABEL[channel]} with Claude` : `Draft ${TAB_LABEL[channel]}`}
          </button>
          <span className="text-xs text-muted">Uses your verified fields and the live preview link. Nothing is sent from the app.</span>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {!previewUrl && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">The preview isn&rsquo;t live, so the link is a placeholder. Publish it first.</p>
          )}
          {notes.length > 0 && (
            <details className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <summary className="cursor-pointer font-semibold">Earlier drafts were rejected ({notes.length})</summary>
              <ul className="mt-1 list-disc pl-4">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </details>
          )}
          {channel === "email" && (
            <div className="flex flex-col gap-1">
              <label htmlFor={subjectId} className="text-xs font-medium text-muted">Subject</label>
              <input id={subjectId} className={input} value={draft.subject} maxLength={120} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label htmlFor={bodyId} className="text-xs font-medium text-muted">{channel === "call" ? "Call script" : "Message"}</label>
            <textarea id={bodyId} className={input} rows={channel === "whatsapp" ? 6 : 10} value={draft.body} maxLength={4800} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          </div>
          {!ready && <p className="text-xs font-medium text-red-700">Fill or remove the [[placeholders]] before sending.</p>}
          {missingContact && <p className="text-xs text-muted">{missingContact}</p>}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!ready}
              className={`${btn} border border-line`}
              onClick={async () => {
                await navigator.clipboard.writeText(channel === "email" ? `${draft.subject}\n\n${text}` : text);
                setOpened(true);
                setMsg({ ok: true, text: "Copied. Paste it, send it, then mark it sent." });
              }}
            >
              Copy
            </button>
            {openHref && ready ? (
              <a
                href={openHref}
                target={channel === "whatsapp" ? "_blank" : undefined}
                rel="noopener noreferrer"
                onClick={() => setOpened(true)}
                className={`${btn} border border-accent text-accent hover:bg-accent-soft`}
              >
                {openLabel}
              </a>
            ) : (
              <span className={`${btn} cursor-not-allowed border border-line text-muted opacity-50`} aria-disabled="true">
                {openLabel}
              </span>
            )}
            <button
              type="button"
              disabled={pending || !ready}
              className={`${btn} ${opened ? "bg-accent text-white hover:bg-accent-hover" : "border border-accent text-accent"}`}
              onClick={() =>
                start(async () => {
                  const res = await markSentAction({ leadId: lead.id, channel, subject: draft.subject, body: draft.body });
                  if (!res.ok) return setMsg({ ok: false, text: res.error });
                  sentLog(res.outreach, res.lead);
                  setDraft(null);
                  setOpened(false);
                })
              }
            >
              Mark as sent
            </button>
            <button
              type="button"
              disabled={pending}
              className="text-sm text-muted underline hover:text-ink"
              onClick={() =>
                start(async () => {
                  const res = await saveDraftAction({ leadId: lead.id, channel, subject: draft.subject, body: draft.body });
                  if (!res.ok) return setMsg({ ok: false, text: res.error });
                  setItems((xs) => [res.outreach, ...xs]);
                  setDraft(null);
                  setMsg({ ok: true, text: "Saved as a draft in the log." });
                })
              }
            >
              Save as draft
            </button>
            <button type="button" className="text-sm text-muted underline hover:text-ink" onClick={() => setDraft(null)}>
              Discard
            </button>
          </div>
          {opened && <p className="text-xs text-muted">Sent it? Click “Mark as sent” to log it, move the lead to Contacted and set a follow-up in 3 days.</p>}
        </div>
      )}

      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-accent-soft text-accent-hover" : "bg-red-50 text-red-800"}`}>
          {msg.text}
        </p>
      )}

      <History
        items={items}
        timeZone={timeZone}
        onMarkSent={(id) =>
          start(async () => {
            const res = await markLoggedSentAction(id);
            if (!res.ok) return setMsg({ ok: false, text: res.error });
            sentLog(res.outreach, res.lead);
          })
        }
      />

      <ManualLog
        leadId={lead.id}
        onLogged={(o, l) => {
          setItems((xs) => [o, ...xs]);
          onLeadChange(l);
        }}
      />
    </section>
  );
}

function History({ items, timeZone, onMarkSent }: { items: Outreach[]; timeZone: string; onMarkSent?: (id: string) => void }) {
  const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <ol className="divide-y divide-line border-t border-line" aria-label="Outreach log">
      {items.map((o) => (
        <li key={o.id} className="py-2.5 text-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="rounded bg-canvas px-1.5 py-0.5 font-semibold text-ink">{CHANNEL_LABEL[o.channel]}</span>
            <span>{o.sentAt ? `Sent ${fmt(o.sentAt)}` : `Draft, not sent · ${fmt(o.createdAt)}`}</span>
            {!o.sentAt && onMarkSent && (
              <button type="button" className="font-semibold text-accent underline" onClick={() => onMarkSent(o.id)}>
                Mark as sent
              </button>
            )}
          </div>
          <p className="mt-1 whitespace-pre-wrap">{o.draft}</p>
          {o.outcome && <p className="mt-1 text-xs text-muted">Outcome: {o.outcome}</p>}
        </li>
      ))}
      {items.length === 0 && <li className="py-3 text-xs text-muted">Nothing logged yet.</li>}
    </ol>
  );
}

/** For things sent outside the drafter (a reply, a call you just made). */
function ManualLog({ leadId, onLogged }: { leadId: string; onLogged: (o: Outreach, l: Lead) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [formKey, setFormKey] = useState(0);
  return (
    <details className="rounded-md border border-line px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">Log something else</summary>
      <form
        key={formKey}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setError(null);
          start(async () => {
            const res = await addOutreachAction({
              leadId,
              channel: f.get("channel") as OutreachChannel,
              draft: f.get("draft") as string,
              sentAt: f.get("sentAt") ? new Date(f.get("sentAt") as string).toISOString() : "",
              outcome: f.get("outcome") as string,
            });
            if (!res.ok) return setError(res.error);
            onLogged(res.data, res.lead);
            setFormKey((k) => k + 1);
          });
        }}
        className="mt-2 grid gap-2 sm:grid-cols-[8rem_1fr]"
      >
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Channel
          <select name="channel" defaultValue="call" className={input}>
            {OUTREACH_CHANNELS.map((c) => (
              <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Sent at <span className="sr-only">(leave empty if not sent)</span>
          <input name="sentAt" type="datetime-local" className={input} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted sm:col-span-2">
          Message or call summary
          <textarea name="draft" rows={3} required maxLength={5000} className={input} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted sm:col-span-2">
          Outcome
          <input name="outcome" maxLength={1000} placeholder="e.g. No answer, asked for prices…" className={input} />
        </label>
        <div className="flex items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={pending} className={`${btn} border border-accent text-accent hover:bg-accent-soft`}>
            {pending ? "Logging…" : "Log it"}
          </button>
          {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
        </div>
      </form>
    </details>
  );
}
