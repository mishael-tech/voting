import { createHash } from "node:crypto";
import { env } from "./env";

export function clientIp(headers: Headers): string {
  const xff = headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0]!.trim();
  return (
    headers.get("x-nf-client-connection-ip") ??
    headers.get("x-real-ip") ??
    headers.get("cf-connecting-ip") ??
    "unknown"
  );
}

/** SHA-256 of the IP plus a secret salt. Raw IPs are never stored. */
export function hashIp(ip: string): string {
  return createHash("sha256").update(env.ipSalt()).update(ip).digest("hex").slice(0, 32);
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}
