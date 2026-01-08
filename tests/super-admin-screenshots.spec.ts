import { test, expect, Page } from "@playwright/test";

test.setTimeout(120000);

const SCREENSHOT_DIR = "screenshots/super-admin";

// Viewport configurations
const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 375, height: 812 },
};

async function screenshot(page: Page, name: string, options?: { viewports?: boolean }) {
  // Don't wait for networkidle - Super Admin pages have background polling
  await page.waitForLoadState("domcontentloaded", { timeout: 15000 });
  await page.waitForTimeout(3000); // Allow content to render and animations to settle

  // Default desktop screenshot
  await page.screenshot({
    path: `${SCREENSHOT_DIR}/${name}.png`,
    fullPage: true,
  });
  console.log(`Captured: ${name}`);

  // Capture additional viewports if requested
  if (options?.viewports) {
    // Mobile
    await page.setViewportSize(VIEWPORTS.mobile);
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/${name}-mobile.png`,
      fullPage: true,
    });
    console.log(`Captured: ${name}-mobile`);

    // Tablet
    await page.setViewportSize(VIEWPORTS.tablet);
    await page.waitForTimeout(1000);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/${name}-tablet.png`,
      fullPage: true,
    });
    console.log(`Captured: ${name}-tablet`);

    // Reset to desktop
    await page.setViewportSize(VIEWPORTS.desktop);
  }
}

async function screenshotDarkMode(page: Page, name: string) {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(500);
  await page.screenshot({
    path: `${SCREENSHOT_DIR}/${name}-dark.png`,
    fullPage: true,
  });
  console.log(`Captured: ${name}-dark`);
  await page.emulateMedia({ colorScheme: "light" });
}

async function loginAsSuperAdmin(page: Page) {
  console.log("Logging in as Super Admin...");
  await page.goto("/login");
  await page.fill("#email", "admin@bni-tlr.com");
  await page.fill("#password", "Admin@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(traffic-lights|dashboard|admin)/, { timeout: 30000 });
  console.log("Super Admin logged in successfully");
}

test.describe("Super Admin - Page Screenshots", () => {
  test("10 - Admin Dashboard", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsSuperAdmin(page);

    console.log("Navigating to /admin...");
    await page.goto("/admin");
    await screenshot(page, "10-admin-dashboard", { viewports: true });
    await screenshotDarkMode(page, "10-admin-dashboard");
  });

  test("11 - Chapters Management", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsSuperAdmin(page);

    console.log("Navigating to /admin/chapters...");
    await page.goto("/admin/chapters");
    await screenshot(page, "11-admin-chapters-list", { viewports: true });
  });

  test("12 - Chapter Detail/Edit", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsSuperAdmin(page);

    console.log("Navigating to /admin/chapters...");
    await page.goto("/admin/chapters");
    await page.waitForLoadState("domcontentloaded");
    await page.waitForTimeout(2000);

    // Click the first chapter's view/edit button
    const viewBtn = page.locator("table tbody tr").first().locator("button").first();
    if (await viewBtn.isVisible()) {
      await viewBtn.click();
      await page.waitForTimeout(3000);
      await screenshot(page, "12-admin-chapter-detail");
    }
  });

  test("13 - Users Management", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsSuperAdmin(page);

    console.log("Navigating to /admin/users...");
    await page.goto("/admin/users");
    await screenshot(page, "13-admin-users-list", { viewports: true });
  });

  test("14 - Analytics", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsSuperAdmin(page);

    console.log("Navigating to /admin/analytics...");
    await page.goto("/admin/analytics");
    await screenshot(page, "14-admin-analytics", { viewports: true });
    await screenshotDarkMode(page, "14-admin-analytics");
  });

  test("15 - Admin Settings", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsSuperAdmin(page);

    console.log("Navigating to /admin/settings...");
    await page.goto("/admin/settings");
    await screenshot(page, "15-admin-settings");
  });
});
