"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { PreviewSite } from "@/components/templates";
import {
  effectiveState,
  publishIssues,
  TEMPLATE_LABEL,
  TEMPLATES,
  type Issue,
  type Preview,
  type PreviewContent,
  type PreviewImage,
  type Template,
} from "@/lib/preview/content";
import {
  createPreviewAction,
  deleteImageAction,
  extendPreviewAction,
  publishPreviewAction,
  regenerateCopyAction,
  savePreviewAction,
  unpublishPreviewAction,
  uploadImageAction,
} from "./actions";
import { resizeToWebp } from "./resize";

type Props = {
  leadId: string;
  initial: Preview | null;
  suggested: Template;
  writer: "claude" | "sample";
  missingFacts: string[];
  origin: string;
  timeZone: string;
};

const input = "w-full min-w-0 rounded-md border border-line bg-white px-3 py-2 text-sm text-ink";
const btn = "rounded-md px-4 py-2 text-sm font-semibold disabled:opacity-50";

export function PreviewEditor(props: Props) {
  const [preview, setPreview] = useState(props.initial);
  return preview ? <Editor {...props} preview={preview} setPreview={setPreview} /> : <Create {...props} onCreated={setPreview} />;
}

function WriterNote({ writer }: { writer: Props["writer"] }) {
  return (
    <p className="text-xs text-muted">
      {writer === "claude"
        ? "Claude writes the copy from your “Verified by me” fields only. Anything missing becomes a highlighted placeholder."
        : "No Claude API key is set, so the free sample writer fills the copy from your verified fields, with placeholders for the rest."}
    </p>
  );
}

function Create({ leadId, suggested, writer, missingFacts, onCreated }: Props & { onCreated: (p: Preview) => void }) {
  const [template, setTemplate] = useState<Template>(suggested);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="flex max-w-2xl flex-col gap-3 rounded-lg border border-line bg-white p-5">
      <h1 className="text-lg font-semibold">Create a preview site</h1>
      <TemplatePicker value={template} onChange={setTemplate} />
      {missingFacts.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Not verified yet: {missingFacts.join(", ")}. These will be placeholders you fill in before publishing. You can also add them on the lead page first.
        </p>
      )}
      <WriterNote writer={writer} />
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          className={`${btn} bg-accent text-white hover:bg-accent-hover`}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await createPreviewAction(leadId, template);
              if (!res.ok) return setError(res.error);
              onCreated(res.preview);
            })
          }
        >
          {pending ? (writer === "claude" ? "Claude is writing…" : "Creating…") : "Generate preview"}
        </button>
        {error && <span role="alert" className="text-sm text-red-700">{error}</span>}
      </div>
    </div>
  );
}

