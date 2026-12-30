"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusSelect } from "@/components/status-select";
import { STATE_STYLE } from "@/components/state-style";
import { formatDate, formatMoney, isOverdue, LEAD_STATUSES, leadTitle, sortForColumn, STATUS_LABEL, type Lead } from "@/lib/pipeline";
import { WEBSITE_STATE_LABEL } from "@/lib/website-state";

export function Board({ initial, today }: { initial: Lead[]; today: string }) {
  const [leads, setLeads] = useState(initial);

  const columns = useMemo(
    () => LEAD_STATUSES.map((status) => ({ status, items: sortForColumn(leads.filter((l) => l.status === status), today) })),
    [leads, today],
  );

  const replace = (updated: Lead) => setLeads((ls) => ls.map((l) => (l.id === updated.id ? updated : l)));

  if (leads.length === 0) {
    return (
      <div className="rounded-lg border border-line bg-white p-6 text-sm text-muted">
        No leads yet. Save some from{" "}
        <Link href="/scout" className="font-medium text-accent underline">
          Scout
        </Link>
        .
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
      {columns.map((col) => (
        <section key={col.status} aria-labelledby={`col-${col.status}`} className="flex min-w-0 flex-col rounded-lg border border-line bg-white">
          <h2 id={`col-${col.status}`} className="flex items-center justify-between border-b border-line px-3 py-2 text-sm font-semibold">
            {STATUS_LABEL[col.status]}
            <span className="rounded bg-canvas px-1.5 text-xs font-medium text-muted tabular-nums">{col.items.length}</span>
          </h2>
          <ul className="flex flex-col gap-2 p-2">
            {col.items.map((l) => (
              <Card key={l.id} lead={l} today={today} onChanged={replace} />
            ))}
            {col.items.length === 0 && <li className="px-1 py-3 text-center text-xs text-muted">Empty</li>}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Card({ lead, today, onChanged }: { lead: Lead; today: string; onChanged: (l: Lead) => void }) {
  const overdue = isOverdue(lead, today);
  const hasDeal = lead.dealUpfront || lead.dealMonthly;
  return (
    <li className={`rounded-md border p-2.5 ${overdue ? "border-red-300 bg-red-50/60" : "border-line bg-white"}`}>
      {/* prefetch off: opening a lead fetches live Google details, which costs a request */}
      <Link href={`/leads/${lead.id}`} prefetch={false} className="block text-sm font-semibold leading-snug hover:text-accent">
        {leadTitle(lead)}
      </Link>
      <div className="mt-0.5 text-xs text-muted">
        {lead.niche} · {lead.city} ·{" "}
        <span className="sr-only">website: </span>
        <span style={{ color: STATE_STYLE[lead.websiteState].pin }}>{WEBSITE_STATE_LABEL[lead.websiteState]}</span>
      </div>
      {lead.doNotContact && (
        <span className="mt-1 inline-block rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">Do not contact</span>
      )}
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
        <dt className="text-muted">Follow-up</dt>
        <dd className={overdue ? "font-semibold text-red-700" : ""}>
          {lead.nextFollowUp ? (
            <>
              {formatDate(lead.nextFollowUp)}
              {overdue && " · Overdue"}
            </>
          ) : (
            <span className="text-muted">None</span>
          )}
        </dd>
        <dt className="text-muted">Deal</dt>
        <dd>
          {hasDeal ? (
            <>
              {lead.dealUpfront ? formatMoney(lead.dealUpfront, lead.currency) : "—"}
              {lead.dealMonthly ? ` + ${formatMoney(lead.dealMonthly, lead.currency)}/mo` : ""}
            </>
          ) : (
            <span className="text-muted">Not set</span>
          )}
        </dd>
      </dl>
      <div className="mt-2">
        <StatusSelect lead={lead} onChanged={onChanged} label={`Move ${leadTitle(lead)}`} compact />
      </div>
    </li>
  );
}
