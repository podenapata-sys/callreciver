"use server";

import { z } from "zod";
import {
  assembleContent,
  ContentSchema,
  expiryFrom,
  publishIssues,
  TEMPLATES,
  type Issue,
  type Preview,
  type PreviewContent,
} from "@/lib/preview/content";
import { factsFromLead, MAX_UPLOAD_BYTES, modelCaller, sniffImage } from "@/lib/preview/service";
import { writeCopy } from "@/lib/preview/writer";
import { requireViewer } from "@/lib/session";

const Id = z.uuid();
const TemplateInput = z.enum(TEMPLATES);

type Fail = { ok: false; error: string; issues?: Issue[] };
type Generated = { ok: true; preview: Preview; source: "claude" | "sample" | "fallback"; notes: string[] };

/** Creates the lead's preview with copy written from my verified fields only. */
export async function createPreviewAction(leadId: string, template: string): Promise<Generated | Fail> {
  const parsed = z.object({ leadId: Id, template: TemplateInput }).safeParse({ leadId, template });
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  const { store } = await requireViewer();
  const lead = await store.getLead(parsed.data.leadId);
  if (!lead) return { ok: false, error: "Lead not found" };
  if (await store.getPreviewByLead(lead.id)) return { ok: false, error: "This lead already has a preview. Reload the page." };

  const facts = factsFromLead(lead);
  const result = await writeCopy(facts, parsed.data.template, modelCaller());
  const preview = await store.createPreview({
    leadId: lead.id,
    template: parsed.data.template,
    content: assembleContent(result.copy, facts, parsed.data.template),
  });
  return { ok: true, preview, source: result.source, notes: result.notes };
}

/** Rewrites the copy only. Contact details, images and slots are kept. */
export async function regenerateCopyAction(previewId: string, template: string): Promise<Generated | Fail> {
  const parsed = z.object({ previewId: Id, template: TemplateInput }).safeParse({ previewId, template });
  if (!parsed.success) return { ok: false, error: "Invalid request" };

  const { store } = await requireViewer();
  const preview = await store.getPreview(parsed.data.previewId);
  const lead = preview && (await store.getLead(preview.leadId));
  if (!preview || !lead) return { ok: false, error: "Preview not found" };

  const result = await writeCopy(factsFromLead(lead), parsed.data.template, modelCaller());
  const content: PreviewContent = { ...preview.content, ...result.copy };
  const saved = await store.savePreview(preview.id, { template: parsed.data.template, content });
  return saved ? { ok: true, preview: saved, source: result.source, notes: result.notes } : { ok: false, error: "Preview not found" };
}

export async function savePreviewAction(previewId: string, template: string, content: unknown): Promise<{ ok: true; preview: Preview } | Fail> {
  const parsed = z.object({ previewId: Id, template: TemplateInput, content: ContentSchema }).safeParse({ previewId, template, content });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid content" };

  const { store } = await requireViewer();
  const saved = await store.savePreview(parsed.data.previewId, { template: parsed.data.template, content: parsed.data.content });
  return saved ? { ok: true, preview: saved } : { ok: false, error: "Preview not found" };
}

/** Saves, checks for placeholders and other blockers, then goes live for 7 days. */
export async function publishPreviewAction(previewId: string, template: string, content: unknown): Promise<{ ok: true; preview: Preview } | Fail> {
  const saved = await savePreviewAction(previewId, template, content);
  if (!saved.ok) return saved;
  const issues = publishIssues(saved.preview.content);
  if (issues.length) return { ok: false, error: "Fix these before publishing", issues };

  const { store } = await requireViewer();
  const live = await store.setPreviewStatus(previewId, "live", expiryFrom(new Date()));
  return live ? { ok: true, preview: live } : { ok: false, error: "Preview not found" };
}

/** Another 7 days from now. Works on live and expired previews. */
export async function extendPreviewAction(previewId: string): Promise<{ ok: true; preview: Preview } | Fail> {
  if (!Id.safeParse(previewId).success) return { ok: false, error: "Invalid request" };
  const { store } = await requireViewer();
  const p = await store.getPreview(previewId);
  if (!p) return { ok: false, error: "Preview not found" };
  if (p.status === "draft") return { ok: false, error: "Publish it first" };
  const issues = publishIssues(p.content);
  if (issues.length) return { ok: false, error: "Fix these before extending", issues };
  const live = await store.setPreviewStatus(previewId, "live", expiryFrom(new Date()));
  return live ? { ok: true, preview: live } : { ok: false, error: "Preview not found" };
}

export async function unpublishPreviewAction(previewId: string): Promise<{ ok: true; preview: Preview } | Fail> {
  if (!Id.safeParse(previewId).success) return { ok: false, error: "Invalid request" };
  const { store } = await requireViewer();
  const p = await store.setPreviewStatus(previewId, "draft", null);
  return p ? { ok: true, preview: p } : { ok: false, error: "Preview not found" };
}

/** My own photo. The browser shrinks it to WebP first; here we check the real file type and size. */
export async function uploadImageAction(form: FormData): Promise<{ ok: true; id: string } | Fail> {
  const previewId = String(form.get("previewId") ?? "");
  const file = form.get("file");
  if (!Id.safeParse(previewId).success || !(file instanceof File)) return { ok: false, error: "Invalid upload" };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "Image is too large (max 700 KB after resizing)" };

  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) return { ok: false, error: "Only WebP, JPEG or PNG images" };

  const { store } = await requireViewer();
  if (!(await store.getPreview(previewId))) return { ok: false, error: "Preview not found" };
  const { id } = await store.addUpload(previewId, { mime, bytes });
  return { ok: true, id };
}

export async function deleteImageAction(imageId: string): Promise<{ ok: true } | Fail> {
  if (!Id.safeParse(imageId).success) return { ok: false, error: "Invalid request" };
  const { store } = await requireViewer();
  await store.deleteUpload(imageId);
  return { ok: true };
}
