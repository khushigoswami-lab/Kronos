import { test, expect, Page } from "@playwright/test";

test.setTimeout(300000); // 5 minutes timeout

// Helper function to login as Chapter Admin
async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

// Helper function to login as Super Admin
async function loginAsSuperAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "admin@bni-tlr.com");
  await page.fill("#password", "Admin@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
}

test.describe("Complete UI Review - Missing Pages", () => {

  test("1. Member Detail Page (Chapter Admin)", async ({ page }) => {
    await loginAsChapterAdmin(page);

    // Go to members page
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Click on first member's view button
    const viewButton = page.locator("table tbody tr").first().locator("button").first();
    if (await viewButton.isVisible()) {
      await viewButton.click();
      await page.waitForTimeout(2000);

      await page.screenshot({
        path: "test-results/ui-review/20-member-detail.png",
        fullPage: true,
      });
    }
  });

  test("2. Add Member Modal", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1000);

    // Click Add Member button
    await page.click("text=Add Member");
    await page.waitForTimeout(1000);

    await page.screenshot({
      path: "test-results/ui-review/21-add-member-modal.png",
      fullPage: true,
    });
  });

  test("3. Super Admin - Admin Dashboard", async ({ page }) => {
    await loginAsSuperAdmin(page);

    await page.goto("/admin");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/ui-review/30-admin-dashboard.png",
      fullPage: true,
    });
  });

  test("4. Super Admin - Chapters Management", async ({ page }) => {
    await loginAsSuperAdmin(page);

    await page.goto("/admin/chapters");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/ui-review/31-admin-chapters.png",
      fullPage: true,
    });
  });

  test("5. Super Admin - Edit Chapter Page", async ({ page }) => {
    await loginAsSuperAdmin(page);

    // First get the chapter ID from the chapters list
    await page.goto("/admin/chapters");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Click on first chapter (Kronos) to edit
    const editButton = page.locator("table tbody tr").first().locator("a, button").first();
    if (await editButton.isVisible()) {
      await editButton.click();
      await page.waitForTimeout(2000);

      await page.screenshot({
        path: "test-results/ui-review/32-admin-edit-chapter.png",
        fullPage: true,
      });
    } else {
      // Try direct URL with Kronos chapter
      await page.goto("/admin/chapters/kronos");
      await page.waitForTimeout(2000);
      await page.screenshot({
        path: "test-results/ui-review/32-admin-edit-chapter.png",
        fullPage: true,
      });
    }
  });

  test("6. Super Admin - Users Management", async ({ page }) => {
    await loginAsSuperAdmin(page);

    await page.goto("/admin/users");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/ui-review/33-admin-users.png",
      fullPage: true,
    });
  });

  test("7. Super Admin - Analytics", async ({ page }) => {
    await loginAsSuperAdmin(page);

    await page.goto("/admin/analytics");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/ui-review/34-admin-analytics.png",
      fullPage: true,
    });
  });

  test("8. Super Admin - Admin Settings", async ({ page }) => {
    await loginAsSuperAdmin(page);

    await page.goto("/admin/settings");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/ui-review/35-admin-settings.png",
      fullPage: true,
    });
  });

  test("9. Super Admin - Traffic Lights with Chapter Selector", async ({ page }) => {
    await loginAsSuperAdmin(page);

    await page.goto("/traffic-lights?startMonth=2025-07&endMonth=2025-12");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/ui-review/36-superadmin-traffic-lights.png",
      fullPage: true,
    });
  });

  test("10. 404 Page", async ({ page }) => {
    await loginAsChapterAdmin(page);

    await page.goto("/nonexistent-page-12345");
    await page.waitForTimeout(2000);

    await page.screenshot({
      path: "test-results/ui-review/40-404-page.png",
      fullPage: true,
    });
  });
});
