import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { appTimeZone } from "@/lib/config";
import { todayIn } from "@/lib/pipeline";
import { effectiveState } from "@/lib/preview/content";
import { requireViewer } from "@/lib/session";
import { writerMode } from "@/lib/preview/service";
import { GoogleDetails } from "./google-details";
import { LeadWorkspace } from "./lead-workspace";

export const metadata = { title: "Lead · ShopScout" };

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const { id } = await params;
  const { store } = await requireViewer();
  const lead = await store.getLead(id);
  if (!lead) notFound();

  const [outreach, preview] = await Promise.all([store.listOutreach(lead.id), store.getPreviewByLead(lead.id)]);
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
        previewSection={
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-white p-4">
          <div>
            <h2 className="text-sm font-semibold">Preview site</h2>
            <p className="text-xs text-muted">
              {preview
                ? { draft: "Draft, not published yet.", live: `Live · ${preview.viewCount} view${preview.viewCount === 1 ? "" : "s"}`, expired: "Expired. Extend it from the editor." }[effectiveState(preview)]
                : "No preview yet."}
            </p>
          </div>
          <Link href={`/leads/${lead.id}/preview`} prefetch={false} className="rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover">
            {preview ? "Open editor" : "Create preview"}
          </Link>
        </section>
        }
        outreach={outreach}
        writer={writerMode()}
        countryCode={(process.env.DEFAULT_PHONE_COUNTRY_CODE ?? "").trim() || "880"}
        timeZone={tz}
      />
    </div>
  );
}
