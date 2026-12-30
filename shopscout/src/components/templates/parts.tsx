import type { PreviewContent, PreviewImage } from "@/lib/preview/content";

export type TemplateProps = {
  content: PreviewContent;
  /** Where an image is served from (editor and public pages use different routes). */
  imageSrc: (img: PreviewImage) => string;
};

/** Renders text; any [[placeholder]] is highlighted so it can't be missed in the editor. */
export function T({ text }: { text: string }) {
  const parts = text.split(/(\[\[[^\]]*\]\])/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\[\[[^\]]*\]\]$/.test(p) ? (
          <mark key={i} className="rounded bg-yellow-200 px-1 text-yellow-950 ring-1 ring-yellow-500">
            {p.slice(2, -2)}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export function telHref(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits.length >= 6 && !phone.includes("[[") ? `tel:${digits}` : null;
}

export function ConceptBar() {
  return (
    <div role="note" className="sticky top-0 z-50 bg-neutral-900 px-3 py-2 text-center text-xs font-medium text-white">
      Concept design by FutureStack Solutions. Not the official website of this business.
    </div>
  );
}

export function Img({ img, imageSrc, className }: { img: PreviewImage; imageSrc: TemplateProps["imageSrc"]; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- uploads come from our own route; stock from licensed hosts
    <img src={imageSrc(img)} alt={img.alt} loading="lazy" decoding="async" className={className} />
  );
}

export function Credits({ images }: { images: PreviewImage[] }) {
  const credits = images.filter((i) => i.kind === "stock" && i.credit.trim());
  if (!credits.length) return null;
  return <p className="mt-2 text-[11px] opacity-70">Images: {credits.map((c) => c.credit).join(" · ")}</p>;
}

/** Booking slot: off by default; shown only when turned on with an https link. */
export function BookingButton({ content, className }: { content: PreviewContent; className: string }) {
  if (!content.booking.enabled || !/^https:\/\//i.test(content.booking.url)) return null;
  return (
    <a href={content.booking.url} target="_blank" rel="noopener noreferrer" className={className}>
      {content.booking.label || "Book now"}
    </a>
  );
}

export function ContactList({ content, linkClass }: { content: PreviewContent; linkClass: string }) {
  const tel = telHref(content.contact.phone);
  return (
    <dl className="grid gap-3 text-base">
      {content.contact.phone && (
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide opacity-70">Phone</dt>
          <dd>{tel ? <a className={linkClass} href={tel}><T text={content.contact.phone} /></a> : <T text={content.contact.phone} />}</dd>
        </div>
      )}
      {content.contact.email && (
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide opacity-70">Email</dt>
          <dd>
            {content.contact.email.includes("[[") ? <T text={content.contact.email} /> : <a className={linkClass} href={`mailto:${content.contact.email}`}>{content.contact.email}</a>}
          </dd>
        </div>
      )}
      {content.contact.address && (
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide opacity-70">Address</dt>
          <dd><T text={content.contact.address} /></dd>
        </div>
      )}
    </dl>
  );
}
