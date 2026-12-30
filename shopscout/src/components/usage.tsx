"use client";

import { createContext, use, useState, type ReactNode } from "react";

type Usage = { used: number; limit: number; sample: boolean };
type UsageCtx = Usage & { setUsed: (n: number) => void };

const Ctx = createContext<UsageCtx | null>(null);

export function UsageProvider({ initial, children }: { initial: Usage; children: ReactNode }) {
  const [used, setUsed] = useState(initial.used);
  return <Ctx value={{ ...initial, used, setUsed }}>{children}</Ctx>;
}

export function useUsage(): UsageCtx {
  const ctx = use(Ctx);
  if (!ctx) throw new Error("useUsage must be inside UsageProvider");
  return ctx;
}

export function UsageBadge() {
  const { used, limit, sample } = useUsage();
  const blocked = used >= limit;
  const near = !blocked && used >= limit * 0.9;
  return (
    <div
      className={`rounded-md border px-2.5 py-1 text-xs font-medium tabular-nums ${
        blocked
          ? "border-red-200 bg-red-50 text-red-800"
          : near
            ? "border-amber-200 bg-amber-50 text-amber-900"
            : "border-line bg-white text-muted"
      }`}
      title={sample ? "Sample searches have their own counter and cost nothing" : "Places API requests this month (UTC)"}
      aria-live="polite"
    >
      {sample ? "Sample requests" : "Places requests"} this month: {used} / {limit}
      {blocked && " · blocked"}
    </div>
  );
}
