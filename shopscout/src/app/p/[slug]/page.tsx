import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PreviewSite } from "@/components/templates";
import { isAllowedBotpressUrl, type PreviewImage } from "@/lib/preview/content";
import { getPublicReader } from "@/lib/public-reader";

// Never indexed: meta tag here, plus an X-Robots-Tag header in next.config.ts.
export const metadata: Metadata = {
  title: "Concept preview",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

const SLUG_RE = /^[A-Za-z0-9_-]{16,64}$/;

export default async function PublicPreviewPage({ params }: PageProps<"/p/[slug]">) {
  await connection();
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) notFound();

  const reader = getPublicReader();
  const preview = await reader.getPublicPreview(slug);
  if (!preview) notFound();
  if (preview.state === "expired") return <Expired />;

  await reader.recordView(slug).catch(() => undefined);
  const imageSrc = (img: PreviewImage) => (img.kind === "stock" ? img.url : `/p/${slug}/img/${img.id}`);
  const chatbot = preview.content.chatbot.enabled ? preview.content.chatbot.scriptUrls.filter(isAllowedBotpressUrl) : [];

  return (
    <>
      <PreviewSite template={preview.template} content={preview.content} imageSrc={imageSrc} />
      {/* Chatbot slot (Botpress): off by default; scripts load in order, only from Botpress hosts. */}
      {chatbot.map((src) => (
        <script key={src} src={src} defer />
      ))}
    </>
  );
}

function Expired() {
  const email = (process.env.AGENCY_CONTACT_EMAIL ?? "").trim();
  const phone = (process.env.AGENCY_CONTACT_PHONE ?? "").trim();
  return (
    <main className="grid min-h-screen place-items-center bg-neutral-50 p-6 font-sans">
      <div className="max-w-md rounded-xl border border-neutral-200 bg-white p-8 text-center">
        <h1 className="text-xl font-semibold text-neutral-900">This preview has expired</h1>
        <p className="mt-2 text-neutral-600">
          It was a concept design by FutureStack Solutions and is no longer online. Contact us to see it again.
        </p>
        {(email || phone) && (
          <p className="mt-4 flex flex-col gap-1 text-sm">
            {email && (
              <a className="font-medium text-teal-700 underline" href={`mailto:${email}`}>
                {email}
              </a>
            )}
            {phone && (
              <a className="font-medium text-teal-700 underline" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
                {phone}
              </a>
            )}
          </p>
        )}
      </div>
    </main>
  );
}
