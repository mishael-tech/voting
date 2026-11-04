import { expect, test, type Page } from "@playwright/test";
import { E2E_OWNER } from "./e2e-env";

async function login(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(E2E_OWNER.email);
  await page.getByLabel("Password").fill(E2E_OWNER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
}

test("admin creates a category with nominees, then removes it", async ({ page }) => {
  await login(page);
  await page.getByRole("link", { name: "Categories" }).first().click();
  await expect(page.getByRole("heading", { name: "Categories", level: 1 })).toBeVisible();

  await page.getByLabel("Title").first().fill("E2E Category");
  await page.getByRole("button", { name: "Add category" }).click();

  // The new category opens automatically.
  const section = page.getByRole("region", { name: "Nominees in E2E Category" });
  await expect(section).toBeVisible();
  await section.getByRole("button", { name: "Bulk add" }).click();
  await section.getByLabel("Paste names, one per line").fill("Alpha Test\nBeta Test");
  await section.getByRole("button", { name: "Add all" }).click();
  await expect(section.getByText("Alpha Test")).toBeVisible();
  await expect(section.getByText("Beta Test")).toBeVisible();

  // Clean up so the voter test sees the 12 seeded categories.
  await page.getByRole("button", { name: "Delete category" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete category" }).click();
  await expect(page.getByRole("button", { name: /E2E Category/ })).toHaveCount(0);
});

test("admin generates a batch and the printable page renders", async ({ page, context }) => {
  await login(page);
  await page.getByRole("link", { name: "Codes" }).first().click();
  await page.getByLabel("Batch label").fill("E2E batch");
  await page.getByLabel("How many codes").fill("25");
  await page.getByRole("button", { name: "Generate codes" }).click();
  await expect(page.getByText("“E2E batch” is ready")).toBeVisible();

  const [print] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("link", { name: "Print slips" }).first().click(),
  ]);
  await print.waitForLoadState();
  await expect(print.locator(".slip")).toHaveCount(25);
  await expect(print.locator(".sheet")).toHaveCount(2); // 21 per A4 page
  await expect(print.locator(".slip svg").first()).toBeVisible();
  await expect(print.locator(".slip .code").first()).toHaveText(/^LM-[2-9A-Z]{3}-[2-9A-Z]{3}$/);
});
