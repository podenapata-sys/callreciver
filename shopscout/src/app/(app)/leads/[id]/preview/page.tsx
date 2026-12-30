import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { appTimeZone } from "@/lib/config";
import { leadTitle } from "@/lib/pipeline";
import { suggestTemplate } from "@/lib/preview/content";
import { writerMode } from "@/lib/preview/service";
import { requireViewer } from "@/lib/session";
import { PreviewEditor } from "./preview-editor";

export const metadata = { title: "Preview editor · ShopScout" };

export default async function PreviewEditorPage({ params }: PageProps<"/leads/[id]/preview">) {
  const { id } = await params;
  const { store } = await requireViewer();
  const lead = await store.getLead(id);
  if (!lead) notFound();
  const preview = await store.getPreviewByLead(lead.id);

  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");

  const missing = [
    !lead.verifiedName && "business name",
    !lead.verifiedPhone && !lead.verifiedEmail && "phone or email",
    !lead.verifiedAddress && "address",
    !lead.verifiedServices && "services",
  ].filter(Boolean) as string[];

  return (
    <div className="flex flex-col gap-3">
      <Link href={`/leads/${lead.id}`} prefetch={false} className="text-xs text-muted hover:text-ink">
        ← {leadTitle(lead)}
      </Link>
      <PreviewEditor
        leadId={lead.id}
        initial={preview}
        suggested={suggestTemplate(lead.niche)}
        writer={writerMode()}
        missingFacts={missing}
        origin={`${proto}://${host}`}
        timeZone={appTimeZone()}
      />
    </div>
  );
}
