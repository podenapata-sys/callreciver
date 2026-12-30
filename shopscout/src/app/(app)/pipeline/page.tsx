import { appTimeZone } from "@/lib/config";
import { todayIn } from "@/lib/pipeline";
import { requireViewer } from "@/lib/session";
import { Board } from "./board";

export const metadata = { title: "Pipeline · ShopScout" };

export default async function PipelinePage() {
  const { store } = await requireViewer();
  const leads = await store.listLeads();
  const today = todayIn(appTimeZone());

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-lg font-semibold">Pipeline</h1>
        <p className="text-xs text-muted">Overdue follow-ups are listed first in each column.</p>
      </div>
      <Board initial={leads} today={today} />
    </div>
  );
}
