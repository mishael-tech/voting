"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { audit } from "../../audit";
import { getDb, schema } from "../../db";
import { sha256 } from "../../ip";
import { clearLimit, hitLimit, LIMITS, peekLimit } from "../../rate-limit";
import { passwordSchema } from "../../validation";
import { endAdminSession, ensureOwnerSeeded, requireAdmin, startAdminSession } from "../auth";
import { hashPassword, verifyPassword } from "../password";

export type FormState = { error?: string; ok?: boolean; message?: string } | null;

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(1, "Enter your password.").max(200),
  next: z.string().optional(),
});

export async function loginAction(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const { email, password, next } = parsed.data;

  await ensureOwnerSeeded();

  const key = `login:${sha256(email)}`;
  const { count, retryAfterSec } = await peekLimit(key, LIMITS.login.windowSec);
  if (count >= LIMITS.login.max) {
    return { error: `Too many failed attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minutes.` };
  }

  const [admin] = await getDb().select().from(schema.admins).where(eq(schema.admins.email, email));
  const ok = admin ? await verifyPassword(admin.passwordHash, password) : false;
  if (!admin || !ok) {
    await hitLimit(key, LIMITS.login.windowSec);
    return { error: "Email or password is incorrect." };
  }

  await clearLimit(key);
  await startAdminSession(admin);
  await audit(admin.id, "login");
  const safeNext = next && next.startsWith("/admin/") && !next.startsWith("//") ? next : "/admin/vote";
  redirect(admin.mustChangePassword ? "/admin/change-password" : safeNext);
}

export async function logoutAction() {
  await endAdminSession();
  redirect("/admin/login");
}

const changeSchema = z
  .object({
    current: z.string().min(1, "Enter your current password."),
    password: passwordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "The new passwords don't match.", path: ["confirm"] })
  .refine((v) => v.password !== v.current, { message: "Choose a new password.", path: ["password"] });

export async function changePasswordAction(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin({ allowMustChange: true });
  const parsed = changeSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const db = getDb();
  const [row] = await db.select().from(schema.admins).where(eq(schema.admins.id, me.id));
  if (!row || !(await verifyPassword(row.passwordHash, parsed.data.current))) {
    return { error: "Current password is incorrect." };
  }
  await db
    .update(schema.admins)
    .set({ passwordHash: await hashPassword(parsed.data.password), mustChangePassword: false })
    .where(eq(schema.admins.id, me.id));
  await startAdminSession({ ...row, mustChangePassword: false });
  redirect("/admin/vote");
}
