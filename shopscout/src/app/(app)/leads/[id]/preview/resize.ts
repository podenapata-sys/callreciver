/** Shrinks a photo in the browser to WebP (max 1600 px, under ~650 KB) before upload. */
export async function resizeToWebp(file: File, maxSide = 1600, maxBytes = 650_000): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.82, 0.7, 0.58, 0.45]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", quality));
    if (blob && blob.size <= maxBytes) return blob;
  }
  throw new Error("Image is still too large after resizing. Try a smaller photo.");
}
