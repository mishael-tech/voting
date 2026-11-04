import { createHash, randomUUID } from "node:crypto";
import { getDb, schema } from "../db";

/** Storage adapter: every provider implements uploadImage(file) → public URL. */
export interface ImageStorage {
  uploadImage(file: { bytes: Buffer; contentType: string }): Promise<string>;
}

const ext = (ct: string) => (ct === "image/webp" ? "webp" : ct === "image/png" ? "png" : "jpg");

/** Zero-config: bytes live in Postgres and are served by /api/images/[id] with immutable caching. */
const dbStorage: ImageStorage = {
  async uploadImage({ bytes, contentType }) {
    const [row] = await getDb()
      .insert(schema.images)
      .values({ contentType, data: bytes })
      .returning({ id: schema.images.id });
    return `/api/images/${row!.id}`;
  },
};

const cloudinary: ImageStorage = {
  async uploadImage({ bytes, contentType }) {
    const cloud = must("CLOUDINARY_CLOUD_NAME");
    const key = must("CLOUDINARY_API_KEY");
    const secret = must("CLOUDINARY_API_SECRET");
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const folder = "love-and-money";
    const signature = createHash("sha1").update(`folder=${folder}&timestamp=${timestamp}${secret}`).digest("hex");
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(bytes)], { type: contentType }));
    form.set("api_key", key);
    form.set("timestamp", timestamp);
    form.set("folder", folder);
    form.set("signature", signature);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body: form });
    if (!res.ok) throw new Error(`Cloudinary upload failed (${res.status})`);
    const json = (await res.json()) as { secure_url: string };
    return json.secure_url;
  },
};

const vercelBlob: ImageStorage = {
  async uploadImage({ bytes, contentType }) {
    const { put } = await import("@vercel/blob");
    const blob = await put(`nominees/${randomUUID()}.${ext(contentType)}`, bytes, {
      access: "public",
      contentType,
      cacheControlMaxAge: 60 * 60 * 24 * 365,
    });
    return blob.url;
  },
};

const supabase: ImageStorage = {
  async uploadImage({ bytes, contentType }) {
    const url = must("SUPABASE_URL").replace(/\/$/, "");
    const key = must("SUPABASE_SERVICE_ROLE_KEY");
    const bucket = process.env.SUPABASE_BUCKET || "nominees";
    const path = `${randomUUID()}.${ext(contentType)}`;
    const res = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": contentType,
        "Cache-Control": "31536000",
      },
      body: new Uint8Array(bytes),
    });
    if (!res.ok) throw new Error(`Supabase upload failed (${res.status})`);
    return `${url}/storage/v1/object/public/${bucket}/${path}`;
  },
};

function must(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export function getImageStorage(): ImageStorage {
  switch (process.env.IMAGE_STORAGE_PROVIDER ?? "db") {
    case "cloudinary":
      return cloudinary;
    case "vercel-blob":
      return vercelBlob;
    case "supabase":
      return supabase;
    default:
      return dbStorage;
  }
}

export function uploadImage(file: { bytes: Buffer; contentType: string }): Promise<string> {
  return getImageStorage().uploadImage(file);
}
