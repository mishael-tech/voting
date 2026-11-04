import postgres from "postgres";
import { e2eDatabaseUrl } from "./e2e-env";

export async function query<T extends Record<string, unknown>>(text: string): Promise<T[]> {
  const sql = postgres(e2eDatabaseUrl(), { max: 1, onnotice: () => {} });
  try {
    return (await sql.unsafe(text)) as unknown as T[];
  } finally {
    await sql.end();
  }
}
