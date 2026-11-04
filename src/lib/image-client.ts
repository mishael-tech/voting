// Browser-only image prep before upload.
// Photos: crop to a centred square, 640×640 (sharp in the full-screen viewer), WebP ≤ 120KB.
// Logos: fit inside 480×240, no crop, ≤ 80KB. JPEG is the fallback where WebP encoding isn't supported.
const PHOTO_SIZE = 640;
const MAX_BYTES = { photo: 120 * 1024, logo: 80 * 1024 } as const;

type Mode = "photo" | "logo";

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function processImage(file: File, mode: Mode = "photo"): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  ctx.imageSmoothingQuality = "high";

  if (mode === "photo") {
    const side = Math.min(bitmap.width, bitmap.height);
    const size = Math.min(PHOTO_SIZE, side); // never upscale a small photo
    canvas.width = canvas.height = size;
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  } else {
    const scale = Math.min(1, 480 / bitmap.width, 240 / bitmap.height);
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  bitmap.close?.();

  for (const type of ["image/webp", "image/jpeg"]) {
    for (let q = 0.85; q >= 0.4; q -= 0.1) {
      const blob = await toBlob(canvas, type, q);
      // Some old browsers silently return PNG when WebP isn't supported.
      if (blob && blob.type === type && blob.size <= MAX_BYTES[mode]) return blob;
    }
  }
  throw new Error("Couldn't compress this image. Try a different one.");
}

export async function uploadImageFile(file: File, mode: Mode = "photo"): Promise<string> {
  const blob = await processImage(file, mode);
  const form = new FormData();
  form.set("file", blob, "image");
  const res = await fetch("/api/admin/upload", { method: "POST", body: form });
  const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !json.url) throw new Error(json.error ?? "Upload failed.");
  return json.url;
}