function TemplatePicker({ value, onChange }: { value: Template; onChange: (t: Template) => void }) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="mb-1 text-xs font-medium text-muted">Template</legend>
      {TEMPLATES.map((t) => (
        <label key={t} className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm ${value === t ? "border-accent bg-accent-soft font-semibold text-accent-hover" : "border-line"}`}>
          <input type="radio" name="template" value={t} checked={value === t} onChange={() => onChange(t)} className="sr-only" />
          {TEMPLATE_LABEL[t]}
        </label>
      ))}
    </fieldset>
  );
}

function Editor({ preview, setPreview, writer, origin, timeZone }: Props & { preview: Preview; setPreview: (p: Preview) => void }) {
  const [template, setTemplate] = useState<Template>(preview.template);
  const [c, setC] = useState<PreviewContent>(preview.content);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [serverIssues, setServerIssues] = useState<Issue[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [phoneView, setPhoneView] = useState(true);
  const [pending, start] = useTransition();

  const issues = useMemo(() => publishIssues(c), [c]);
  const state = effectiveState(preview);
  const link = `${origin}/p/${preview.slug}`;

  const update = (patch: Partial<PreviewContent>) => {
    setC((x) => ({ ...x, ...patch }));
    setDirty(true);
  };
  const after = (p: Preview, text: string) => {
    setPreview(p);
    setC(p.content);
    setTemplate(p.template);
    setDirty(false);
    setServerIssues([]);
    setMsg({ ok: true, text });
  };
  const run = (fn: () => Promise<void>) =>
    start(async () => {
      setMsg(null);
      try {
        await fn();
      } catch (e) {
        setMsg({ ok: false, text: e instanceof Error ? e.message : "Something went wrong" });
      }
    });

  const imageSrc = (img: PreviewImage) => (img.kind === "stock" ? img.url : `/preview-images/${img.id}`);

  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        <StatusPanel
          state={state}
          preview={preview}
          link={link}
          timeZone={timeZone}
          dirty={dirty}
          issues={issues}
          pending={pending}
          onPublish={() =>
            run(async () => {
              const res = await publishPreviewAction(preview.id, template, c);
              if (!res.ok) {
                setServerIssues(res.issues ?? []);
                return setMsg({ ok: false, text: res.error });
              }
              after(res.preview, "Published for 7 days");
            })
          }
          onExtend={() =>
            run(async () => {
              const res = await extendPreviewAction(preview.id);
              if (!res.ok) return setMsg({ ok: false, text: res.error });
              after(res.preview, "Extended for 7 more days");
            })
          }
          onUnpublish={() =>
            run(async () => {
              const res = await unpublishPreviewAction(preview.id);
              if (!res.ok) return setMsg({ ok: false, text: res.error });
              after(res.preview, "Taken offline");
            })
          }
        />

        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-accent-soft text-accent-hover" : "bg-red-50 text-red-800"}`}>
            {msg.text}
          </p>
        )}
        {serverIssues.length > 0 && <IssueList issues={serverIssues} />}
        {notes.length > 0 && (
          <details className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <summary className="cursor-pointer font-semibold">Claude&rsquo;s earlier tries were rejected ({notes.length})</summary>
            <ul className="mt-1 list-disc pl-4">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </details>
        )}

        <Card title="Template and copy">
          <TemplatePicker value={template} onChange={(t) => { setTemplate(t); setDirty(true); }} />
          <Field label="Business name"><input className={input} value={c.businessName} maxLength={120} onChange={(e) => update({ businessName: e.target.value })} /></Field>
          <Field label="Headline"><input className={input} value={c.headline} maxLength={90} onChange={(e) => update({ headline: e.target.value })} /></Field>
          <Field label="Subheadline"><textarea className={input} rows={2} value={c.subheadline} maxLength={200} onChange={(e) => update({ subheadline: e.target.value })} /></Field>
          <Field label="About"><textarea className={input} rows={5} value={c.about} maxLength={900} onChange={(e) => update({ about: e.target.value })} /></Field>
          <Field label="Call to action"><input className={input} value={c.callToAction} maxLength={40} onChange={(e) => update({ callToAction: e.target.value })} /></Field>
          <WriterNote writer={writer} />
          <button
            type="button"
            disabled={pending}
            className={`${btn} border border-line text-ink hover:bg-canvas`}
            onClick={() => {
              if (!confirm("Rewrite the headline, about, services and call to action? Your edits to those fields will be replaced.")) return;
              run(async () => {
                const res = await regenerateCopyAction(preview.id, template);
                if (!res.ok) return setMsg({ ok: false, text: res.error });
                setNotes(res.source === "claude" ? res.notes : res.source === "fallback" ? [...res.notes, "Used the safe template copy instead."] : []);
                after(res.preview, res.source === "fallback" ? "Claude's copy was rejected twice, so safe template copy was used" : "New copy written");
              });
            }}
          >
            Regenerate copy
          </button>
        </Card>

        <Card title="Services">
          {c.services.map((s, i) => (
            <div key={i} className="flex flex-col gap-1 rounded-md border border-line p-2">
              <div className="flex gap-2">
                <input aria-label={`Service ${i + 1} title`} className={input} value={s.title} maxLength={60} onChange={(e) => update({ services: c.services.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                <button type="button" className="text-xs text-muted hover:text-red-700" onClick={() => update({ services: c.services.filter((_, j) => j !== i) })} aria-label={`Remove service ${i + 1}`}>
                  Remove
                </button>
              </div>
              <textarea aria-label={`Service ${i + 1} description`} className={input} rows={2} value={s.description} maxLength={220} onChange={(e) => update({ services: c.services.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} />
            </div>
          ))}
          {c.services.length < 8 && (
            <button type="button" className="self-start text-sm font-medium text-accent" onClick={() => update({ services: [...c.services, { title: "", description: "" }] })}>
              + Add service
            </button>
          )}
        </Card>

        <Card title="Contact" hint="Copied from your verified fields. Shown on the page.">
          <Field label="Phone"><input className={input} value={c.contact.phone} maxLength={60} onChange={(e) => update({ contact: { ...c.contact, phone: e.target.value } })} /></Field>
          <Field label="Email"><input className={input} value={c.contact.email} maxLength={200} onChange={(e) => update({ contact: { ...c.contact, email: e.target.value } })} /></Field>
          <Field label="Address"><input className={input} value={c.contact.address} maxLength={400} onChange={(e) => update({ contact: { ...c.contact, address: e.target.value } })} /></Field>
        </Card>

        <ImagesCard previewId={preview.id} c={c} update={update} imageSrc={imageSrc} setMsg={setMsg} />

        <Card title="Extras (off by default)">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="h-4 w-4 accent-accent" checked={c.booking.enabled} onChange={(e) => update({ booking: { ...c.booking, enabled: e.target.checked } })} />
            Booking button
          </label>
          {c.booking.enabled && (
            <div className="grid gap-2 pl-6">
              <Field label="Booking link (https://)"><input className={input} value={c.booking.url} maxLength={500} placeholder="https://cal.com/…" onChange={(e) => update({ booking: { ...c.booking, url: e.target.value.trim() } })} /></Field>
              <Field label="Button text"><input className={input} value={c.booking.label} maxLength={40} onChange={(e) => update({ booking: { ...c.booking, label: e.target.value } })} /></Field>
            </div>
          )}
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="h-4 w-4 accent-accent" checked={c.chatbot.enabled} onChange={(e) => update({ chatbot: { ...c.chatbot, enabled: e.target.checked } })} />
            Botpress chatbot
          </label>
          {c.chatbot.enabled && (
            <div className="pl-6">
              <Field label="Botpress script links, one per line (from your bot's Share › Embed code)">
                <textarea
                  className={input}
                  rows={3}
                  value={c.chatbot.scriptUrls.join("\n")}
                  onChange={(e) => update({ chatbot: { ...c.chatbot, scriptUrls: e.target.value.split(/\s+/).filter(Boolean).slice(0, 3) } })}
                />
              </Field>
              <p className="mt-1 text-xs text-muted">The chatbot only loads on the public link, not in this editor.</p>
            </div>
          )}
        </Card>

        <div className="sticky bottom-0 flex items-center gap-3 border-t border-line bg-canvas py-2">
          <button
            type="button"
            disabled={pending || !dirty}
            className={`${btn} bg-accent text-white hover:bg-accent-hover`}
            onClick={() =>
              run(async () => {
                const res = await savePreviewAction(preview.id, template, c);
                if (!res.ok) return setMsg({ ok: false, text: res.error });
                after(res.preview, "Saved");
              })
            }
          >
            {pending ? "Working…" : dirty ? "Save draft" : "Saved"}
          </button>
          {dirty && <span className="text-xs text-muted">Unsaved changes</span>}
        </div>
      </div>

      <section aria-label="Live preview" className="flex min-w-0 flex-col gap-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Live preview</h2>
          <div className="flex gap-1 text-xs" role="group" aria-label="Preview width">
            <button type="button" aria-pressed={phoneView} className={`rounded px-2 py-1 ${phoneView ? "bg-ink text-white" : "border border-line"}`} onClick={() => setPhoneView(true)}>Phone</button>
            <button type="button" aria-pressed={!phoneView} className={`rounded px-2 py-1 ${!phoneView ? "bg-ink text-white" : "border border-line"}`} onClick={() => setPhoneView(false)}>Desktop</button>
          </div>
        </div>
        <div className={`mx-auto w-full overflow-hidden rounded-lg border border-line bg-white shadow-sm ${phoneView ? "max-w-[390px]" : ""}`}>
          <div className="max-h-[80vh] overflow-y-auto">
            <PreviewSite template={template} content={c} imageSrc={imageSrc} />
          </div>
        </div>
      </section>
    </div>
  );
}

function StatusPanel({
  state, preview, link, timeZone, dirty, issues, pending, onPublish, onExtend, onUnpublish,
}: {
  state: ReturnType<typeof effectiveState>;
  preview: Preview;
  link: string;
  timeZone: string;
  dirty: boolean;
  issues: Issue[];
  pending: boolean;
  onPublish: () => void;
  onExtend: () => void;
  onUnpublish: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const fmt = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const badge = { draft: "bg-slate-100 text-slate-700", live: "bg-teal-100 text-teal-800", expired: "bg-red-100 text-red-800" }[state];

  return (
    <Card title="Preview site">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className={`rounded px-2 py-0.5 text-xs font-semibold ${badge}`}>{state === "live" ? "Live" : state === "expired" ? "Expired" : "Draft"}</span>
        {preview.expiresAt && state !== "draft" && <span className="text-xs text-muted">{state === "live" ? "Until" : "Ended"} {fmt(preview.expiresAt)}</span>}
        {state !== "draft" && <span className="text-xs text-muted">· {preview.viewCount} view{preview.viewCount === 1 ? "" : "s"}</span>}
      </div>

      {state !== "draft" && (
        <div className="flex flex-wrap items-center gap-2">
          <input readOnly value={link} aria-label="Preview link" className={`${input} flex-1 font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className={`${btn} border border-line`} onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>
            {copied ? "Copied" : "Copy link"}
          </button>
          <a href={link} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-accent underline">Open</a>
        </div>
      )}

      {issues.length > 0 ? (
        <>
          <p className="text-sm font-medium text-red-800">Publishing is blocked until you fix {issues.length === 1 ? "this" : `these ${issues.length}`}:</p>
          <IssueList issues={issues} />
        </>
      ) : (
        <p className="text-sm text-accent-hover">Ready to publish.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {state === "draft" ? (
          <button type="button" disabled={pending || issues.length > 0} className={`${btn} bg-accent text-white hover:bg-accent-hover`} onClick={onPublish}>
            Publish for 7 days
          </button>
        ) : (
          <>
            {dirty && (
              <button type="button" disabled={pending || issues.length > 0} className={`${btn} bg-accent text-white`} onClick={onPublish}>
                Save and update live page
              </button>
            )}
            <button type="button" disabled={pending} className={`${btn} border border-accent text-accent`} onClick={onExtend}>
              Extend 7 days
            </button>
            <button type="button" disabled={pending} className={`${btn} border border-line text-muted`} onClick={onUnpublish}>
              Take offline
            </button>
          </>
        )}
      </div>
    </Card>
  );
}

function IssueList({ issues }: { issues: Issue[] }) {
  return (
    <ul className="list-disc rounded-md bg-red-50 py-2 pl-7 pr-3 text-xs text-red-900">
      {issues.map((i, n) => (
        <li key={n}>
          <span className="font-semibold">{i.field}:</span> {i.message}
        </li>
      ))}
    </ul>
  );
}

function ImagesCard({
  previewId, c, update, imageSrc, setMsg,
}: {
  previewId: string;
  c: PreviewContent;
  update: (p: Partial<PreviewContent>) => void;
  imageSrc: (img: PreviewImage) => string;
  setMsg: (m: { ok: boolean; text: string } | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [stockUrl, setStockUrl] = useState("");
  const [stockCredit, setStockCredit] = useState("");
  const setImg = (i: number, patch: Partial<PreviewImage>) => update({ images: c.images.map((x, j) => (j === i ? { ...x, ...patch } : x)) });

  return (
    <Card title="Images" hint="Your own photos, or licensed stock from Unsplash or Pexels. Never Google photos. The first image is the main one.">
      {c.images.map((img, i) => (
        <div key={img.id} className="flex gap-2 rounded-md border border-line p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageSrc(img)} alt="" className="h-16 w-16 shrink-0 rounded object-cover" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <input aria-label={`Image ${i + 1} description`} placeholder="Describe the image (for screen readers)" className={input} value={img.alt} maxLength={200} onChange={(e) => setImg(i, { alt: e.target.value })} />
            {img.kind === "stock" && (
              <input aria-label={`Image ${i + 1} credit`} placeholder="Photo by … on Unsplash" className={input} value={img.credit} maxLength={200} onChange={(e) => setImg(i, { credit: e.target.value })} />
            )}
            <div className="flex gap-3 text-xs">
              {i > 0 && (
                <button type="button" className="font-medium text-accent" onClick={() => update({ images: [img, ...c.images.filter((_, j) => j !== i)] })}>
                  Make main image
                </button>
              )}
              <button
                type="button"
                className="text-muted hover:text-red-700"
                onClick={async () => {
                  update({ images: c.images.filter((_, j) => j !== i) });
                  if (img.kind === "upload") await deleteImageAction(img.id);
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      ))}

      {c.images.length < 8 && (
        <>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted">
            Upload a photo
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              className="text-sm text-ink file:mr-3 file:rounded-md file:border-0 file:bg-accent-soft file:px-3 file:py-1.5 file:font-semibold file:text-accent-hover"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setBusy(true);
                setMsg(null);
                try {
                  const blob = await resizeToWebp(file);
                  const form = new FormData();
                  form.set("previewId", previewId);
                  form.set("file", new File([blob], "photo.webp", { type: "image/webp" }));
                  const res = await uploadImageAction(form);
                  if (!res.ok) throw new Error(res.error);
                  update({ images: [...c.images, { id: res.id, kind: "upload", url: "", alt: "", credit: "" }] });
                } catch (err) {
                  setMsg({ ok: false, text: err instanceof Error ? err.message : "Upload failed" });
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          <div className="grid gap-1">
            <span className="text-xs font-medium text-muted">Or a licensed stock image</span>
            <input aria-label="Stock image link" className={input} placeholder="https://images.unsplash.com/…" value={stockUrl} onChange={(e) => setStockUrl(e.target.value.trim())} />
            <input aria-label="Stock image credit" className={input} placeholder="Photo by … on Unsplash" value={stockCredit} maxLength={200} onChange={(e) => setStockCredit(e.target.value)} />
            <button
              type="button"
              className="self-start text-sm font-medium text-accent disabled:opacity-50"
              disabled={!stockUrl || !stockCredit.trim()}
              onClick={() => {
                update({ images: [...c.images, { id: crypto.randomUUID(), kind: "stock", url: stockUrl, alt: "", credit: stockCredit.trim() }] });
                setStockUrl("");
                setStockCredit("");
              }}
            >
              + Add stock image
            </button>
          </div>
        </>
      )}
      {busy && <p className="text-xs text-muted">Resizing and uploading…</p>}
    </Card>
  );
}

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-line bg-white p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {hint && <p className="-mt-1 text-xs text-muted">{hint}</p>}
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex flex-col gap-1 text-xs font-medium text-muted">{label}{children}</label>;
}
