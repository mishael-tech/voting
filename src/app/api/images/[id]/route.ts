import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { uuid } from "@/lib/validation";

export const runtime = "nodejs";

/** Serves images for the "db" storage provider. Content never changes, so cache forever. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return new Response("Not found", { status: 404 });
  const [img] = await getDb().select().from(schema.images).where(eq(schema.images.id, id));
  if (!img) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(img.data), {
    headers: {
      "Content-Type": img.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
