import "dotenv/config";
import { testDatabaseUrl } from "./test-db-url";

// Point every test at the throwaway test database, never the dev one.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.DB_POOL_MAX = "30";
process.env.VOTE_SESSION_SECRET ??= "test-vote-secret-0123456789abcdef";
process.env.ADMIN_SESSION_SECRET ??= "test-admin-secret-0123456789abcdef";
process.env.IP_HASH_SALT ??= "test-ip-salt-0123456789abcdef";
