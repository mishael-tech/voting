// Pure helpers shared by server and browser. No Node imports here.

/** 31 characters: no 0, O, 1, I, L. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_BODY_LENGTH = 6;

const BODY_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_BODY_LENGTH}}$`);
const PREFIX_RE = /^[A-Z]{1,4}$/;

function clean(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Turns messy input ("lm-7k4 q9x", "7K4Q9X", " LM7K4Q9X ") into the stored form
 * ("LM7K4Q9X"). Returns null when it cannot be a valid code.
 */
export function normalizeCode(input: string, prefix: string): string | null {
  let s = clean(input);
  if (s.length === CODE_BODY_LENGTH) s = prefix + s;
  if (s.startsWith(prefix)) {
    // Current prefix: the rest must be exactly one body ("LM7K4Q9" is incomplete, not prefix "L").
    if (s.length !== prefix.length + CODE_BODY_LENGTH) return null;
  } else if (s.length < 2 + CODE_BODY_LENGTH) {
    // Codes from an older prefix are accepted only in full (2+ letter prefix).
    return null;
  }
  const p = s.slice(0, -CODE_BODY_LENGTH);
  const body = s.slice(-CODE_BODY_LENGTH);
  if (!PREFIX_RE.test(p) || !BODY_RE.test(body)) return null;
  return p + body;
}

/** "LM7K4Q9X" → "LM-7K4-Q9X" */
export function formatCode(code: string): string {
  const p = code.slice(0, -CODE_BODY_LENGTH);
  const b = code.slice(-CODE_BODY_LENGTH);
  return `${p}-${b.slice(0, 3)}-${b.slice(3)}`;
}

/** Formats partial input while the voter types: "lm7k" → "LM-7K". */
export function formatCodeInput(raw: string, prefix: string): string {
  let s = clean(raw);
  if (!s) return "";
  if (!s.startsWith(prefix)) {
    // Still typing the prefix ("L"), so leave it alone.
    if (prefix.startsWith(s)) return s;
    s = prefix + s;
  }
  const body = s.slice(prefix.length, prefix.length + CODE_BODY_LENGTH);
  let out = prefix;
  if (body.length > 0) out += "-" + body.slice(0, 3);
  if (body.length > 3) out += "-" + body.slice(3);
  return out;
}

export function codeLink(appUrl: string, code: string): string {
  return `${appUrl.replace(/\/$/, "")}/vote?c=${code}`;
}
