import { expect, test } from "@playwright/test";

test("keyboard review and publication retain configured templates", async ({ page }) => {
  await page.goto("/tests/fixtures/role-defaults-editor/");
  await expect(page.getByText("Version 1")).toBeVisible();
  await expect(page.getByLabel("Template 1 for president", { exact: true })).toHaveValue("sponsor_card");
  await expect(page.getByLabel("Template 1 for secratary-treasurer-report", { exact: true })).toHaveValue("title_only");
  await page.getByLabel("Enable President for future chapters").focus();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Review changes", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Disabled: President")).toBeVisible();
  await page.getByRole("button", { name: "Publish defaults", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Version 2 published for future chapters.");
  await expect(page.getByLabel("Template 1 for secratary-treasurer-report", { exact: true })).toHaveValue("title_only");
});

test("publication failure retains edited input and has no horizontal overflow", async ({ page }) => {
  await page.goto("/tests/fixtures/role-defaults-editor/?reject=1");
  const name = page.getByLabel("Role name for president", { exact: true });
  await name.fill("Reviewed President");
  await page.getByRole("button", { name: "Review changes", exact: true }).click();
  await page.getByRole("button", { name: "Publish defaults", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Defaults changed");
  await expect(name).toHaveValue("Reviewed President");
  const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width);
  await expect(page.getByText("Version 1")).toBeVisible();
});
