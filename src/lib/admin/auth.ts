import { count, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb, schema } from "../db";
import type { Admin } from "../db/schema";
import { hashPassword } from "./password";
import { ADMIN_COOKIE, adminCookieOptions, signAdminToken, verifyAdminToken } from "./token";

export type CurrentAdmin = Pick<Admin, "id" | "email" | "name" | "role" | "mustChangePassword">;

/** Reads and verifies the admin cookie, then confirms the account still exists. */
export async function getAdmin(): Promise<CurrentAdmin | null> {
  const jar = await cookies();
  const tok = await verifyAdminToken(jar.get(ADMIN_COOKIE)?.value);
  if (!tok) return null;
  const [a] = await getDb()
    .select({
      id: schema.admins.id,
      email: schema.admins.email,
      name: schema.admins.name,
      role: schema.admins.role,
      mustChangePassword: schema.admins.mustChangePassword,
    })
    .from(schema.admins)
    .where(eq(schema.admins.id, tok.sub));
  return a ?? null;
}

/** For pages and server actions. Redirects to login when signed out. */
export async function requireAdmin(opts: { owner?: boolean; allowMustChange?: boolean } = {}) {
  const a = await getAdmin();
  if (!a) redirect("/admin/login");
  if (a.mustChangePassword && !opts.allowMustChange) redirect("/admin/change-password");
  if (opts.owner && a.role !== "owner") throw new Error("Only the owner can do this.");
  return a;
}

/** For route handlers: returns null instead of redirecting. */
export async function adminFromRequest(): Promise<CurrentAdmin | null> {
  const a = await getAdmin();
  if (!a || a.mustChangePassword) return null;
  return a;
}

export async function startAdminSession(a: Pick<Admin, "id" | "role" | "mustChangePassword">) {
  const jar = await cookies();
  jar.set(
    ADMIN_COOKIE,
    await signAdminToken({ sub: a.id, role: a.role as "owner" | "admin", mcp: a.mustChangePassword }),
    adminCookieOptions(),
  );
}

export async function endAdminSession() {
  (await cookies()).delete(ADMIN_COOKIE);
}

/** Creates the first owner from ADMIN_EMAIL / ADMIN_PASSWORD when no admins exist. */
export async function ensureOwnerSeeded(): Promise<void> {
  const db = getDb();
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(schema.admins);
  if (n > 0) return;
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return;
  await db
    .insert(schema.admins)
    .values({ email, name: "Owner", role: "owner", passwordHash: await hashPassword(password) })
    .onConflictDoNothing();
}

/** Same-origin check for route handlers (server actions already check this). */
export async function assertSameOrigin(): Promise<boolean> {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) return true; // same-origin GETs and non-browser clients send no Origin
  const host = h.get("x-forwarded-host") ?? h.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
