"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { audit } from "../../audit";
import { getDb, schema } from "../../db";
import { newAdminSchema, passwordSchema, uuid } from "../../validation";
import { requireAdmin } from "../auth";
import { errResult, okResult, type ActionResult } from "../context";
import { hashPassword } from "../password";

async function requireOwner() {
  const me = await requireAdmin();
  return me.role === "owner" ? me : null;
}

/** Owner invites a committee member with a temporary password. */
export async function createAdminAction(input: { name: string; email: string; password: string }): Promise<ActionResult> {
  const me = await requireOwner();
  if (!me) return errResult("Only the owner can manage admins.");
  const parsed = newAdminSchema.safeParse(input);
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Invalid input.");
  const rows = await getDb()
    .insert(schema.admins)
    .values({
      name: parsed.data.name,
      email: parsed.data.email,
      role: "admin",
      mustChangePassword: true,
      passwordHash: await hashPassword(parsed.data.password),
    })
    .onConflictDoNothing()
    .returning({ id: schema.admins.id });
  if (!rows[0]) return errResult("An admin with that email already exists.");
  await audit(me.id, "admin.created", { adminId: rows[0].id, email: parsed.data.email });
  revalidatePath("/admin/vote/settings");
  return okResult(undefined, `Account created. Share the temporary password with ${parsed.data.name} privately.`);
}

export async function removeAdminAction(id: string): Promise<ActionResult> {
  const me = await requireOwner();
  if (!me) return errResult("Only the owner can manage admins.");
  if (!uuid.safeParse(id).success || id === me.id) return errResult("You can't remove yourself.");
  const rows = await getDb()
    .delete(schema.admins)
    .where(and(eq(schema.admins.id, id), ne(schema.admins.role, "owner")))
    .returning({ email: schema.admins.email });
  if (!rows[0]) return errResult("Admin not found.");
  await audit(me.id, "admin.removed", { adminId: id, email: rows[0].email });
  revalidatePath("/admin/vote/settings");
  return okResult();
}

export async function resetAdminPasswordAction(id: string, password: string): Promise<ActionResult> {
  const me = await requireOwner();
  if (!me) return errResult("Only the owner can manage admins.");
  const pw = passwordSchema.safeParse(password);
  if (!pw.success) return errResult(pw.error.issues[0]?.message ?? "Invalid password.");
  if (!uuid.safeParse(id).success || id === me.id) return errResult("Change your own password from the sign-in screen flow.");
  const rows = await getDb()
    .update(schema.admins)
    .set({ passwordHash: await hashPassword(pw.data), mustChangePassword: true })
    .where(eq(schema.admins.id, id))
    .returning({ id: schema.admins.id });
  if (!rows[0]) return errResult("Admin not found.");
  await audit(me.id, "admin.password_reset", { adminId: id });
  return okResult(undefined, "Temporary password set. They must change it when they sign in.");
}
