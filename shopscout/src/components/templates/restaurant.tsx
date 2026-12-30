import { TEMPLATE_DEFAULTS } from "@/lib/preview/content";
import { BookingButton, ContactList, Credits, Img, T, telHref, type TemplateProps } from "./parts";

/** Restaurant: warm, image-led, "come and eat" first. */
export function RestaurantTemplate({ content: c, imageSrc }: TemplateProps) {
  const [hero, ...gallery] = c.images;
  const tel = telHref(c.contact.phone);
  return (
    <div className="bg-amber-50 font-serif text-stone-900">
      <section className="relative isolate overflow-hidden bg-stone-900 text-amber-50">
        {hero && <Img img={hero} imageSrc={imageSrc} className="absolute inset-0 -z-10 h-full w-full object-cover opacity-45" />}
        <div className="mx-auto max-w-4xl px-5 pb-16 pt-10 @3xl:pb-24 @3xl:pt-16">
          <p className="font-sans text-sm font-semibold uppercase tracking-[0.2em] text-amber-300"><T text={c.businessName} /></p>
          <h1 className="mt-4 text-4xl font-bold leading-tight @3xl:text-6xl"><T text={c.headline} /></h1>
          <p className="mt-4 max-w-2xl font-sans text-lg text-amber-100"><T text={c.subheadline} /></p>
          <div className="mt-8 flex flex-wrap gap-3 font-sans">
            {tel ? (
              <a href={tel} className="rounded-md bg-amber-400 px-5 py-3 font-semibold text-stone-950"><T text={c.callToAction} /></a>
            ) : (
              <span className="rounded-md bg-amber-400 px-5 py-3 font-semibold text-stone-950"><T text={c.callToAction} /></span>
            )}
            <BookingButton content={c} className="rounded-md border-2 border-amber-300 px-5 py-3 font-semibold text-amber-100" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 py-14" aria-labelledby="menu">
        <h2 id="menu" className="text-3xl font-bold">{TEMPLATE_DEFAULTS.restaurant.servicesTitle}</h2>
        <ul className="mt-6 divide-y divide-amber-200 border-y border-amber-200">
          {c.services.map((s, i) => (
            <li key={i} className="py-4">
              <h3 className="text-xl font-semibold"><T text={s.title} /></h3>
              {s.description && <p className="mt-1 font-sans text-stone-700"><T text={s.description} /></p>}
            </li>
          ))}
        </ul>
      </section>

      {gallery.length > 0 && (
        <section aria-label="Photos" className="mx-auto grid max-w-5xl grid-cols-2 gap-2 px-5 @3xl:grid-cols-3">
          {gallery.map((g) => (
            <Img key={g.id} img={g} imageSrc={imageSrc} className="aspect-[4/5] w-full rounded object-cover" />
          ))}
        </section>
      )}

      <section className="mx-auto max-w-4xl px-5 py-14" aria-labelledby="story">
        <h2 id="story" className="text-3xl font-bold">Our place</h2>
        <p className="mt-4 whitespace-pre-line font-sans text-lg leading-relaxed text-stone-800"><T text={c.about} /></p>
      </section>

      <footer className="bg-stone-900 py-12 font-sans text-amber-50" aria-labelledby="find">
        <div className="mx-auto max-w-4xl px-5">
          <h2 id="find" className="font-serif text-3xl font-bold">Find us</h2>
          <div className="mt-6">
            <ContactList content={c} linkClass="text-amber-300 underline underline-offset-4" />
          </div>
          <Credits images={c.images} />
        </div>
      </footer>
    </div>
  );
}
