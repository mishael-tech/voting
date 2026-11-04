import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { query } from "./db";

// The demo seed copies the official list, so the ballot has as many categories as the seed file.
const N = (JSON.parse(readFileSync("seed/nominees.seed.json", "utf8")) as { categories: unknown[] }).categories.length;

test("voter: code → every category with one skip → review → edit → submit → code can't be reused", async ({ page }) => {
  const [row] = await query<{ code: string }>(
    "select code from voter_codes where status = 'unused' order by created_at limit 1",
  );
  const code = row!.code;

  // Arrive from a slip QR: code is prefilled, one tap to continue.
  await page.goto(`/vote?c=${code}`);
  await expect(page.getByLabel("Enter your voting code")).toHaveValue(/^LM-/);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(`${N} categories`)).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();

  const heading = page.locator("main h1");
  for (let i = 0; i < N; i++) {
    await expect(page.getByText(`${i + 1} of ${N}`, { exact: true })).toBeVisible();
    const title = (await heading.textContent()) ?? "";
    if (i === 2) {
      await page.getByRole("button", { name: "Skip" }).click();
    } else {
      // Tap a nominee; the stepper auto-advances after ~400ms.
      await page.locator("main li button[aria-pressed]").first().click();
    }
    if (i < N - 1) await expect(heading).not.toHaveText(title);
  }

  await expect(page).toHaveURL(/\/vote\/review/);
  await expect(page.getByRole("heading", { name: "Review your picks" })).toBeVisible();
  await expect(page.getByText("Skipped")).toHaveCount(1);

  // Edit one choice: tap the first row, pick a different nominee.
  const firstRow = page.locator("main ul li button").first();
  const before = await firstRow.locator("span.font-bold").textContent();
  await firstRow.click();
  await expect(page).toHaveURL(/\/vote\/ballot\?cat=/);
  const cards = page.locator("main li button[aria-pressed]");
  const unselected = page.locator('main li button[aria-pressed="false"]').first();
  await expect(cards.first()).toBeVisible();
  await unselected.click();
  await expect(page.getByText(`2 of ${N}`, { exact: true })).toBeVisible(); // auto-advanced
  await page.getByRole("button", { name: "All categories" }).click();
  await page.getByRole("button", { name: "Review my picks" }).click();
  await expect(page).toHaveURL(/\/vote\/review/);
  await expect(page.locator("main ul li button").first().locator("span.font-bold")).not.toHaveText(before ?? "");

  await page.getByRole("button", { name: "Submit my votes" }).click();
  await expect(page).toHaveURL(/\/vote\/done/);
  await expect(page.getByRole("heading", { name: "Your votes are in!" })).toBeVisible();

  const [b] = await query<{ n: string }>("select count(*)::text as n from ballots");
  expect(b!.n).toBe("1");
  const [v] = await query<{ n: string }>("select count(*)::text as n from votes");
  expect(v!.n).toBe(String(N - 1));

  // Reusing the same code is refused.
  await page.goto(`/vote?c=${code}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("This code has already been used.")).toBeVisible();
});

test("an invalid code shows a friendly error", async ({ page }) => {
  await page.goto("/vote");
  await page.getByLabel("Enter your voting code").fill("LM-222-222");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code doesn't exist. Check for typos.")).toBeVisible();
});
