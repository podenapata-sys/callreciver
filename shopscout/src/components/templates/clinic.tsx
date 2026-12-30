import { TEMPLATE_DEFAULTS } from "@/lib/preview/content";
import { BookingButton, ContactList, Credits, Img, T, telHref, type TemplateProps } from "./parts";

/** Clinic: calm, clear, appointment-first. */
export function ClinicTemplate({ content: c, imageSrc }: TemplateProps) {
  const [hero, ...gallery] = c.images;
  const tel = telHref(c.contact.phone);
  return (
    <div className="bg-sky-50 font-sans text-slate-800">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-5 py-4">
        <span className="text-lg font-bold text-sky-900"><T text={c.businessName} /></span>
        {tel && (
          <a href={tel} className="rounded-full bg-sky-700 px-4 py-2 text-sm font-semibold text-white">
            Call
          </a>
        )}
      </header>

      <section className="mx-auto grid max-w-5xl items-center gap-8 px-5 pb-12 pt-4 @3xl:grid-cols-2">
        <div>
          <h1 className="text-3xl font-bold leading-tight text-sky-950 @3xl:text-4xl"><T text={c.headline} /></h1>
          <p className="mt-3 text-lg text-slate-600"><T text={c.subheadline} /></p>
          <div className="mt-6 flex flex-wrap gap-3">
            {tel ? (
              <a href={tel} className="rounded-lg bg-sky-700 px-5 py-3 font-semibold text-white"><T text={c.callToAction} /></a>
            ) : (
              <span className="rounded-lg bg-sky-700 px-5 py-3 font-semibold text-white"><T text={c.callToAction} /></span>
            )}
            <BookingButton content={c} className="rounded-lg border-2 border-sky-700 px-5 py-3 font-semibold text-sky-800" />
          </div>
        </div>
        {hero ? (
          <Img img={hero} imageSrc={imageSrc} className="aspect-[4/3] w-full rounded-2xl object-cover shadow-sm" />
        ) : (
          <div aria-hidden className="aspect-[4/3] w-full rounded-2xl bg-gradient-to-br from-sky-200 to-teal-100" />
        )}
      </section>

      <section className="bg-white py-12" aria-labelledby="treatments">
        <div className="mx-auto max-w-5xl px-5">
          <h2 id="treatments" className="text-2xl font-bold text-sky-950">{TEMPLATE_DEFAULTS.clinic.servicesTitle}</h2>
          <ul className="mt-6 grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
            {c.services.map((s, i) => (
              <li key={i} className="rounded-xl border border-sky-100 bg-sky-50/60 p-5">
                <h3 className="font-semibold text-sky-900"><T text={s.title} /></h3>
                {s.description && <p className="mt-1 text-sm text-slate-600"><T text={s.description} /></p>}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-12" aria-labelledby="about">
        <h2 id="about" className="text-2xl font-bold text-sky-950">About us</h2>
        <p className="mt-3 max-w-3xl whitespace-pre-line text-lg leading-relaxed"><T text={c.about} /></p>
        {gallery.length > 0 && (
          <div className="mt-8 grid grid-cols-2 gap-3 @3xl:grid-cols-3">
            {gallery.map((g) => (
              <Img key={g.id} img={g} imageSrc={imageSrc} className="aspect-square w-full rounded-xl object-cover" />
            ))}
          </div>
        )}
      </section>

      <footer className="bg-sky-950 py-12 text-sky-50" aria-labelledby="visit">
        <div className="mx-auto grid max-w-5xl gap-6 px-5 @3xl:grid-cols-2">
          <div>
            <h2 id="visit" className="text-2xl font-bold">Visit or call</h2>
            <BookingButton content={c} className="mt-4 inline-block rounded-lg bg-white px-5 py-3 font-semibold text-sky-900" />
          </div>
          <ContactList content={c} linkClass="underline underline-offset-4" />
        </div>
        <div className="mx-auto max-w-5xl px-5"><Credits images={c.images} /></div>
      </footer>
    </div>
  );
}
