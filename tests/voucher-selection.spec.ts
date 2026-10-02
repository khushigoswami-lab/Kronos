import { expect, test } from "@playwright/test";

const syntheticAdmin = {
  email: process.env.BNI_VOUCHER_TEST_EMAIL || "bni-voucher-selection@example.test",
  password: process.env.BNI_VOUCHER_TEST_PASSWORD || "",
};

async function signInAsSyntheticAdmin(page: import("@playwright/test").Page) {
  if (!syntheticAdmin.password) {
    throw new Error("BNI_VOUCHER_TEST_PASSWORD is required for the real browser login.");
  }
  await page.goto("/login");
  await page.getByLabel("Email").fill(syntheticAdmin.email);
  await page.getByRole("textbox", { name: "Password" }).fill(syntheticAdmin.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/admin/vouchers");
  await expect(page.getByRole("heading", { name: /voucher management/i })).toBeVisible();
}

test("B04 scope controls select once, persist after save/reopen, and retain state on validation failure", async ({ page }, testInfo) => {
  const pageErrors: Error[] = [];
  page.on("pageerror", (error) => pageErrors.push(error));

  await signInAsSyntheticAdmin(page);
  const browserCode = testInfo.project.name === "voucher-chromium" ? "CHROME" : "FIREFOX";
  const code = `SYNTH_V_${browserCode}_${Date.now().toString().slice(-6)}`;

  await page.getByRole("button", { name: /^create voucher$/i }).click();
  await page.getByLabel(/voucher code/i).fill(code);
  await page.getByRole("tab", { name: /module & chapter/i }).click();

  const scopeRules = page.getByRole("tabpanel", { name: /module & chapter/i });
  const trafficLights = scopeRules.getByRole("checkbox", { name: "Traffic Lights" });
  const kronos = scopeRules.getByRole("checkbox", { name: "Kronos", exact: true });
  const kronosLabel = scopeRules.getByText("Kronos", { exact: true });
  const kronosTestLabel = scopeRules.getByText("Kronos Test", { exact: true });

  await trafficLights.click();
  await expect(trafficLights).toBeChecked();
  await trafficLights.click();
  await expect(trafficLights).not.toBeChecked();
  await scopeRules.locator('label[for="voucher-module-traffic-lights"]').click();
  await expect(trafficLights).toBeChecked();
  await trafficLights.press("Space");
  await expect(trafficLights).not.toBeChecked();
  await scopeRules.locator('label[for="voucher-module-traffic-lights"]').click();
  await expect(trafficLights).toBeChecked();

  await kronos.click();
  await expect(kronos).toBeChecked();
  await kronos.click();
  await expect(kronos).not.toBeChecked();
  await kronosLabel.click();
  await expect(kronos).toBeChecked();
  await kronos.press("Space");
  await expect(kronos).not.toBeChecked();
  await kronosLabel.click();
  await expect(kronos).toBeChecked();

  await scopeRules.locator('label[for="voucher-module-ppt"]').click();
  await kronosTestLabel.click();
  await page.getByRole("button", { name: /create voucher with rules/i }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  const savedRow = page.locator("tr", { hasText: code });
  await savedRow.getByRole("button", { name: /edit rules/i }).click();
  await page.getByRole("tab", { name: /module & chapter/i }).click();
  await expect(scopeRules.getByRole("checkbox", { name: "Traffic Lights" })).toBeChecked();
  await expect(scopeRules.getByRole("checkbox", { name: "Presentation Suite" })).toBeChecked();
  await expect(scopeRules.getByRole("checkbox", { name: "Kronos", exact: true })).toBeChecked();
  await expect(scopeRules.getByRole("checkbox", { name: "Kronos Test" })).toBeChecked();
  await page.getByRole("button", { name: "Cancel" }).click();

  await page.getByRole("button", { name: /^create voucher$/i }).click();
  await page.getByLabel(/voucher code/i).fill(code);
  await page.getByRole("tab", { name: /module & chapter/i }).click();
  await scopeRules.locator('label[for="voucher-module-traffic-lights"]').click();
  await scopeRules.getByText("Kronos", { exact: true }).click();
  await page.getByRole("button", { name: /create voucher with rules/i }).click();
  await expect(page.getByRole("alert")).toContainText(`Voucher code "${code}" already exists`);
  await expect(scopeRules.getByRole("checkbox", { name: "Traffic Lights" })).toBeChecked();
  await expect(scopeRules.getByRole("checkbox", { name: "Kronos", exact: true })).toBeChecked();
  expect(pageErrors).toEqual([]);
});
