// Edge-safe (used by middleware). No Node or DB imports here.
import { jwtVerify, SignJWT } from "jose";

export const ADMIN_COOKIE = "lm_admin";
export const ADMIN_TTL_SEC = 12 * 60 * 60;
/** Re-issue the cookie when it is older than this (sliding renewal). */
export const ADMIN_RENEW_AFTER_SEC = 15 * 60;

export type AdminRole = "owner" | "admin";
export type AdminToken = { sub: string; role: AdminRole; mcp?: boolean; iat: number };

function secret(): Uint8Array {
  const v = process.env.ADMIN_SESSION_SECRET;
  if (!v || v.length < 16) throw new Error("ADMIN_SESSION_SECRET must be set (16+ characters).");
  return new TextEncoder().encode(v);
}

export async function signAdminToken(t: { sub: string; role: AdminRole; mcp?: boolean }) {
  return new SignJWT({ role: t.role, ...(t.mcp ? { mcp: true } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(t.sub)
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_TTL_SEC}s`)
    .sign(secret());
}

export async function verifyAdminToken(token: string | undefined): Promise<AdminToken | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (!payload.sub || (payload.role !== "owner" && payload.role !== "admin")) return null;
    return {
      sub: payload.sub,
      role: payload.role,
      mcp: payload.mcp === true,
      iat: payload.iat ?? 0,
    };
  } catch {
    return null;
  }
}

export const adminCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: ADMIN_TTL_SEC,
});
