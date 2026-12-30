import { TEMPLATE_DEFAULTS } from "@/lib/preview/content";
import { BookingButton, ContactList, Credits, Img, T, telHref, type TemplateProps } from "./parts";

/** Local service: direct, practical, call-for-a-quote first, with a call bar on phones. */
export function ServiceTemplate({ content: c, imageSrc }: TemplateProps) {
  const [hero, ...gallery] = c.images;
  const tel = telHref(c.contact.phone);
  return (
    <div className="bg-white pb-3 font-sans text-zinc-900 @3xl:pb-0">
      <section className="bg-zinc-900 text-white">
        <div className="mx-auto grid max-w-5xl gap-8 px-5 py-12 @3xl:grid-cols-[3fr_2fr] @3xl:py-16">
          <div>
            <p className="inline-block rounded bg-lime-400 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-zinc-950"><T text={c.businessName} /></p>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight @3xl:text-5xl"><T text={c.headline} /></h1>
            <p className="mt-3 text-lg text-zinc-300"><T text={c.subheadline} /></p>
            <div className="mt-6 flex flex-wrap gap-3">
              {tel ? (
                <a href={tel} className="rounded bg-lime-400 px-5 py-3 font-bold text-zinc-950"><T text={c.callToAction} /></a>
              ) : (
                <span className="rounded bg-lime-400 px-5 py-3 font-bold text-zinc-950"><T text={c.callToAction} /></span>
              )}
              <BookingButton content={c} className="rounded border-2 border-white px-5 py-3 font-bold" />
            </div>
          </div>
          {hero && <Img img={hero} imageSrc={imageSrc} className="aspect-[4/3] w-full rounded object-cover" />}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-12" aria-labelledby="services">
        <h2 id="services" className="text-2xl font-extrabold">{TEMPLATE_DEFAULTS.service.servicesTitle}</h2>
        <ol className="mt-6 grid gap-4 @2xl:grid-cols-2">
          {c.services.map((s, i) => (
            <li key={i} className="flex gap-4 rounded border border-zinc-200 p-4">
              <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded bg-zinc-900 font-bold text-lime-400">{i + 1}</span>
              <div>
                <h3 className="font-bold"><T text={s.title} /></h3>
                {s.description && <p className="mt-1 text-sm text-zinc-600"><T text={s.description} /></p>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-zinc-100 py-12" aria-labelledby="about">
        <div className="mx-auto max-w-5xl px-5">
          <h2 id="about" className="text-2xl font-extrabold">About</h2>
          <p className="mt-3 max-w-3xl whitespace-pre-line text-lg leading-relaxed"><T text={c.about} /></p>
          {gallery.length > 0 && (
            <div className="mt-6 grid grid-cols-2 gap-3 @3xl:grid-cols-4">
              {gallery.map((g) => (
                <Img key={g.id} img={g} imageSrc={imageSrc} className="aspect-square w-full rounded object-cover" />
              ))}
            </div>
          )}
        </div>
      </section>

      <footer className="mx-auto max-w-5xl px-5 py-12" aria-labelledby="contact">
        <h2 id="contact" className="text-2xl font-extrabold">Contact</h2>
        <div className="mt-4">
          <ContactList content={c} linkClass="font-semibold underline underline-offset-4" />
        </div>
        <Credits images={c.images} />
      </footer>

      {tel && (
        <a href={tel} className="sticky bottom-3 z-40 mx-3 block rounded bg-lime-400 py-3 text-center font-bold text-zinc-950 shadow-lg @3xl:hidden">
          <T text={c.callToAction} />
        </a>
      )}
    </div>
  );
}
