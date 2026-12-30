"use client";

import { useState, useTransition, type ReactNode } from "react";
import type { Lead } from "@/lib/pipeline";
import { WEBSITE_STATE_LABEL, WEBSITE_STATES } from "@/lib/website-state";
import { updateLeadAction, type LeadPatchInputType } from "../actions";

const input = "w-full min-w-0 rounded-md border border-line bg-white px-3 py-2 text-sm text-ink";

/** One card per group of fields, each with its own Save, so a half-typed note never blocks a deal update. */
export function LeadEditor({ lead: initial, onSaved }: { lead: Lead; onSaved?: (l: Lead) => void }) {
  const [lead, setLead] = useState(initial);
  const saved = (l: Lead) => {
    setLead(l);
    onSaved?.(l);
  };

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Section
        title="Verified by me"
        hint="Only facts you checked with the business or its own pages. Never copied from Google."
        leadId={lead.id}
        onSaved={saved}
        read={(f) => ({
          verifiedName: f.get("verifiedName") as string,
          verifiedPhone: f.get("verifiedPhone") as string,
          verifiedEmail: f.get("verifiedEmail") as string,
          verifiedAddress: f.get("verifiedAddress") as string,
          verifiedServices: f.get("verifiedServices") as string,
        })}
      >
        <Field label="Business name">
          <input name="verifiedName" defaultValue={lead.verifiedName ?? ""} maxLength={200} className={input} />
        </Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Phone">
            <input name="verifiedPhone" type="tel" defaultValue={lead.verifiedPhone ?? ""} maxLength={60} className={input} />
          </Field>
          <Field label="Email">
            <input name="verifiedEmail" type="email" defaultValue={lead.verifiedEmail ?? ""} maxLength={200} className={input} />
          </Field>
        </div>
        <Field label="Address">
          <input name="verifiedAddress" defaultValue={lead.verifiedAddress ?? ""} maxLength={400} className={input} />
        </Field>
        <Field label="Services">
          <textarea name="verifiedServices" rows={2} defaultValue={lead.verifiedServices ?? ""} maxLength={1000} className={input} />
        </Field>
      </Section>

      <div className="flex flex-col gap-3">
        <Section
          title="Follow-up and notes"
          leadId={lead.id}
          onSaved={saved}
          read={(f) => ({ nextFollowUp: f.get("nextFollowUp") as string, notes: f.get("notes") as string })}
        >
          <Field label="Next follow-up">
            <input name="nextFollowUp" type="date" defaultValue={lead.nextFollowUp ?? ""} className={input} />
          </Field>
          <Field label="Notes">
            <textarea name="notes" rows={4} defaultValue={lead.notes ?? ""} maxLength={5000} className={input} />
          </Field>
        </Section>

        <Section
          title="Deal value"
          leadId={lead.id}
          onSaved={saved}
          read={(f) => ({
            dealUpfront: f.get("dealUpfront") as string,
            dealMonthly: f.get("dealMonthly") as string,
            currency: f.get("currency") as string,
          })}
        >
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5rem] gap-2">
            <Field label="Upfront">
              <input name="dealUpfront" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={lead.dealUpfront ?? ""} className={input} />
            </Field>
            <Field label="Monthly">
              <input name="dealMonthly" type="number" min={0} step="0.01" inputMode="decimal" defaultValue={lead.dealMonthly ?? ""} className={input} />
            </Field>
            <Field label="Currency">
              <input name="currency" defaultValue={lead.currency ?? ""} placeholder="BDT" maxLength={3} className={`${input} uppercase`} />
            </Field>
          </div>
        </Section>

        <Section
          title="Website state"
          hint="Set Weak by hand when a site exists but is poor."
          leadId={lead.id}
          onSaved={saved}
          read={(f) => ({ websiteState: f.get("websiteState") as LeadPatchInputType["websiteState"] })}
        >
          <Field label="Website">
            <select name="websiteState" defaultValue={lead.websiteState} className={input}>
              {WEBSITE_STATES.map((s) => (
                <option key={s} value={s}>
                  {WEBSITE_STATE_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>
        </Section>
      </div>
    </div>
  );
}

function Section({
  title,
  hint,
  leadId,
  read,
  onSaved,
  children,
}: {
  title: string;
  hint?: string;
  leadId: string;
  read: (f: FormData) => LeadPatchInputType;
  onSaved: (l: Lead) => void;
  children: ReactNode;
}) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = read(new FormData(e.currentTarget));
        setMsg(null);
        start(async () => {
          const res = await updateLeadAction(leadId, data);
          if (!res.ok) return setMsg({ ok: false, text: res.error });
          onSaved(res.data);
          setMsg({ ok: true, text: "Saved" });
        });
      }}
      className="flex flex-col gap-2 rounded-lg border border-line bg-white p-4"
    >
      <h2 className="text-sm font-semibold">{title}</h2>
      {hint && <p className="-mt-1 text-xs text-muted">{hint}</p>}
      {children}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-accent px-4 py-1.5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        {msg && (
          <span role={msg.ok ? "status" : "alert"} className={`text-xs ${msg.ok ? "text-accent" : "text-red-700"}`}>
            {msg.text}
          </span>
        )}
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-1 text-xs font-medium text-muted">{label}{children}</label>;
}
