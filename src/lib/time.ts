// Everything is stored in UTC and shown in Africa/Lagos (WAT, UTC+1, no DST).
export const TZ = "Africa/Lagos";
const WAT_OFFSET = "+01:00";

function parts(d: Date, opts: Intl.DateTimeFormatOptions) {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", { timeZone: TZ, ...opts }).formatToParts(d)) {
    out[p.type] = p.value;
  }
  return out;
}

function toDate(d: Date | string): Date {
  return typeof d === "string" ? new Date(d) : d;
}

/** "Fri 5 Dec, 11:59 PM" */
export function formatWAT(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const p = parts(toDate(d), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return `${p.weekday} ${p.day} ${p.month}, ${p.hour}:${p.minute} ${(p.dayPeriod ?? "").toUpperCase()}`;
}

/** "14:05" in WAT, for chart labels. */
export function formatWATTime(d: Date | string): string {
  const p = parts(toDate(d), { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}

/** Value for <input type="datetime-local">, in WAT. */
export function toWATInput(d: Date | string | null | undefined): string {
  if (!d) return "";
  const p = parts(toDate(d), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}

/** Reads a datetime-local value as WAT. Returns null for empty or invalid input. */
export function fromWATInput(v: string | null | undefined): Date | null {
  if (!v) return null;
  const d = new Date(`${v.length === 16 ? v + ":00" : v}${WAT_OFFSET}`);
  return Number.isNaN(d.getTime()) ? null : d;
}
