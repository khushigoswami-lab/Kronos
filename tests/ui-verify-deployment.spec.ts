import { test } from "@playwright/test";

test.setTimeout(60000);

async function loginAsSuperAdmin(page: any) {
  await page.goto("https://kronos.letsdoitsmartly.com/login");
  await page.fill('input[name="email"]', "admin@bni-tlr.com");
  await page.fill('input[name="password"]', "Admin123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("UI Verification - Deployment", () => {
  test("Verify new UI layout after deployment", async ({ page }) => {
    await loginAsSuperAdmin(page);

    // Traffic Lights page - verify sidebar footer and header
    await page.goto("https://kronos.letsdoitsmartly.com/traffic-lights");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: "test-results/deployment-verification/01-traffic-lights-new-ui.png",
      fullPage: true,
    });

    // Settings page - verify layout
    await page.goto("https://kronos.letsdoitsmartly.com/settings");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: "test-results/deployment-verification/02-settings-new-ui.png",
      fullPage: true,
    });

    // Members page - verify layout
    await page.goto("https://kronos.letsdoitsmartly.com/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: "test-results/deployment-verification/03-members-new-ui.png",
      fullPage: true,
    });

    console.log("✅ Screenshots captured successfully!");
  });
});
