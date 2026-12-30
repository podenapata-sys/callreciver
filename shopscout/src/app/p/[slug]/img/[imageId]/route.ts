import { getPublicReader } from "@/lib/public-reader";

/** Uploaded image of a live preview. Nothing for drafts, expired previews or other previews' images. */
export async function GET(_req: Request, ctx: RouteContext<"/p/[slug]/img/[imageId]">) {
  const { slug, imageId } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(slug) || !/^[0-9a-f-]{36}$/i.test(imageId)) {
    return new Response("Not found", { status: 404 });
  }
  const img = await getPublicReader().getPublicImage(slug, imageId);
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.bytes), {
    headers: {
      "Content-Type": img.mime,
      "Cache-Control": "public, max-age=300",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
