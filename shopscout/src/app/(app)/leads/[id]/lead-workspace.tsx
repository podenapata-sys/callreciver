"use client";

import { useState, useTransition, type ReactNode } from "react";
import { StatusSelect } from "@/components/status-select";
import { isOverdue, leadTitle, type Lead, type Outreach } from "@/lib/pipeline";
import { LeadEditor } from "./lead-editor";
import { setDoNotContactAction } from "./outreach-actions";
import { OutreachPanel } from "./outreach-panel";

/** Holds the lead in one place so title, status and follow-up update as soon as anything changes. */
export function LeadWorkspace({
  initial,
  today,
  googleDetails,
  previewSection,
  outreach,
  writer,
  countryCode,
  timeZone,
}: {
  initial: Lead;
  today: string;
  googleDetails: ReactNode;
  previewSection: ReactNode;
  outreach: Outreach[];
  writer: "claude" | "sample";
  countryCode: string;
  timeZone: string;
}) {
  const [lead, setLead] = useState(initial);
  // Bumped only when outreach changes the lead (status, follow-up), so the editor re-reads it.
  // Not tied to the follow-up value itself: saving the date by hand must not reset the editor.
  const [editorVersion, setEditorVersion] = useState(0);
  const onOutreachChange = (l: Lead) => {
    setLead(l);
    setEditorVersion((v) => v + 1);
  };
  const [dncError, setDncError] = useState<string | null>(null);
  const [, start] = useTransition();
  const overdue = isOverdue(lead, today);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-line bg-white p-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold">{leadTitle(lead)}</h1>
          <p className="text-xs text-muted">
            Found searching “{lead.niche}” in {lead.city}
            {overdue && <span className="ml-2 font-semibold text-red-700">Follow-up overdue</span>}
            {lead.doNotContact && <span className="ml-2 font-semibold text-red-700">Do not contact</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex items-center gap-2 pb-2 text-sm font-medium">
            <input
              type="checkbox"
              className="h-4 w-4 accent-red-700"
              checked={lead.doNotContact}
              onChange={(e) => {
                const value = e.target.checked;
                const before = lead;
                setLead({ ...lead, doNotContact: value }); // tick at once; undo if saving fails
                start(async () => {
                  setDncError(null);
                  const res = await setDoNotContactAction(lead.id, value);
                  if (!res.ok) {
                    setLead(before);
                    return setDncError(res.error);
                  }
                  setLead(res.lead);
                });
              }}
            />
            Do not contact
          </label>
          {/* key: re-read status from the lead when outreach moves it to Contacted */}
          <StatusSelect key={lead.status} lead={lead} label="Status" onChanged={setLead} />
        </div>
        {dncError && <p role="alert" className="w-full text-xs text-red-700">{dncError}</p>}
      </div>
      {googleDetails}
      <LeadEditor key={editorVersion} lead={lead} onSaved={setLead} />
      {previewSection}
      <OutreachPanel lead={lead} onLeadChange={onOutreachChange} initial={outreach} writer={writer} countryCode={countryCode} timeZone={timeZone} />
    </>
  );
}
