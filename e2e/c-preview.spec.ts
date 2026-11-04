import { devices, expect, test, type Page } from "@playwright/test";
import { query } from "./db";
import { E2E_OWNER } from "./e2e-env";

async function login(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(E2E_OWNER.email);
  await page.getByLabel("Password").fill(E2E_OWNER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}

test("anyone with the shareable preview link can go through the ballot; nothing is saved", async ({ page, browser }) => {
  await login(page);
  await page.getByRole("button", { name: "Create & copy link" }).click();
  const link = (await page.locator("code", { hasText: "/vote?preview=" }).textContent())!.trim();
  expect(link).toMatch(/\/vote\?preview=[\w-]{16,}$/);

  const [before] = await query<{ n: string }>("select count(*)::text as n from ballots");

  // A committee member on their own phone: not signed in, no code.
  const guest = await browser.newContext({ ...devices["Pixel 5"] });
  const p = await guest.newPage();
  await p.goto(link);
  await p.getByRole("button", { name: "Start preview" }).click();
  await p.getByRole("button", { name: "Start", exact: true }).click();
  await expect(p.getByText("PREVIEW · nothing is saved")).toBeVisible();
  await p.locator("main li button[aria-pressed]").first().click();
  await p.getByRole("button", { name: "All categories" }).click();
  await p.getByRole("button", { name: "Review my picks" }).click();
  await p.getByRole("button", { name: "Submit my votes" }).click();
  await expect(p.getByRole("heading", { name: "Preview finished" })).toBeVisible();

  const [after] = await query<{ n: string }>("select count(*)::text as n from ballots");
  expect(after!.n).toBe(before!.n);

  // Replacing the link makes the old one stop working.
  await page.getByRole("button", { name: "Replace link" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Replace link" }).click();
  await expect(page.locator("code", { hasText: "/vote?preview=" })).not.toHaveText(link);
  const p2 = await guest.newPage();
  await p2.goto(link);
  await expect(p2.getByRole("heading", { name: "This preview link isn't active" })).toBeVisible();

  // The admin-only ?preview=1 link explains itself to people who aren't signed in.
  await p2.goto("/vote?preview=1");
  await expect(p2.getByText("This preview is for signed-in committee admins.")).toBeVisible();
  await guest.close();
});
