import { defineConfig, devices } from "@playwright/test";
import "dotenv/config";
import { e2eEnv } from "./e2e/e2e-env";

const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  // Specs share one seeded database and run in file order (a-admin before b-voter).
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    ...devices["Pixel 5"],
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Optional: reuse an already-installed Chromium instead of downloading one.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: "pixel-5", use: { ...devices["Pixel 5"] } }],
  webServer: {
    command: process.env.E2E_SKIP_BUILD ? `pnpm start -p ${PORT}` : `pnpm build && pnpm start -p ${PORT}`,
    // Not /api/health: the e2e database is created by globalSetup, which runs after the server starts.
    url: `http://localhost:${PORT}/admin/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
    env: e2eEnv(PORT),
  },
});
