"use server";

import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { audit } from "../../audit";
import { accentReport } from "../../color";
import { getDb, schema } from "../../db";
import { getActiveElection, votingStatus } from "../../election";
import { fromWATInput } from "../../time";
import { accessSchema, ballotOptionsSchema, brandingSchema } from "../../validation";
import { requireAdmin } from "../auth";
import { adminContext, errResult, okResult, type ActionResult } from "../context";

function refresh() {
  revalidatePath("/admin/vote", "layout");
  revalidatePath("/vote", "layout");
}

/** First-run helper: creates the default election when none is active. */
export async function createDefaultElectionAction(): Promise<ActionResult> {
  const me = await requireAdmin();
  if (me.role !== "owner") return errResult("Only the owner can create an election.");
  if (await getActiveElection()) return errResult("An election is already active.");
  await getDb()
    .insert(schema.elections)
    .values({ slug: `love-and-money-${Date.now()}`, title: "Love & Money Awards 2026", isActive: true });
  await audit(me.id, "settings.changed", { created: "election" });
  refresh();
  return okResult();
}

/**
 * Creates (or replaces) the shareable preview link. Anyone with it can walk through the ballot
 * without signing in; nothing they pick is saved. Replacing it makes the old link stop working.
 */
export async function createPreviewLinkAction(): Promise<ActionResult<{ token: string }>> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  const token = randomBytes(16).toString("base64url");
  await getDb()
    .update(schema.elections)
    .set({ previewToken: token, updatedAt: new Date() })
    .where(eq(schema.elections.id, ctx.election.id));
  await audit(ctx.me.id, "settings.changed", { section: "preview_link", action: ctx.election.previewToken ? "replaced" : "created" });
  revalidatePath("/admin/vote", "layout");
  return okResult({ token });
}

export async function disablePreviewLinkAction(): Promise<ActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  await getDb()
    .update(schema.elections)
    .set({ previewToken: null, updatedAt: new Date() })
    .where(eq(schema.elections.id, ctx.election.id));
  await audit(ctx.me.id, "settings.changed", { section: "preview_link", action: "turned_off" });
  revalidatePath("/admin/vote", "layout");
  return okResult(undefined, "Preview link turned off. The old link no longer works.");
}

export async function setPausedAction(paused: boolean): Promise<ActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  await getDb()
    .update(schema.elections)
    .set({ isPaused: paused, updatedAt: new Date() })
    .where(eq(schema.elections.id, ctx.election.id));
  await audit(ctx.me.id, paused ? "voting.paused" : "voting.resumed");
  refresh();
  return okResult(undefined, paused ? "Voting paused." : "Voting resumed.");
}

export async function closeNowAction(): Promise<ActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  if (votingStatus(ctx.election) === "closed") return errResult("Voting is already closed.");
  await getDb()
    .update(schema.elections)
    .set({ closesAt: sql`now()`, updatedAt: new Date() })
    .where(eq(schema.elections.id, ctx.election.id));
  await audit(ctx.me.id, "voting.closed", { manual: true });
  refresh();
  return okResult(undefined, "Voting is closed. Results are unlocked.");
}

export async function saveBrandingAction(input: {
  title: string;
  tagline: string | null;
  accentColor: string;
  doneMessage: string;
  logoUrl: string | null;
}): Promise<ActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = brandingSchema.safeParse(input);
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Invalid input.");
  if (!accentReport(parsed.data.accentColor).passes) {
    return errResult("That accent colour is too low-contrast with both black and white text.");
  }
  const logoUrl = input.logoUrl && /^(https:\/\/|\/api\/images\/)/.test(input.logoUrl) ? input.logoUrl : null;
  await getDb()
    .update(schema.elections)
    .set({ ...parsed.data, logoUrl, updatedAt: new Date() })
    .where(eq(schema.elections.id, ctx.election.id));
  await audit(ctx.me.id, "settings.changed", { section: "branding", ...parsed.data });
  refresh();
  return okResult(undefined, "Branding saved.");
}

export async function saveBallotOptionsAction(input: {
  allowSkip: boolean;
  shuffleNominees: boolean;
  showVoteCountsOnReveal: boolean;
}): Promise<ActionResult> {
  const ctx = await adminContext();
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = ballotOptionsSchema.safeParse(input);
  if (!parsed.success) return errResult("Invalid input.");
  await getDb()
    .update(schema.elections)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(schema.elections.id, ctx.election.id));
  await audit(ctx.me.id, "settings.changed", { section: "ballot", ...parsed.data });
  refresh();
  return okResult(undefined, "Ballot options saved.");
}

/** Owner only: access mode, voting window, link-mode cap, code prefix. */
export async function saveAccessAction(input: {
  accessMode: "code" | "link";
  opensAt: string;
  closesAt: string;
  linkMaxBallotsPerIpPerHour: number;
  codePrefix: string;
}): Promise<ActionResult> {
  const ctx = await adminContext({ owner: true });
  if (!ctx.ok) return errResult(ctx.error);
  const parsed = accessSchema.safeParse({
    ...input,
    codePrefix: input.codePrefix.trim().toUpperCase(),
    opensAt: fromWATInput(input.opensAt),
    closesAt: fromWATInput(input.closesAt),
  });
  if (!parsed.success) return errResult(parsed.error.issues[0]?.message ?? "Invalid input.");
  await getDb()
    .update(schema.elections)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(eq(schema.elections.id, ctx.election.id));
  await audit(ctx.me.id, "settings.changed", {
    section: "access",
    accessMode: parsed.data.accessMode,
    opensAt: parsed.data.opensAt?.toISOString() ?? null,
    closesAt: parsed.data.closesAt?.toISOString() ?? null,
    linkMaxBallotsPerIpPerHour: parsed.data.linkMaxBallotsPerIpPerHour,
    codePrefix: parsed.data.codePrefix,
  });
  refresh();
  return okResult(undefined, "Access and voting window saved.");
}
