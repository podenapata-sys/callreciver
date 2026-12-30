"use client";

import { useId, useState, useTransition } from "react";
import { LEAD_STATUSES, STATUS_LABEL, type Lead, type LeadStatus } from "@/lib/pipeline";
import { setStatusAction } from "@/app/(app)/leads/actions";

/** Status picker. A plain select works with keyboard, screen readers and on phones. */
export function StatusSelect({
  lead,
  onChanged,
  label = "Status",
  compact = false,
}: {
  lead: Pick<Lead, "id" | "status">;
  onChanged?: (lead: Lead) => void;
  label?: string;
  compact?: boolean;
}) {
  const [status, setStatus] = useState<LeadStatus>(lead.status);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const id = useId();

  return (
    <div className={`flex flex-col gap-1 text-xs font-medium text-muted ${compact ? "" : "min-w-36"}`}>
      <label htmlFor={id} className={compact ? "sr-only" : ""}>
        {label}
      </label>
      <select
        id={id}
        value={status}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as LeadStatus;
          const prev = status;
          setStatus(next);
          setError(null);
          start(async () => {
            const res = await setStatusAction(lead.id, next);
            if (!res.ok) {
              setStatus(prev);
              setError(res.error);
              return;
            }
            onChanged?.(res.data);
          });
        }}
        className={`rounded-md border border-line bg-white text-ink disabled:opacity-60 ${compact ? "px-2 py-1 text-xs" : "px-3 py-2 text-sm"}`}
      >
        {LEAD_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABEL[s]}
          </option>
        ))}
      </select>
      {error && <span role="alert" className="text-red-700">{error}</span>}
    </div>
  );
}
