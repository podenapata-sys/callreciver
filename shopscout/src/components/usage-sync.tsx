"use client";

import { useEffect } from "react";
import { useUsage } from "./usage";

/** Updates the header counter after a server-side Places request (layouts don't re-render on navigation). */
export function UsageSync({ used }: { used: number }) {
  const { setUsed } = useUsage();
  useEffect(() => setUsed(used), [used, setUsed]);
  return null;
}
