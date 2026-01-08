import { test, expect, Page } from "@playwright/test";

test.setTimeout(180000);

const SCREENSHOT_DIR = "screenshots/chapter-admin";

// Viewport configurations
const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  tablet: { width: 768, height: 1024 },
  mobile: { width: 375, height: 812 },
};

async function screenshot(page: Page, name: string, options?: { viewports?: boolean }) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500); // Allow animations to settle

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
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/${name}-mobile.png`,
      fullPage: true,
    });
    console.log(`Captured: ${name}-mobile`);

    // Tablet
    await page.setViewportSize(VIEWPORTS.tablet);
    await page.waitForTimeout(500);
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

async function loginAsChapterAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "kronos@bni-tlr.com");
  await page.fill("#password", "Kronos@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(traffic-lights|dashboard)/, { timeout: 15000 });
}

async function loginAsSuperAdmin(page: Page) {
  await page.goto("/login");
  await page.fill("#email", "admin@bni-tlr.com");
  await page.fill("#password", "Admin@123");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(traffic-lights|dashboard)/, { timeout: 15000 });
}

test.describe("UI Review - Chapter Admin Views", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsChapterAdmin(page);
  });

  test("01 - Traffic Lights Page", async ({ page }) => {
    await page.goto("/traffic-lights");
    await screenshot(page, "01-chapter-traffic-lights", { viewports: true });
    await screenshotDarkMode(page, "01-chapter-traffic-lights");

    // Capture with a row expanded/clicked if applicable
    const firstRow = page.locator("table tbody tr").first();
    if (await firstRow.isVisible()) {
      await firstRow.click();
      await page.waitForTimeout(500);
      await screenshot(page, "01b-chapter-traffic-lights-modal");
      await page.keyboard.press("Escape");
    }
  });

  test("02 - Evolution Page", async ({ page }) => {
    await page.goto("/evolution");
    await screenshot(page, "02-chapter-evolution", { viewports: true });
    await screenshotDarkMode(page, "02-chapter-evolution");
  });

  test("03 - Summary Page", async ({ page }) => {
    await page.goto("/summary");
    await screenshot(page, "03-chapter-summary", { viewports: true });
    await screenshotDarkMode(page, "03-chapter-summary");
  });

  test("04 - Members List", async ({ page }) => {
    await page.goto("/members");
    await screenshot(page, "04-chapter-members-list", { viewports: true });
  });

  test("05 - Member Detail", async ({ page }) => {
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    const viewBtn = page.locator("table tbody tr").first().locator("button").first();
    if (await viewBtn.isVisible()) {
      await viewBtn.click();
      await page.waitForTimeout(2000);
      await screenshot(page, "05-chapter-member-detail", { viewports: true });
    }
  });

  test("06 - Scoring System", async ({ page }) => {
    await page.goto("/scoring-system");
    await screenshot(page, "06-chapter-scoring-system");
  });

  test("07 - Upload Data", async ({ page }) => {
    await page.goto("/upload");
    await screenshot(page, "07-chapter-upload-data");

    // Capture drag-over state if dropzone exists
    const dropzone = page.locator("[data-dropzone], .dropzone, [class*='drop']").first();
    if (await dropzone.isVisible()) {
      await dropzone.hover();
      await screenshot(page, "07b-chapter-upload-hover");
    }
  });

  test("08 - Data Entry", async ({ page }) => {
    await page.goto("/data-entry");
    await screenshot(page, "08-chapter-data-entry");

    // Capture form validation state
    const submitBtn = page.locator('button[type="submit"]').first();
    if (await submitBtn.isVisible()) {
      await submitBtn.click();
      await page.waitForTimeout(500);
      await screenshot(page, "08b-chapter-data-entry-validation");
    }
  });

  test("09 - Settings", async ({ page }) => {
    await page.goto("/settings");
    await screenshot(page, "09a-chapter-settings-profile");

    // Capture all settings tabs
    const tabs = ["Chapter", "Notifications", "Security"];
    for (const tab of tabs) {
      const tabBtn = page.getByRole("tab", { name: tab });
      if (await tabBtn.isVisible()) {
        await tabBtn.click();
        await page.waitForTimeout(500);
        await screenshot(page, `09-chapter-settings-${tab.toLowerCase()}`);
      }
    }
  });
});

test.describe("UI Review - Super Admin Views", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsSuperAdmin(page);
  });

  test("10 - Admin Dashboard", async ({ page }) => {
    await page.goto("/admin");
    await screenshot(page, "10-admin-dashboard", { viewports: true });
    await screenshotDarkMode(page, "10-admin-dashboard");
  });

  test("11 - Chapters Management", async ({ page }) => {
    await page.goto("/admin/chapters");
    await screenshot(page, "11-admin-chapters-list", { viewports: true });
  });

  test("12 - Chapter Detail/Edit", async ({ page }) => {
    await page.goto("/admin/chapters");
    await page.waitForLoadState("networkidle");
    const viewBtn = page.locator("table tbody tr").first().locator("button").first();
    if (await viewBtn.isVisible()) {
      await viewBtn.click();
      await page.waitForTimeout(2000);
      await screenshot(page, "12-admin-chapter-detail");
    }
  });

  test("13 - Users Management", async ({ page }) => {
    await page.goto("/admin/users");
    await screenshot(page, "13-admin-users-list", { viewports: true });
  });

  test("14 - Analytics", async ({ page }) => {
    await page.goto("/admin/analytics");
    await screenshot(page, "14-admin-analytics", { viewports: true });
    await screenshotDarkMode(page, "14-admin-analytics");
  });

  test("15 - Admin Settings", async ({ page }) => {
    await page.goto("/admin/settings");
    await screenshot(page, "15-admin-settings");
  });
});

test.describe("UI Review - Auth & Error Pages", () => {
  test("16 - Login Page", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto("/login");
    await screenshot(page, "16-login-page", { viewports: true });
    await screenshotDarkMode(page, "16-login-page");

    // Capture validation state
    await page.click('button[type="submit"]');
    await page.waitForTimeout(500);
    await screenshot(page, "16b-login-validation");

    // Capture error state (wrong credentials)
    await page.fill("#email", "wrong@email.com");
    await page.fill("#password", "wrongpassword");
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1500);
    await screenshot(page, "16c-login-error");
  });

  test("17 - 404 Page", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto("/non-existent-page-xyz");
    await screenshot(page, "17-404-page", { viewports: true });
  });
});

test.describe("UI Review - Interactive States", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsChapterAdmin(page);
  });

  test("18 - Dropdown States", async ({ page }) => {
    await page.goto("/traffic-lights");
    await page.waitForLoadState("networkidle");

    // Find and open any dropdown/select
    const dropdown = page.locator('[role="combobox"], select, [data-dropdown]').first();
    if (await dropdown.isVisible()) {
      await dropdown.click();
      await page.waitForTimeout(300);
      await screenshot(page, "18-dropdown-open");
      await page.keyboard.press("Escape");
    }
  });

  test("19 - Toast/Notification States", async ({ page }) => {
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");

    // Trigger a save action to show toast
    const saveBtn = page.locator('button:has-text("Save"), button:has-text("Update")').first();
    if (await saveBtn.isVisible()) {
      await saveBtn.click();
      await page.waitForTimeout(1000);
      await screenshot(page, "19-toast-notification");
    }
  });

  test("20 - Confirmation Dialog", async ({ page }) => {
    await page.goto("/members");
    await page.waitForLoadState("networkidle");

    // Look for delete button or similar destructive action
    const deleteBtn = page.locator('button:has-text("Delete"), button[aria-label*="delete"]').first();
    if (await deleteBtn.isVisible()) {
      await deleteBtn.click();
      await page.waitForTimeout(500);
      await screenshot(page, "20-confirmation-dialog");
      await page.keyboard.press("Escape");
    }
  });
});

test.describe("UI Review - Error States", () => {
  test("21 - API Error State", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);

    // Intercept API calls to simulate errors
    await page.route("**/api/**", (route) => {
      route.fulfill({
        status: 500,
        body: JSON.stringify({ error: "Internal Server Error" }),
      });
    });

    await loginAsChapterAdmin(page);
    await page.goto("/traffic-lights");
    await page.waitForTimeout(2000);
    await screenshot(page, "21-api-error-state");
  });

  test("22 - Empty State", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);

    // Intercept API to return empty data
    await page.route("**/api/**/members**", (route) => {
      route.fulfill({
        status: 200,
        body: JSON.stringify({ data: [], total: 0 }),
      });
    });

    await loginAsChapterAdmin(page);
    await page.goto("/members");
    await page.waitForTimeout(2000);
    await screenshot(page, "22-empty-state");
  });

  test("23 - Loading State", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);

    // Delay API response to capture loading
    await page.route("**/api/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 5000));
      route.continue();
    });

    await loginAsChapterAdmin(page);
    await page.goto("/traffic-lights");
    await page.waitForTimeout(1000); // Capture during load
    await screenshot(page, "23-loading-state");
  });
});

test.describe("UI Review - Performance Metrics", () => {
  test("24 - Capture Performance Metrics", async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await loginAsChapterAdmin(page);

    const pages = [
      { url: "/traffic-lights", name: "traffic-lights" },
      { url: "/evolution", name: "evolution" },
      { url: "/summary", name: "summary" },
      { url: "/members", name: "members" },
    ];

    const metrics: Record<string, unknown>[] = [];

    for (const p of pages) {
      await page.goto(p.url);
      await page.waitForLoadState("networkidle");

      const timing = await page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        const paint = performance.getEntriesByType("paint");
        const fcp = paint.find((e) => e.name === "first-contentful-paint");

        return {
          domContentLoaded: nav.domContentLoadedEventEnd - nav.startTime,
          load: nav.loadEventEnd - nav.startTime,
          firstContentfulPaint: fcp?.startTime || 0,
          domInteractive: nav.domInteractive - nav.startTime,
        };
      });

      metrics.push({ page: p.name, ...timing });
      console.log(`${p.name}: FCP=${timing.firstContentfulPaint.toFixed(0)}ms, Load=${timing.load.toFixed(0)}ms`);
    }

    // Write metrics to file
    const fs = require("fs");
    fs.writeFileSync(
      `${SCREENSHOT_DIR}/performance-metrics.json`,
      JSON.stringify(metrics, null, 2)
    );
  });
});
