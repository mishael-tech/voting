import { describe, expect, it } from "vitest";
import { accentReport, contrast, inkFor } from "@/lib/color";
import { previewTokenMatches, votingStatus } from "@/lib/election";
import { computeCategoryResult } from "@/lib/tally";
import { formatWAT, fromWATInput, toWATInput } from "@/lib/time";
import { accessSchema, batchSchema, bulkNomineesSchema, submitSchema } from "@/lib/validation";
import { seededShuffle } from "@/lib/vote/draft";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("tie detection", () => {
  const cat = { id: id(1), title: "Best Smile" };
  const n = (i: number, votes: number) => ({ id: id(100 + i), name: `N${i}`, photoUrl: null, votes });

  it("picks a clear winner", () => {
    const r = computeCategoryResult(cat, [n(1, 3), n(2, 7), n(3, 1)]);
    expect(r.winnerId).toBe(id(102));
    expect(r.isTie).toBe(false);
    expect(r.totalVotes).toBe(11);
    expect(r.ranked.map((x) => x.rank)).toEqual([1, 2, 3]);
    expect(r.ranked[0]!.pct).toBeCloseTo(63.6, 1);
  });

  it("flags a tie for first and has no winner until resolved", () => {
    const r = computeCategoryResult(cat, [n(1, 5), n(2, 5), n(3, 2)]);
    expect(r.isTie).toBe(true);
    expect(r.tiedIds.sort()).toEqual([id(101), id(102)]);
    expect(r.winnerId).toBeNull();
    expect(r.ranked.filter((x) => x.rank === 1)).toHaveLength(2);
  });

  it("applies a valid resolution and ignores an invalid one", () => {
    const counts = [n(1, 5), n(2, 5), n(3, 2)];
    expect(computeCategoryResult(cat, counts, { winnerNomineeId: id(102), note: "coin" }).winnerId).toBe(id(102));
    expect(computeCategoryResult(cat, counts, { winnerNomineeId: id(103), note: "x" }).winnerId).toBeNull();
  });

  it("has no winner and no tie with zero votes", () => {
    const r = computeCategoryResult(cat, [n(1, 0), n(2, 0)]);
    expect(r.isTie).toBe(false);
    expect(r.winnerId).toBeNull();
  });
});

describe("zod schemas", () => {
  it("rejects duplicate categories and empty ballots", () => {
    const base = { submissionId: id(9) };
    expect(submitSchema.safeParse({ ...base, picks: [] }).success).toBe(false);
    expect(
      submitSchema.safeParse({
        ...base,
        picks: [
          { categoryId: id(1), nomineeId: id(2) },
          { categoryId: id(1), nomineeId: id(3) },
        ],
      }).success,
    ).toBe(false);
    expect(submitSchema.safeParse({ ...base, picks: [{ categoryId: id(1), nomineeId: "nope" }] }).success).toBe(false);
    expect(submitSchema.safeParse({ ...base, picks: [{ categoryId: id(1), nomineeId: id(2) }] }).success).toBe(true);
  });

  it("validates batches", () => {
    expect(batchSchema.safeParse({ label: "Sunday", quantity: 50, requestId: "abcdefgh12" }).success).toBe(true);
    expect(batchSchema.safeParse({ label: "Sunday", quantity: 2001, requestId: "abcdefgh12" }).success).toBe(false);
    expect(batchSchema.safeParse({ label: " ", quantity: 5, requestId: "abcdefgh12" }).success).toBe(false);
  });

  it("splits bulk nominee names", () => {
    expect(bulkNomineesSchema.parse("Ada\n\n  Bayo \r\nChidi\n")).toEqual(["Ada", "Bayo", "Chidi"]);
  });

  it("requires close after open", () => {
    const r = accessSchema.safeParse({
      accessMode: "code",
      opensAt: new Date("2026-12-02T00:00:00Z"),
      closesAt: new Date("2026-12-01T00:00:00Z"),
      linkMaxBallotsPerIpPerHour: 0,
      codePrefix: "LM",
    });
    expect(r.success).toBe(false);
  });
});

describe("voting status (computed from timestamps)", () => {
  const now = new Date("2026-12-05T12:00:00Z");
  const h = (x: number) => new Date(now.getTime() + x * 3600_000);
  it.each([
    [{ opensAt: h(-1), closesAt: h(1), isPaused: false }, "open"],
    [{ opensAt: null, closesAt: h(1), isPaused: false }, "open"],
    [{ opensAt: h(1), closesAt: h(2), isPaused: false }, "scheduled"],
    [{ opensAt: h(-2), closesAt: h(-1), isPaused: false }, "closed"],
    [{ opensAt: h(-1), closesAt: h(1), isPaused: true }, "paused"],
    [{ opensAt: h(-2), closesAt: h(-1), isPaused: true }, "closed"],
    [{ opensAt: null, closesAt: null, isPaused: false }, "unscheduled"],
  ] as const)("%o → %s", (w, s) => {
    expect(votingStatus(w, now)).toBe(s);
  });
});

describe("shareable preview link", () => {
  it("matches only the current token", () => {
    expect(previewTokenMatches({ previewToken: "abc123def456ghi789" }, "abc123def456ghi789")).toBe(true);
    expect(previewTokenMatches({ previewToken: "abc123def456ghi789" }, "abc123def456ghi780")).toBe(false);
    expect(previewTokenMatches({ previewToken: "abc123def456ghi789" }, "abc")).toBe(false);
    expect(previewTokenMatches({ previewToken: null }, "abc123def456ghi789")).toBe(false); // link turned off
    expect(previewTokenMatches({ previewToken: "abc123def456ghi789" }, undefined)).toBe(false);
  });
});

describe("WAT time helpers", () => {
  it("round-trips datetime-local values as Lagos time", () => {
    const d = fromWATInput("2026-12-05T23:59")!;
    expect(d.toISOString()).toBe("2026-12-05T22:59:00.000Z");
    expect(toWATInput(d)).toBe("2026-12-05T23:59");
    expect(formatWAT(d)).toBe("Sat 5 Dec, 11:59 PM");
  });
});

describe("accent colour contrast", () => {
  it("picks readable ink", () => {
    expect(inkFor("#7A1E48")).toBe("#FFFFFF");
    expect(inkFor("#D4A537")).toBe("#000000");
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(accentReport("#7A1E48").passes).toBe(true);
  });
});

describe("seeded shuffle", () => {
  it("is stable for a seed and varies across seeds", () => {
    const xs = Array.from({ length: 8 }, (_, i) => i);
    expect(seededShuffle(xs, "abc")).toEqual(seededShuffle(xs, "abc"));
    expect([...seededShuffle(xs, "abc")].sort()).toEqual(xs);
    const distinct = new Set(["a", "b", "c", "d", "e"].map((s) => seededShuffle(xs, s).join()));
    expect(distinct.size).toBeGreaterThan(1);
  });
});
