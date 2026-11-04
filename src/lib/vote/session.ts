import { createHash, randomBytes } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { env } from "../env";

export const VOTE_COOKIE = "lm_vote";
export const DEVICE_COOKIE = "lm_device";
const TTL_SEC = 2 * 60 * 60;

/**
 * Signed voter session. Holds the code ID (code mode) or device token (link mode).
 * The code is validated but NOT consumed until a successful submit.
 */
export type VoteSession = {
  e: string; // election id
  c?: string; // voter_codes.id (code mode)
  d?: string; // device token (link mode)
  p?: 1; // admin preview: never writes votes
  s: string; // shuffle seed, stable for the session
};

export async function signVoteSession(s: Omit<VoteSession, "s"> & { s?: string }): Promise<string> {
  const payload: VoteSession = { ...s, s: s.s ?? randomBytes(6).toString("base64url") };
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TTL_SEC}s`)
    .sign(env.voteSecret());
}

export async function verifyVoteSession(token: string | undefined): Promise<VoteSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, env.voteSecret(), { algorithms: ["HS256"] });
    if (typeof payload.e !== "string" || typeof payload.s !== "string") return null;
    return payload as unknown as VoteSession;
  } catch {
    return null;
  }
}

export async function readVoteSession(): Promise<VoteSession | null> {
  const jar = await cookies();
  return verifyVoteSession(jar.get(VOTE_COOKIE)?.value);
}

export const voteCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProd(),
  sameSite: "lax" as const,
  path: "/",
  maxAge: TTL_SEC,
});

export const deviceCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProd(),
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
});

/**
 * Key for the local draft. A one-way hash of the code ID (or device token) so the
 * code itself never sits in localStorage.
 */
export function draftKeyFor(s: VoteSession): string {
  const subject = s.c ?? s.d ?? (s.p ? "preview" : "anon");
  return createHash("sha256").update(`${s.e}:${subject}`).digest("hex").slice(0, 16);
}
