"use server";

import { and, eq, inArray, max } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, schema } from "../../db";
import { bulkNomineesSchema, categorySchema, nomineeSchema, uuid } from "../../validation";
import {
  adminContext,
  categoryBelongs,
  errResult,
  isBallotLocked,
  nomineeCategory,
  okResult,
  type ActionResult,
} from "../context";

const LOCKED = "Voting has started, so only typo fixes and photos can be changed.";

function refresh() {
  revalidatePath("/admin/vote", "layout");
}

async function ctxOrError(opts: { needsUnlocked?: boolean } = {}) {
  const ctx = await adminContext();
  if (!ctx.ok) return ctx;
  if (opts.needsUnlocked && (await isBallotLocked(ctx.election.id))) return { ok: false as const, error: LOCKED };
  return ctx;
}

export async function addCategoryAction(input: { title: string; description?: string | null; awardGroup?: string | null; division?: "male" | "female" | null }): Promise<ActionResult<{ id: string }>> {
  const ctx = await ctxOrError({ needsUnlocked: true });
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Invalid input.");
  const db = getDb();
  const [m] = await db
    .select({ m: max(schema.categories.sortOrder) })
    .from(schema.categories)
    .where(eq(schema.categories.electionId, ctx.election.id));
  const [row] = await db
    .insert(schema.categories)
    .values({ electionId: ctx.election.id, ...parsed.data, sortOrder: (m?.m ?? -1) + 1 })
    .returning({ id: schema.categories.id });
  refresh();
  return okResult({ id: row!.id });
}

export async function updateCategoryAction(id: string, input: { title: string; description?: string | null; awardGroup?: string | null; division?: "male" | "female" | null }): Promise<ActionResult> {
  const ctx = await ctxOrError();
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success || !uuid.safeParse(id).success) return errResult(parsed.error?.issues[0]?.message ?? "Invalid input.");
  if (!(await categoryBelongs(id, ctx.election.id))) return errResult("Category not found.");
  await getDb().update(schema.categories).set(parsed.data).where(eq(schema.categories.id, id));
  refresh();
  return okResult();
}

export async function deleteCategoryAction(id: string): Promise<ActionResult> {
  const ctx = await ctxOrError({ needsUnlocked: true });
  if (!ctx.ok) return errResult(ctx.error);
  if (!uuid.safeParse(id).success || !(await categoryBelongs(id, ctx.election.id))) return errResult("Category not found.");
  await getDb().delete(schema.categories).where(eq(schema.categories.id, id));
  refresh();
  return okResult();
}

export async function reorderCategoriesAction(ids: string[]): Promise<ActionResult> {
  const ctx = await ctxOrError({ needsUnlocked: true });
  if (!ctx.ok) return errResult(ctx.error);
  if (!z.array(uuid).max(200).safeParse(ids).success) return errResult("Invalid input.");
  const db = getDb();
  await db.transaction(async (tx) => {
    for (const [i, id] of ids.entries()) {
      await tx
        .update(schema.categories)
        .set({ sortOrder: i + 1 }) // 1-based, same as seed/nominees.seed.json
        .where(and(eq(schema.categories.id, id), eq(schema.categories.electionId, ctx.election.id)));
    }
  });
  refresh();
  return okResult();
}

async function nextNomineeOrder(categoryId: string) {
  const [m] = await getDb()
    .select({ m: max(schema.nominees.sortOrder) })
    .from(schema.nominees)
    .where(eq(schema.nominees.categoryId, categoryId));
  return (m?.m ?? -1) + 1;
}

export async function addNomineeAction(
  categoryId: string,
  input: { name: string; subtitle?: string | null },
): Promise<ActionResult> {
  const ctx = await ctxOrError({ needsUnlocked: true });
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = nomineeSchema.safeParse(input);
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Invalid input.");
  if (!uuid.safeParse(categoryId).success || !(await categoryBelongs(categoryId, ctx.election.id))) {
    return errResult("Category not found.");
  }
  await getDb()
    .insert(schema.nominees)
    .values({ categoryId, ...parsed.data, sortOrder: await nextNomineeOrder(categoryId) });
  refresh();
  return okResult();
}

export async function bulkAddNomineesAction(categoryId: string, text: string): Promise<ActionResult<{ added: number }>> {
  const ctx = await ctxOrError({ needsUnlocked: true });
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = bulkNomineesSchema.safeParse(text);
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Invalid input.");
  if (!uuid.safeParse(categoryId).success || !(await categoryBelongs(categoryId, ctx.election.id))) {
    return errResult("Category not found.");
  }
  const start = await nextNomineeOrder(categoryId);
  await getDb()
    .insert(schema.nominees)
    .values(parsed.data.map((name, i) => ({ categoryId, name, sortOrder: start + i })));
  refresh();
  return okResult({ added: parsed.data.length });
}

export async function updateNomineeAction(id: string, input: { name: string; subtitle?: string | null }): Promise<ActionResult> {
  const ctx = await ctxOrError();
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = nomineeSchema.safeParse(input);
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Invalid input.");
  if (!uuid.safeParse(id).success || !(await nomineeCategory(id, ctx.election.id))) return errResult("Nominee not found.");
  await getDb().update(schema.nominees).set(parsed.data).where(eq(schema.nominees.id, id));
  refresh();
  return okResult();
}

export async function setNomineePhotoAction(id: string, photoUrl: string | null): Promise<ActionResult> {
  const ctx = await ctxOrError();
  if (!ctx.ok) return errResult(ctx.error);
  if (photoUrl !== null && !/^(https:\/\/|\/api\/images\/)/.test(photoUrl)) return errResult("Invalid image URL.");
  if (!uuid.safeParse(id).success || !(await nomineeCategory(id, ctx.election.id))) return errResult("Nominee not found.");
  await getDb().update(schema.nominees).set({ photoUrl }).where(eq(schema.nominees.id, id));
  refresh();
  return okResult();
}

export async function deleteNomineeAction(id: string): Promise<ActionResult> {
  const ctx = await ctxOrError({ needsUnlocked: true });
  if (!ctx.ok) return errResult(ctx.error);
  if (!uuid.safeParse(id).success || !(await nomineeCategory(id, ctx.election.id))) return errResult("Nominee not found.");
  await getDb().delete(schema.nominees).where(eq(schema.nominees.id, id));
  refresh();
  return okResult();
}

export async function reorderNomineesAction(categoryId: string, ids: string[]): Promise<ActionResult> {
  const ctx = await ctxOrError({ needsUnlocked: true });
  if (!ctx.ok) return errResult(ctx.error);
  if (!z.array(uuid).max(200).safeParse(ids).success || !(await categoryBelongs(categoryId, ctx.election.id))) {
    return errResult("Invalid input.");
  }
  await getDb().transaction(async (tx) => {
    for (const [i, id] of ids.entries()) {
      await tx
        .update(schema.nominees)
        .set({ sortOrder: i + 1 }) // 1-based, same as seed/nominees.seed.json
        .where(and(eq(schema.nominees.id, id), inArray(schema.nominees.categoryId, [categoryId])));
    }
  });
  refresh();
  return okResult();
}
