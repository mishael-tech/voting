// Environment for the app under e2e test: its own database and known owner login.
export const E2E_OWNER = { email: "owner@example.com", password: "e2e-owner-password-1" };

export function e2eDatabaseUrl(): string {
  if (process.env.E2E_DATABASE_URL) return process.env.E2E_DATABASE_URL;
  const u = new URL(process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/voting");
  u.pathname = "/voting_e2e";
  return u.toString();
}

export function e2eEnv(port: number): Record<string, string> {
  return {
    DATABASE_URL: e2eDatabaseUrl(),
    VOTE_SESSION_SECRET: process.env.VOTE_SESSION_SECRET ?? "e2e-vote-secret-0123456789abcdef",
    ADMIN_SESSION_SECRET: process.env.ADMIN_SESSION_SECRET ?? "e2e-admin-secret-0123456789abcdef",
    IP_HASH_SALT: process.env.IP_HASH_SALT ?? "e2e-ip-salt-0123456789abcdef",
    ADMIN_EMAIL: E2E_OWNER.email,
    ADMIN_PASSWORD: E2E_OWNER.password,
    NEXT_PUBLIC_APP_URL: `http://localhost:${port}`,
    IMAGE_STORAGE_PROVIDER: "db",
  };
}
