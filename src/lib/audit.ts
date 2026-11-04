import { getDb, schema } from "./db";

export type AuditAction =
  | "login"
  | "batch.generated"
  | "codes.voided"
  | "codes.exported"
  | "settings.changed"
  | "voting.paused"
  | "voting.resumed"
  | "voting.closed"
  | "results.viewed"
  | "results.exported"
  | "tie.resolved"
  | "admin.created"
  | "admin.removed"
  | "admin.password_reset";

export async function audit(
  adminId: string | null,
  action: AuditAction,
  details: Record<string, unknown> = {},
) {
  await getDb().insert(schema.auditLog).values({ adminId, action, details });
}
