import type { WebsiteState } from "@/lib/website-state";

/** Colour plus a short text label, so colour is never the only signal. */
export const STATE_STYLE: Record<WebsiteState, { short: string; pin: string; badge: string }> = {
  none: { short: "No site", pin: "#0f766e", badge: "bg-teal-50 text-teal-800 ring-teal-200" },
  social_only: { short: "Social", pin: "#b45309", badge: "bg-amber-50 text-amber-900 ring-amber-200" },
  weak: { short: "Weak", pin: "#7c3aed", badge: "bg-violet-50 text-violet-800 ring-violet-200" },
  has_site: { short: "Site", pin: "#64748b", badge: "bg-slate-100 text-slate-700 ring-slate-200" },
};
