function required(name: string): string {
  const v = process.env[name];
  if (!v || v.length < 16) {
    throw new Error(`${name} must be set (16+ characters). See .env.example.`);
  }
  return v;
}

export const env = {
  voteSecret: () => new TextEncoder().encode(required("VOTE_SESSION_SECRET")),
  adminSecret: () => new TextEncoder().encode(required("ADMIN_SESSION_SECRET")),
  ipSalt: () => required("IP_HASH_SALT"),
  appUrl: () => (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  isProd: () => process.env.NODE_ENV === "production",
};
