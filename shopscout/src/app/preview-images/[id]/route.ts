import { requireViewer } from "@/lib/session";

/** Editor-only image route (signed in): shows uploads in drafts. */
export async function GET(_req: Request, ctx: RouteContext<"/preview-images/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const { store } = await requireViewer();
  const img = await store.getUpload(id);
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.bytes), {
    headers: { "Content-Type": img.mime, "Cache-Control": "private, max-age=600", "X-Content-Type-Options": "nosniff" },
  });
}
