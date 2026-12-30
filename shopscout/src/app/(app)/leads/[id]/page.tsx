import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { appTimeZone } from "@/lib/config";
import { todayIn } from "@/lib/pipeline";
import { requireViewer } from "@/lib/session";
import { GoogleDetails } from "./google-details";
import { LeadWorkspace } from "./lead-workspace";
import { OutreachLog } from "./outreach-log";

export const metadata = { title: "Lead · ShopScout" };

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const { id } = await params;
  const { store } = await requireViewer();
  const lead = await store.getLead(id);
  if (!lead) notFound();

  const outreach = await store.listOutreach(lead.id);
  const tz = appTimeZone();
  const today = todayIn(tz);

  return (
    <div className="flex flex-col gap-3">
      <Link href="/pipeline" className="text-xs text-muted hover:text-ink">
        ← Pipeline
      </Link>

      <LeadWorkspace
        initial={lead}
        today={today}
        googleDetails={
          <section className="rounded-lg border border-line bg-white p-4" aria-labelledby="google-h">
            <h2 id="google-h" className="mb-2 text-sm font-semibold">
              Google details <span className="font-normal text-muted">· live, not saved</span>
            </h2>
            <Suspense fallback={<p className="text-sm text-muted">Loading from Google…</p>}>
              <GoogleDetails placeId={lead.placeId} store={store} />
            </Suspense>
          </section>
        }
      />

      <section className="rounded-lg border border-dashed border-line bg-white p-4">
        <h2 className="text-sm font-semibold">Preview site</h2>
        <p className="text-xs text-muted">Coming in Milestone 3.</p>
      </section>

      <OutreachLog leadId={lead.id} initial={outreach} timeZone={tz} />
    </div>
  );
}
