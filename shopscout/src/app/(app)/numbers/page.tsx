import { computeNumbers, formatMoney } from "@/lib/pipeline";
import { requireViewer } from "@/lib/session";

export const metadata = { title: "Numbers · ShopScout" };

/** Contacted, replied, won, upfront revenue, monthly revenue. Nothing else. All time. */
export default async function NumbersPage() {
  const { store } = await requireViewer();
  const n = computeNumbers(await store.listLeads());

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-lg font-semibold">Numbers</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Tile label="Contacted" value={String(n.contacted)} />
        <Tile label="Replied" value={String(n.replied)} />
        <Tile label="Won" value={String(n.won)} />
        <Tile label="Upfront revenue" value={money(n.upfront)} />
        <Tile label="Monthly revenue" value={money(n.monthly)} />
      </div>
      <p className="text-xs text-muted">
        All time. A lead counts as contacted or replied once it reaches that stage, even if it is later lost.
        Revenue adds up won deals only.
      </p>
    </div>
  );
}

function money(byCurrency: Record<string, number>): string {
  const parts = Object.entries(byCurrency).map(([cur, amt]) => formatMoney(amt, cur));
  return parts.length ? parts.join(" · ") : "0";
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-white p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums" data-testid={`num-${label.toLowerCase().replace(/\s/g, "-")}`}>
        {value}
      </div>
    </div>
  );
}
