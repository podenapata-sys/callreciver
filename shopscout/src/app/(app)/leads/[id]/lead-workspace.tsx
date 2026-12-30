"use client";

import { useState, type ReactNode } from "react";
import { StatusSelect } from "@/components/status-select";
import { isOverdue, leadTitle, type Lead } from "@/lib/pipeline";
import { LeadEditor } from "./lead-editor";

/** Holds the lead in one place so the title updates as soon as a verified name is saved. */
export function LeadWorkspace({ initial, today, googleDetails }: { initial: Lead; today: string; googleDetails: ReactNode }) {
  const [lead, setLead] = useState(initial);
  const overdue = isOverdue(lead, today);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-line bg-white p-4">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold">{leadTitle(lead)}</h1>
          <p className="text-xs text-muted">
            Found searching “{lead.niche}” in {lead.city}
            {overdue && <span className="ml-2 font-semibold text-red-700">Follow-up overdue</span>}
          </p>
        </div>
        <StatusSelect lead={lead} label="Status" onChanged={setLead} />
      </div>
      {googleDetails}
      <LeadEditor lead={lead} onSaved={setLead} />
    </>
  );
}
