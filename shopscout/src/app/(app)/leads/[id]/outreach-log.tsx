"use client";

import { useState, useTransition } from "react";
import { CHANNEL_LABEL, OUTREACH_CHANNELS, type Outreach, type OutreachChannel } from "@/lib/pipeline";
import { addOutreachAction } from "../actions";

const input = "rounded-md border border-line bg-white px-3 py-2 text-sm text-ink";

/** Manual log of messages and calls. Nothing is sent from the app. */
export function OutreachLog({ leadId, initial, timeZone }: { leadId: string; initial: Outreach[]; timeZone: string }) {
  const [items, setItems] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [formKey, setFormKey] = useState(0);

  return (
    <section className="rounded-lg border border-line bg-white p-4" aria-labelledby="outreach-h">
      <h2 id="outreach-h" className="text-sm font-semibold">
        Outreach log
      </h2>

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
              // datetime-local has no zone: convert here, in the browser's own time zone.
              sentAt: f.get("sentAt") ? new Date(f.get("sentAt") as string).toISOString() : "",
              outcome: f.get("outcome") as string,
            });
            if (!res.ok) return setError(res.error);
            setItems((xs) => [res.data, ...xs]);
            setFormKey((k) => k + 1);
          });
        }}
        className="mt-2 grid gap-2 sm:grid-cols-[8rem_1fr]"
      >
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Channel
          <select name="channel" defaultValue="whatsapp" className={input}>
            {OUTREACH_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CHANNEL_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Sent at <span className="sr-only">(leave empty if not sent yet)</span>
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
          <button
            type="submit"
            disabled={pending}
            className="rounded-md border border-accent px-4 py-1.5 text-sm font-semibold text-accent hover:bg-accent-soft disabled:opacity-50"
          >
            {pending ? "Logging…" : "Log it"}
          </button>
          {error && (
            <span role="alert" className="text-xs text-red-700">
              {error}
            </span>
          )}
        </div>
      </form>

      <ol className="mt-4 divide-y divide-line border-t border-line">
        {items.map((o) => (
          <li key={o.id} className="py-2.5 text-sm">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
              <span className="rounded bg-canvas px-1.5 py-0.5 font-semibold text-ink">{CHANNEL_LABEL[o.channel]}</span>
              <span>{o.sentAt ? `Sent ${fmt(o.sentAt, timeZone)}` : `Not sent · logged ${fmt(o.createdAt, timeZone)}`}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap">{o.draft}</p>
            {o.outcome && <p className="mt-1 text-xs text-muted">Outcome: {o.outcome}</p>}
          </li>
        ))}
        {items.length === 0 && <li className="py-3 text-xs text-muted">Nothing logged yet.</li>}
      </ol>
    </section>
  );
}

function fmt(iso: string, timeZone: string) {
  return new Date(iso).toLocaleString("en-GB", { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
