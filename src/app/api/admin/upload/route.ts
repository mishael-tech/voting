import { NextResponse } from "next/server";
import { adminFromRequest, assertSameOrigin } from "@/lib/admin/auth";
import { uploadImage } from "@/lib/storage";

export const runtime = "nodejs";

const MAX_BYTES = 300 * 1024; // the browser resizes to ~80KB WebP; this is a safety margin
const TYPES = new Set(["image/webp", "image/jpeg", "image/png"]);

/** Sniff the real type from magic bytes. Never trust the client's content type. */
function sniff(b: Buffer): string | null {
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG") return "image/png";
  return null;
}

export async function POST(req: Request) {
  if (!(await assertSameOrigin())) return NextResponse.json({ error: "bad_origin" }, { status: 403 });
  const admin = await adminFromRequest();
  if (!admin) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob)) return NextResponse.json({ error: "No file." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "Image is too large." }, { status: 413 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const contentType = sniff(bytes);
  if (!contentType || !TYPES.has(contentType)) {
    return NextResponse.json({ error: "Use a JPEG, PNG or WebP image." }, { status: 415 });
  }
  try {
    const url = await uploadImage({ bytes, contentType });
    return NextResponse.json({ url });
  } catch (e) {
    console.error("upload failed", (e as Error).message);
    return NextResponse.json({ error: "Upload failed. Try again." }, { status: 502 });
  }
}
