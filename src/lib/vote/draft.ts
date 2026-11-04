// Browser-only helpers for the voter's local draft. Never stores the code itself.

export type Pick = string | "skip"; // nominee id, or explicitly skipped
export type Draft = {
  picks: Record<string, Pick>;
  index: number;
  /** Idempotency key: reused across retries so a double submit can't create two ballots. */
  submissionId: string;
  updatedAt: number;
};

const key = (electionId: string, draftKey: string) => `lm:draft:${electionId}:${draftKey}`;

function uuid(): string {
  const c: Crypto = globalThis.crypto;
  if (typeof c.randomUUID === "function") return c.randomUUID();
  // randomUUID needs a secure context; fall back for plain-http LAN testing.
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function loadDraft(electionId: string, draftKey: string): { draft: Draft; existed: boolean } {
  try {
    const raw = localStorage.getItem(key(electionId, draftKey));
    if (raw) {
      const d = JSON.parse(raw) as Draft;
      if (d && typeof d.picks === "object" && typeof d.submissionId === "string") return { draft: d, existed: true };
    }
  } catch {
    /* private mode or corrupted: start fresh */
  }
  return { draft: { picks: {}, index: 0, submissionId: uuid(), updatedAt: Date.now() }, existed: false };
}

export function saveDraft(electionId: string, draftKey: string, d: Draft) {
  try {
    localStorage.setItem(key(electionId, draftKey), JSON.stringify({ ...d, updatedAt: Date.now() }));
  } catch {
    /* storage full or blocked: the in-memory draft still works */
  }
}

export function clearDraft(electionId: string, draftKey: string) {
  try {
    localStorage.removeItem(key(electionId, draftKey));
  } catch {
    /* ignore */
  }
}

/** Deterministic shuffle so the order is stable for a session (no jumping on Back). */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
