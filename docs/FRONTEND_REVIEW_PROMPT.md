# Frontend UI/UX Comprehensive Review Prompt

Use this prompt with Claude Code or any AI agent to systematically review and improve the BNI Traffic Lights Report Tracker frontend.

---

## Prompt

```
You are a senior frontend developer and UI/UX specialist. Your task is to comprehensively review and improve the BNI Traffic Lights Report Tracker application's frontend.

## Project Context

This is a Next.js 14 application using:
- React with TypeScript
- Tailwind CSS for styling
- shadcn/ui component library
- Recharts for data visualization
- Playwright for testing

The app has two user types:
1. **Chapter Admin** - Manages a single BNI chapter, views member performance
2. **Super Admin** - Manages multiple chapters, users, and system settings

## Design Direction: Modern SaaS

Target the Linear/Notion aesthetic:
- Clean but with personality
- Subtle gradients and micro-interactions
- Purposeful use of color (traffic lights should pop, UI should recede)
- Tight, intentional spacing
- Professional yet approachable

---

## PHASE 1: Screenshot Capture

First, capture screenshots of ALL pages using Playwright tests. Due to different behavior between Chapter Admin and Super Admin pages, we use two separate test files.

### Test Credentials

- **Chapter Admin**: kronos@bni-tlr.com / Kronos@123
- **Super Admin**: admin@bni-tlr.com / Admin@123

### Important Notes

**Super Admin pages have background polling/websockets** that prevent them from reaching "networkidle" state. The solution:
- Chapter Admin tests use `waitForLoadState("networkidle")` - works fine
- Super Admin tests use `waitForLoadState("domcontentloaded")` with fixed timeouts

### Test File 1: tests/ui-review-screenshots.spec.ts (Chapter Admin)

```typescript
import { test, expect, Page } from "@playwright/test";

test.setTimeout(180000);

const SCREENSHOT_DIR = "test-results/ui-review";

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
```

### Test File 2: tests/super-admin-screenshots.spec.ts (Super Admin)

**Note:** Super Admin pages require `domcontentloaded` instead of `networkidle` due to background polling.

```typescript
import { test, expect, Page } from "@playwright/test";

test.setTimeout(120000);

const SCREENSHOT_DIR = "test-results/ui-review";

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
```

### Optional: Additional Test Files

You can add these test files from the Chapter Admin test suite if needed:

```typescript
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
```

### Running the Tests

**Option 1: Run both test suites together (recommended)**
```bash
npx playwright test tests/ui-review-screenshots.spec.ts tests/super-admin-screenshots.spec.ts --grep "Chapter Admin|Super Admin" --project=chromium --reporter=list
```

**Option 2: Run separately**
```bash
# Chapter Admin pages only (9 tests, ~4 minutes)
npx playwright test tests/ui-review-screenshots.spec.ts --grep "Chapter Admin" --project=chromium --reporter=list

# Super Admin pages only (6 tests, ~2 minutes)
npx playwright test tests/super-admin-screenshots.spec.ts --project=chromium --reporter=list
```

**Option 3: Test login only (verify credentials work)**
```bash
# Chapter Admin login
npx playwright test tests/login-chapter-admin.spec.ts --project=chromium

# Super Admin login
npx playwright test tests/login-super-admin.spec.ts --project=chromium
```

### Expected Results

- **Chapter Admin**: 9 tests, ~24 screenshots (desktop, mobile, tablet, dark mode variants)
- **Super Admin**: 6 tests, ~16 screenshots (desktop, mobile, tablet, dark mode variants)
- **Total**: 40 screenshots in `test-results/ui-review/` directory

### Troubleshooting

**Problem: Super Admin tests timeout waiting for networkidle**
- **Solution**: Super Admin pages have background polling/websockets. Use `domcontentloaded` instead of `networkidle` (already implemented in super-admin-screenshots.spec.ts)

**Problem: Login credentials not working**
- **Solution**: Verify you're using the correct credentials:
  - Chapter Admin: kronos@bni-tlr.com / Kronos@123
  - Super Admin: admin@bni-tlr.com / Admin@123
- **Test separately**: Run login tests first to verify credentials work

**Problem: Tests fail with "Page did not navigate"**
- **Solution**: Ensure dev server is running on the correct port
- **Check**: The login functions expect pages to redirect after successful login

**Problem: Screenshots directory is empty or has fewer than 40 images**
- **Solution**: Run both test files together or separately
- **Verify**: Check that both test files are being executed

---

## COMPLETED WORK (Previous Session)

This section documents UI/UX improvements already completed. Use this as reference for patterns and to avoid duplicating work.

### Dark Mode Implementation ✅

**Feature**: Simple theme toggle that defaults to system preference

**Implementation**: [src/components/layout/ThemeToggle.tsx](src/components/layout/ThemeToggle.tsx)
- Changed from dropdown menu (Light/Dark/System options) to simple toggle button
- Defaults to system preference via `ThemeProvider` with `defaultTheme="system"`
- Clicking toggles between light ↔ dark based on `resolvedTheme`
- Shows sun icon in light mode, moon icon in dark mode
- Includes proper accessibility attributes (`aria-label`, `sr-only` text)
- **Location**: Top-right corner of header on ALL pages, next to UserMenu
- **Behavior**: Instantly toggles between light and dark themes with smooth transition

**Files Modified**:
- [src/components/layout/ThemeToggle.tsx](src/components/layout/ThemeToggle.tsx) - Complete rewrite to toggle button
- [src/app/providers.tsx](src/app/providers.tsx) - ThemeProvider configured with system default
- [src/app/layout.tsx](src/app/layout.tsx) - Added `suppressHydrationWarning` to html tag
- [src/components/layout/Header.tsx](src/components/layout/Header.tsx) - Integrated ThemeToggle (line 34, top-right)

**How to Verify**:
```bash
# Check screenshots - theme toggle should be visible in top-right corner
ls test-results/ui-review/*-dark.png  # Should have 4 dark mode screenshots

# Run dark mode screenshot tests
npx playwright test tests/ui-review-screenshots.spec.ts tests/super-admin-screenshots.spec.ts --grep "Chapter Admin|Super Admin" --project=chromium
```

### Pages Reviewed and Fixed ✅

**Total**: 15 pages, 106 issues fixed

#### Chapter Admin Pages (9 pages, 75 issues)
1. **Traffic Lights** (10 fixes) - Spacing, icons, transitions
2. **Evolution** (4 fixes) - Spacing consistency
3. **Summary** (11 fixes) - Card spacing, icon accessibility
4. **Members** (8 fixes) - Table spacing, button transitions
5. **Member Detail** (15 fixes) - Comprehensive spacing and accessibility
6. **Settings** (6 fixes) - Form spacing, button states
7. **Upload** (3 fixes) - Spacing optimization
8. **Data Entry** (5 fixes) - Icon accessibility, spacing
9. **Scoring System** (5 fixes) - Icon accessibility, spacing

#### Super Admin Pages (5 pages, 77 issues)
1. **Admin Dashboard** (3 fixes) - Spacing consistency
2. **Admin Analytics** (5 fixes) - Chart spacing, accessibility
3. **Admin Chapters** (7 fixes) - Table and form spacing
4. **Admin Users** (9 fixes) - Icon accessibility, button states
5. **Admin Settings** (15 fixes) - Comprehensive form improvements

#### Auth & Additional Pages (4 pages, 16 issues)
1. **Login** (3 fixes) - Spacing, icon accessibility, transitions
2. **Data Entry** (5 fixes) - Already counted in Chapter Admin
3. **Upload** (3 fixes) - Already counted in Chapter Admin
4. **Scoring System** (5 fixes) - Already counted in Chapter Admin

### Design Patterns Established ✅

These patterns were applied consistently across all pages:

#### Spacing Scale
```tsx
// Card padding
<Card className="p-3 sm:p-4">           // Changed from p-6

// Grid gaps
<div className="grid gap-3">             // Changed from gap-6

// Section spacing
<div className="space-y-4">              // Changed from space-y-6/space-y-8

// Page margins
<div className="mb-4">                   // Changed from mb-6
```

#### Icon Accessibility
```tsx
// Decorative icons (all visual-only icons)
<Icon className="h-4 w-4" aria-hidden="true" />

// Icon-only buttons (functional)
<Button aria-label="Reset password for John Doe">
  <Key className="h-4 w-4" aria-hidden="true" />
</Button>
```

#### Transition Timing
```tsx
// Fast interactions (hovers, button states)
className="transition-colors duration-150"

// Medium interactions (modals, dropdowns)
className="transition-all duration-200 ease-in-out"

// Slow interactions (page transitions)
className="transition-all duration-300 ease-in-out"
```

#### Button Hierarchy
```tsx
// Primary actions
<Button className="transition-colors duration-150">Save</Button>

// Secondary actions
<Button variant="outline" className="transition-colors duration-150">Cancel</Button>

// Icon-only actions
<Button variant="ghost" size="sm" aria-label="Action description">
  <Icon className="h-4 w-4" aria-hidden="true" />
</Button>
```

### Common Fixes Applied ✅

1. **Spacing Optimization**: Reduced excessive padding and gaps
   - `p-6` → `p-3` or `p-4`
   - `gap-6` → `gap-3` or `gap-4`
   - `space-y-6` → `space-y-4`
   - `mb-6` → `mb-4`

2. **Icon Accessibility**: Added `aria-hidden="true"` to all decorative icons
   - AlertCircle, Loader2, CheckCircle, XCircle, etc.
   - Added `aria-label` to icon-only buttons

3. **Transition Consistency**: Standardized animation durations
   - Button hovers: `duration-150`
   - Form interactions: `duration-200`
   - Modal animations: `duration-300`

4. **Dark Mode Support**: Added dark mode classes where needed
   - Background: `dark:bg-gray-900`
   - Borders: `dark:border-gray-800`
   - Text: `dark:text-gray-100`

### Files Modified Summary ✅

#### Layout Components
- [src/components/layout/ThemeToggle.tsx](src/components/layout/ThemeToggle.tsx) - Complete rewrite
- [src/components/layout/Header.tsx](src/components/layout/Header.tsx) - Added ThemeToggle
- [src/app/providers.tsx](src/app/providers.tsx) - ThemeProvider configuration
- [src/app/layout.tsx](src/app/layout.tsx) - Added suppressHydrationWarning

#### Chapter Admin Pages
- [src/app/(dashboard)/traffic-lights/page.tsx](src/app/(dashboard)/traffic-lights/page.tsx)
- [src/app/(dashboard)/evolution/page.tsx](src/app/(dashboard)/evolution/page.tsx)
- [src/app/(dashboard)/summary/page.tsx](src/app/(dashboard)/summary/page.tsx)
- [src/app/(dashboard)/members/page.tsx](src/app/(dashboard)/members/page.tsx)
- [src/app/(dashboard)/members/[id]/page.tsx](src/app/(dashboard)/members/[id]/page.tsx)
- [src/app/(dashboard)/settings/page.tsx](src/app/(dashboard)/settings/page.tsx)
- [src/app/(dashboard)/upload/page.tsx](src/app/(dashboard)/upload/page.tsx)
- [src/app/(dashboard)/data-entry/page.tsx](src/app/(dashboard)/data-entry/page.tsx)
- [src/app/(dashboard)/scoring-system/page.tsx](src/app/(dashboard)/scoring-system/page.tsx)

#### Super Admin Pages
- [src/app/admin/page.tsx](src/app/admin/page.tsx)
- [src/app/admin/analytics/page.tsx](src/app/admin/analytics/page.tsx)
- [src/app/admin/chapters/page.tsx](src/app/admin/chapters/page.tsx)
- [src/app/admin/users/page.tsx](src/app/admin/users/page.tsx)
- [src/app/admin/settings/page.tsx](src/app/admin/settings/page.tsx)

#### Auth Pages
- [src/components/forms/LoginForm.tsx](src/components/forms/LoginForm.tsx)

#### Test Files Created
- [tests/login-chapter-admin.spec.ts](tests/login-chapter-admin.spec.ts) - Chapter Admin login verification
- [tests/login-super-admin.spec.ts](tests/login-super-admin.spec.ts) - Super Admin login verification
- [tests/super-admin-screenshots.spec.ts](tests/super-admin-screenshots.spec.ts) - Super Admin screenshot tests

### Next Steps

When continuing this review:

1. **Verify all changes** by running screenshot tests
   ```bash
   npx playwright test tests/ui-review-screenshots.spec.ts tests/super-admin-screenshots.spec.ts --grep "Chapter Admin|Super Admin" --project=chromium
   ```

2. **Review screenshots** against checklists in Phase 2 (especially H and I)
   - Check theme toggle appears in top-right corner on ALL screenshots
   - Verify 4 dark mode screenshots exist: Traffic Lights, Evolution, Summary, Admin Dashboard
   - Ensure dark mode has proper contrast and readable text

3. **Test dark mode manually**
   - Click theme toggle on every page
   - Verify smooth transition between light and dark
   - Check all components render correctly in dark mode
   - Ensure system preference is detected on first load

4. **Verify theme toggle accessibility**
   - Keyboard navigation: Tab to theme toggle, press Enter to toggle
   - Screen reader: Announces "Switch to dark mode" / "Switch to light mode"
   - Visual: Sun/moon icons animate smoothly with `transition-transform`

5. **Check for any remaining issues** in components not yet reviewed
6. **Verify accessibility** with screen readers and keyboard navigation

---

## PHASE 2: Review Each Screenshot

For EACH screenshot, analyze against these criteria:

**Important**: On every screenshot, verify:
- ✅ Theme toggle button is visible in top-right corner (sun/moon icon)
- ✅ Theme toggle is positioned next to user menu
- ✅ Dark mode screenshots show proper contrast and readability
- ✅ Header background uses `dark:bg-gray-900` in dark mode screenshots

### A. Spacing & Layout Checklist

| Check | Good | Bad |
|-------|------|-----|
| Card padding | `p-3` or `p-4` | `p-6` or larger |
| Grid gaps | `gap-3` or `gap-4` | `gap-6` or larger |
| Section spacing | `space-y-4` or `space-y-6` | `space-y-8` or larger |
| Page margins | Consistent `px-4 md:px-6` | Inconsistent or too large |
| Component density | Information visible without scrolling | Excessive whitespace |

### B. Visual Hierarchy Checklist

| Check | Good | Bad |
|-------|------|-----|
| Primary action | Clearly identifiable, solid color | Blends with secondary |
| Secondary action | Outline or ghost variant | Same weight as primary |
| Page title | `text-2xl font-bold` | Inconsistent sizing |
| Section headers | `text-lg font-semibold` | Same as body text |
| Body text | `text-sm` or `text-base` | Too small or too large |
| Muted text | `text-muted-foreground` | Pure black or invisible |

### C. Color Usage Checklist

| Check | Good | Bad |
|-------|------|-----|
| Traffic light colors | Vibrant, immediately recognizable | Muted or confusing |
| Background | Neutral (`bg-background`) | Competing with data |
| Borders | Subtle (`border-border`) | Heavy or distracting |
| Hover states | Subtle background change | No feedback or jarring |
| Focus states | Clear ring (`ring-2`) | Missing or invisible |

### D. Component Consistency Checklist

| Check | Good | Bad |
|-------|------|-----|
| Buttons | Same size/style for same purpose | Random sizing |
| Cards | Consistent border-radius, shadow | Mixed styles |
| Tables | Aligned headers, consistent row height | Misaligned, varying |
| Forms | Consistent input styling | Different styles per page |
| Icons | Same size within context | Random sizing |

### E. Responsive Design Checklist

| Check | Good | Bad |
|-------|------|-----|
| Mobile layout | Stacks appropriately | Horizontal overflow |
| Touch targets | Min 44x44px | Too small to tap |
| Text truncation | Ellipsis with tooltip | Text overflow or cut |
| Table scrolling | Horizontal scroll on mobile | Broken layout |

### F. Accessibility Checklist

| Check | Good | Bad |
|-------|------|-----|
| Color contrast | 4.5:1 for normal text, 3:1 for large | Below WCAG AA |
| Color independence | Info conveyed by shape/text too | Color only |
| ARIA labels | Present on all interactive elements | Missing or generic ("button") |
| Keyboard navigation | All elements focusable in order | Skip links missing, trapped focus |
| Focus indicators | Visible on all focusable elements | Hidden or removed |
| Screen reader | Logical heading order (h1-h2-h3) | Skipped levels or no headings |
| Alt text | Descriptive for images/icons | Missing or "image" |
| Form labels | Associated with inputs via `for`/`id` | Placeholder-only labels |

### G. Animation & Transitions Checklist

| Check | Good | Bad |
|-------|------|-----|
| Hover transitions | 150ms ease-out | Instant or >300ms |
| Modal open/close | 200ms ease-in-out | Jarring or laggy |
| Page transitions | 200-300ms ease-in-out | None or >500ms |
| Loading spinners | Smooth, 1s linear loop | Choppy or too fast |
| Micro-interactions | Subtle, purposeful | Distracting or missing |
| Reduced motion | Respects `prefers-reduced-motion` | Ignores preference |

### H. Dark Mode & Theme Toggle Checklist

| Check | Good | Bad |
|-------|------|-----|
| Theme toggle location | Top-right header, always visible | Hidden or inconsistent |
| Theme toggle icon | Sun in light, moon in dark | Generic or confusing icons |
| Default theme | System preference detected | Hardcoded to light/dark |
| Theme toggle behavior | Single click toggles light ↔ dark | Requires multiple clicks or dropdown |
| Transition smoothness | Instant theme switch with `transition-colors` on elements | Jarring flash or no transition |
| Dark mode backgrounds | `dark:bg-gray-900` for main, `dark:bg-gray-800` for cards | Pure black or inconsistent |
| Dark mode text | `dark:text-gray-100` for primary text | White (#fff) or too low contrast |
| Dark mode borders | `dark:border-gray-800` or `dark:border-gray-700` | Same as light mode or invisible |
| Component dark classes | All components support dark mode | Only some pages dark-ready |
| Screenshot coverage | Dark mode screenshots captured (4 minimum) | Only light mode screenshots |
| Accessibility in dark | WCAG contrast maintained in both themes | Poor contrast in dark mode |

### I. Header & Navigation Checklist

| Check | Good | Bad |
|-------|------|-----|
| Theme toggle visible | Always in top-right corner | Missing on some pages |
| Theme toggle functional | Works on all pages | Breaks on certain routes |
| Header consistency | Same height/layout on all pages | Different per page |
| User menu position | Right side, next to theme toggle | Inconsistent placement |
| Mobile menu button | Shows only on mobile (`lg:hidden`) | Always visible or missing |
| Header dark mode | `dark:bg-gray-900`, `dark:border-gray-800` | No dark mode support |
| Z-index layering | Header below modals, above content | Wrong stacking order |

---

## PHASE 3: Common Anti-Patterns to Fix

### NEVER DO:

1. **Excessive Padding**
   ```tsx
   // BAD
   <CardContent className="p-6">

   // GOOD
   <CardContent className="p-3 sm:p-4">
   ```

2. **Inconsistent Text Colors**
   ```tsx
   // BAD
   <span className="text-gray-500">
   <span className="text-slate-400">

   // GOOD - use semantic classes
   <span className="text-muted-foreground">
   ```

3. **Magic Number Spacing**
   ```tsx
   // BAD
   <div className="mt-[23px] mb-[17px]">

   // GOOD - use Tailwind scale
   <div className="mt-6 mb-4">
   ```

4. **Competing Visual Weight**
   ```tsx
   // BAD - multiple bold elements
   <div className="font-bold text-lg">Title</div>
   <div className="font-bold">Subtitle</div>

   // GOOD - clear hierarchy
   <div className="font-bold text-lg">Title</div>
   <div className="text-muted-foreground">Subtitle</div>
   ```

5. **Over-decorated Cards**
   ```tsx
   // BAD
   <Card className="shadow-xl border-2 rounded-2xl">

   // GOOD
   <Card className="shadow-sm">
   ```

6. **Inconsistent Icon Sizing**
   ```tsx
   // BAD
   <User className="h-5 w-5" />
   <Settings className="h-6 w-6" />
   <Bell className="h-4 w-4" />

   // GOOD - consistent in context
   <User className="h-4 w-4" />
   <Settings className="h-4 w-4" />
   <Bell className="h-4 w-4" />
   ```

7. **Loading States That Jump**
   ```tsx
   // BAD - skeleton different size than content
   <Skeleton className="h-20 w-full" />
   // ...renders as...
   <Card className="h-32">

   // GOOD - match dimensions
   <Skeleton className="h-24 w-full" />
   // ...renders as...
   <Card className="h-24">
   ```

8. **Missing Focus States**
   ```tsx
   // BAD - removed focus ring
   <Button className="focus:outline-none">

   // GOOD - visible focus
   <Button className="focus:ring-2 focus:ring-ring focus:ring-offset-2">
   ```

9. **Color-Only Information**
   ```tsx
   // BAD - status only conveyed by color
   <div className="bg-red-500" />

   // GOOD - color + text/icon
   <div className="bg-red-500 flex items-center gap-1">
     <XCircle className="h-3 w-3" />
     <span>Failed</span>
   </div>
   ```

10. **Inaccessible Modals**
    ```tsx
    // BAD - no focus trap, no escape key
    <div className="modal">

    // GOOD - use Dialog from shadcn/radix
    <Dialog>
      <DialogContent>
    ```

11. **Missing or Broken Dark Mode**
    ```tsx
    // BAD - no dark mode classes
    <div className="bg-white text-gray-900">

    // BAD - pure black background (too harsh)
    <div className="dark:bg-black dark:text-white">

    // BAD - inconsistent dark mode support
    <Card className="bg-white">  {/* some components */}
    <Card className="bg-white dark:bg-gray-800">  {/* other components */}

    // GOOD - consistent dark mode pattern
    <div className="bg-background text-foreground">
    <Card className="bg-card dark:bg-gray-800">
    <div className="border-border dark:border-gray-700">

    // GOOD - Header with dark mode
    <header className="bg-white dark:bg-gray-900 border-b dark:border-gray-800 transition-colors">
    ```

12. **Theme Toggle Issues**
    ```tsx
    // BAD - dropdown menu for theme selection
    <Select>
      <option>Light</option>
      <option>Dark</option>
      <option>System</option>
    </Select>

    // BAD - hidden or inconsistent placement
    <Button className="hidden md:block">Toggle Theme</Button>

    // GOOD - simple toggle in consistent location
    <Button
      variant="ghost"
      size="icon"
      onClick={toggleTheme}
      className="transition-colors duration-150"
      aria-label="Switch to dark mode"
    >
      <Sun className="dark:hidden" />
      <Moon className="hidden dark:block" />
    </Button>
    ```

---

## PHASE 4: Best Practices to Apply

### ALWAYS DO:

1. **Semantic Color Classes**
   ```tsx
   // Traffic light colors - make them POP
   const colors = {
     green: "bg-green-500 text-white",
     yellow: "bg-yellow-400 text-yellow-900",
     orange: "bg-orange-500 text-white",
     red: "bg-red-500 text-white",
     grey: "bg-gray-300 text-gray-600",
   };
   ```

2. **Consistent Card Pattern**
   ```tsx
   <Card>
     <CardHeader className="pb-2">
       <CardTitle className="text-base font-medium">Title</CardTitle>
     </CardHeader>
     <CardContent className="pt-0">
       {/* Content */}
     </CardContent>
   </Card>
   ```

3. **Responsive Grid Pattern**
   ```tsx
   // Stats cards - 2 on mobile, 3 on tablet, 6 on desktop
   <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
   ```

4. **Button Hierarchy**
   ```tsx
   // Primary action
   <Button>Save Changes</Button>

   // Secondary action
   <Button variant="outline">Cancel</Button>

   // Tertiary/icon action
   <Button variant="ghost" size="icon">
     <RefreshCw className="h-4 w-4" />
   </Button>
   ```

5. **Table Best Practices**
   ```tsx
   <Table>
     <TableHeader>
       <TableRow className="hover:bg-transparent">
         <TableHead className="font-medium">Name</TableHead>
       </TableRow>
     </TableHeader>
     <TableBody>
       <TableRow className="cursor-pointer hover:bg-muted/50">
         <TableCell className="py-2">{name}</TableCell>
       </TableRow>
     </TableBody>
   </Table>
   ```

6. **Loading Skeleton Pattern**
   ```tsx
   function CardSkeleton() {
     return (
       <Card>
         <CardContent className="p-4">
           <Skeleton className="h-4 w-24 mb-2" />
           <Skeleton className="h-8 w-16" />
         </CardContent>
       </Card>
     );
   }
   ```

7. **Empty State Pattern**
   ```tsx
   <Card>
     <CardContent className="py-12 text-center">
       <FileX className="h-12 w-12 mx-auto text-muted-foreground/50 mb-4" />
       <p className="text-muted-foreground">No data available</p>
       <Button variant="outline" size="sm" className="mt-4">
         Upload Data
       </Button>
     </CardContent>
   </Card>
   ```

8. **Number Formatting**
   ```tsx
   // Large numbers with commas
   {value.toLocaleString()}

   // Currency
   {new Intl.NumberFormat('en-IN', {
     style: 'currency',
     currency: 'INR'
   }).format(value)}

   // Percentages
   {`${value.toFixed(1)}%`}
   ```

9. **Consistent Animation Tokens**
   ```tsx
   // Define in tailwind.config.js or as CSS variables
   const transitions = {
     fast: "transition-all duration-150 ease-out",      // Hovers, toggles
     normal: "transition-all duration-200 ease-in-out", // Modals, dropdowns
     slow: "transition-all duration-300 ease-in-out",   // Page transitions
   };

   // Usage
   <Button className="transition-all duration-150 ease-out hover:bg-primary/90">
   ```

10. **Accessible Traffic Lights**
    ```tsx
    // Include both color AND text/icon for accessibility
    function TrafficLightBadge({ status }: { status: string }) {
      const config = {
        green: { bg: "bg-green-500", label: "On Track", icon: CheckCircle },
        yellow: { bg: "bg-yellow-400 text-yellow-900", label: "Caution", icon: AlertCircle },
        red: { bg: "bg-red-500", label: "At Risk", icon: XCircle },
      };

      const { bg, label, icon: Icon } = config[status];

      return (
        <span className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium ${bg}`}>
          <Icon className="h-3 w-3" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
    }
    ```

11. **Dark Mode Implementation**
    ```tsx
    // Setup ThemeProvider (in app/providers.tsx)
    <ThemeProvider
      attribute="class"
      defaultTheme="system"  // Detects system preference
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </ThemeProvider>

    // Theme Toggle Component Pattern
    export function ThemeToggle() {
      const { resolvedTheme, setTheme } = useTheme();
      const [mounted, setMounted] = useState(false);

      useEffect(() => setMounted(true), []);

      if (!mounted) return <Button variant="ghost" size="icon" disabled><Sun /></Button>;

      return (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
        >
          <Sun className="dark:hidden" aria-hidden="true" />
          <Moon className="hidden dark:block" aria-hidden="true" />
        </Button>
      );
    }

    // Component Dark Mode Classes
    <Card className="bg-white dark:bg-gray-800 border-border dark:border-gray-700">
      <CardHeader className="pb-2">
        <CardTitle className="text-foreground dark:text-gray-100">Title</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-muted-foreground dark:text-gray-400">Description</p>
      </CardContent>
    </Card>

    // Header with Dark Mode - THEME TOGGLE LOCATION
    // File: src/components/layout/Header.tsx
    // Location: Top-right corner, next to UserMenu
    <header className="h-16 bg-white dark:bg-gray-900 border-b dark:border-gray-800
                       flex items-center justify-between px-4 lg:px-6 transition-colors">
      <div className="flex items-center gap-4">
        {/* Left: Mobile menu button + Page title */}
      </div>
      <div className="flex items-center gap-2">
        <ThemeToggle />   {/* <-- Always visible here */}
        <UserMenu />
      </div>
    </header>
    ```

**Theme Toggle Verification Checklist:**
- [ ] Toggle button visible in top-right corner on ALL pages
- [ ] Sun icon shows in light mode, moon icon in dark mode
- [ ] Single click toggles between light ↔ dark
- [ ] System preference detected on first load
- [ ] Smooth icon animation with `transition-transform`
- [ ] Accessible: `aria-label` updates based on current theme
- [ ] Works on mobile (not hidden)

---

## PHASE 5: Page-Specific Guidelines

### Traffic Lights Page
- Summary cards should be compact (single row on desktop)
- Table should dominate the view
- Color badges must be instantly scannable
- Pagination at bottom, not intrusive
- Ensure color badges have text labels for accessibility

### Evolution Page
- Grid cells should be tight (minimal padding)
- Color coding must match traffic lights exactly
- Month headers should be abbreviated (Jan, Feb, etc.)
- Sticky first column for member names
- Include legend explaining color meanings

### Summary Page
- Charts should have adequate height (280-320px)
- Stats row should never wrap on desktop
- Lists should show 5-7 items max with "View All"
- Trend indicators consistent (up arrow green, down arrow red, right arrow gray)
- Chart tooltips should be accessible

### Members List
- Compact table rows
- Key info visible without expanding
- Quick actions (view, edit) aligned right
- Search/filter prominent
- Keyboard navigation through rows

### Settings Pages
- Tab navigation clear and accessible
- Form labels above inputs
- Save button sticky at bottom on mobile
- Success/error feedback immediate
- Form validation inline and accessible

### Admin Pages
- Dashboard shows system health at glance
- Chapter/User lists paginated with search
- Edit forms in modals or slide-overs
- Destructive actions require confirmation
- Role-based UI elements clearly distinguished

---

## PHASE 6: Implementation Approach

For each issue found:

1. **Read the file** using the Read tool
2. **Identify specific lines** that need changes
3. **Make surgical edits** using the Edit tool
4. **Verify visually** by running Playwright screenshots again

### Priority Order:
1. Fix accessibility issues (highest impact for users)
2. Fix spacing issues (highest visual impact, lowest effort)
3. Fix color inconsistencies
4. Fix component patterns
5. Add missing states (loading, empty, error)
6. Polish micro-interactions

---

## PHASE 7: Verification

After making changes, run:

```bash
# Capture new screenshots (both Chapter Admin and Super Admin)
npx playwright test tests/ui-review-screenshots.spec.ts tests/super-admin-screenshots.spec.ts --grep "Chapter Admin|Super Admin" --project=chromium --reporter=list

# Or run separately
npx playwright test tests/ui-review-screenshots.spec.ts --grep "Chapter Admin" --project=chromium
npx playwright test tests/super-admin-screenshots.spec.ts --project=chromium

# Compare before/after (requires pixelmatch)
npm install -D pixelmatch pngjs
node scripts/compare-screenshots.js
```

### Screenshot Comparison Script

Create `scripts/compare-screenshots.js`:

```javascript
const fs = require("fs");
const path = require("path");
const { PNG } = require("pngjs");
const pixelmatch = require("pixelmatch");

const BEFORE_DIR = "test-results/ui-review-before";
const AFTER_DIR = "test-results/ui-review";
const DIFF_DIR = "test-results/ui-review-diff";

// Ensure diff directory exists
if (!fs.existsSync(DIFF_DIR)) {
  fs.mkdirSync(DIFF_DIR, { recursive: true });
}

const afterFiles = fs.readdirSync(AFTER_DIR).filter((f) => f.endsWith(".png"));

let totalDiffs = 0;

for (const file of afterFiles) {
  const beforePath = path.join(BEFORE_DIR, file);
  const afterPath = path.join(AFTER_DIR, file);
  const diffPath = path.join(DIFF_DIR, file);

  if (!fs.existsSync(beforePath)) {
    console.log(`New file: ${file}`);
    continue;
  }

  const before = PNG.sync.read(fs.readFileSync(beforePath));
  const after = PNG.sync.read(fs.readFileSync(afterPath));

  // Handle size differences
  const width = Math.max(before.width, after.width);
  const height = Math.max(before.height, after.height);
  const diff = new PNG({ width, height });

  const numDiffPixels = pixelmatch(
    before.data,
    after.data,
    diff.data,
    Math.min(before.width, after.width),
    Math.min(before.height, after.height),
    { threshold: 0.1 }
  );

  if (numDiffPixels > 0) {
    fs.writeFileSync(diffPath, PNG.sync.write(diff));
    const percent = ((numDiffPixels / (width * height)) * 100).toFixed(2);
    console.log(`${file}: ${numDiffPixels} pixels (${percent}%) changed`);
    totalDiffs++;
  } else {
    console.log(`${file}: No changes`);
  }
}

console.log(`\nSummary: ${totalDiffs}/${afterFiles.length} files changed`);
```

### Verification Checklist

- [ ] All screenshots captured (40 total: 24 Chapter Admin + 16 Super Admin)
  - [ ] Chapter Admin: 9 pages with desktop/mobile/tablet/dark variants
  - [ ] Super Admin: 6 pages with desktop/mobile/tablet/dark variants
- [ ] Login tests pass for both user types
- [ ] Performance metrics logged and within targets
- [ ] Each screenshot reviewed against checklist
- [ ] Accessibility issues fixed (contrast, labels, keyboard nav)
- [ ] All critical issues (spacing, color, hierarchy) fixed
- [ ] Verification screenshots show improvement
- [ ] No functionality regressions
- [ ] Dark mode works correctly
- [ ] Mobile/tablet layouts work correctly
- [ ] **Theme Toggle Verification**
  - [ ] Toggle button visible in top-right corner on ALL page screenshots
  - [ ] Sun icon shows in light mode screenshots
  - [ ] Moon icon shows in dark mode screenshots
  - [ ] Dark mode screenshots (4 total) have proper contrast
  - [ ] Header dark mode: `dark:bg-gray-900`, `dark:border-gray-800`

---

## PHASE 8: Performance Targets

### Quantitative Goals

| Metric | Target | Measurement |
|--------|--------|-------------|
| First Contentful Paint | < 1.5s | Playwright metrics |
| Largest Contentful Paint | < 2.5s | Lighthouse |
| Time to Interactive | < 3.5s | Lighthouse |
| Cumulative Layout Shift | < 0.1 | Lighthouse |
| Bundle size (JS) | < 200kb gzipped | Build output |
| Key data visible | No scroll needed | Visual check |
| Common task clicks | 3 clicks or less | Manual check |

### Performance Audit Script

```bash
# Run Lighthouse audit
npx lighthouse http://localhost:3000/traffic-lights \
  --output=json \
  --output-path=./test-results/lighthouse-traffic-lights.json \
  --chrome-flags="--headless"
```

---

## Files to Review

### Chapter Admin Pages:
- src/app/(dashboard)/traffic-lights/page.tsx
- src/app/(dashboard)/evolution/page.tsx
- src/app/(dashboard)/summary/page.tsx
- src/app/(dashboard)/members/page.tsx
- src/app/(dashboard)/members/[id]/page.tsx
- src/app/(dashboard)/scoring-system/page.tsx
- src/app/(dashboard)/upload/page.tsx
- src/app/(dashboard)/data-entry/page.tsx
- src/app/(dashboard)/settings/page.tsx

### Super Admin Pages:
- src/app/admin/page.tsx
- src/app/admin/chapters/page.tsx
- src/app/admin/chapters/[id]/page.tsx
- src/app/admin/users/page.tsx
- src/app/admin/analytics/page.tsx
- src/app/admin/settings/page.tsx

### Shared Components:
- src/components/dashboard/SummaryCards.tsx
- src/components/dashboard/StatCard.tsx
- src/components/dashboard/ColorStatCard.tsx
- src/components/dashboard/TrafficLightsTable.tsx
- src/components/dashboard/EvolutionGrid.tsx
- src/components/dashboard/ScoreCell.tsx
- src/components/dashboard/ColorBadge.tsx
- src/components/ui/*.tsx (shadcn components)

### Layout Components:
- src/app/(dashboard)/layout.tsx
- src/app/admin/layout.tsx
- src/components/layout/Sidebar.tsx
- src/components/layout/Header.tsx

---

## Output Format

For each page reviewed, provide:

```markdown
## [Page Name] - [Screenshot File]

### Issues Found:
1. [Issue description] - [Severity: Critical/Major/Minor]
2. [Issue description] - [Severity: Critical/Major/Minor]

### Accessibility Issues:
1. [Issue description] - [WCAG criterion]

### Fixes Applied:
1. [File:line] - [Change made]
2. [File:line] - [Change made]

### Before/After:
- Before: [description of old state]
- After: [description of new state]

### Performance Notes:
- FCP: [X]ms
- Load: [X]ms
```

---

## Success Criteria

The review is complete when:
- [ ] All 40 screenshots captured (24 Chapter Admin + 16 Super Admin)
  - [ ] Desktop, mobile, tablet, and dark mode variants included
  - [ ] Both login tests pass (Chapter Admin and Super Admin)
- [ ] Each screenshot reviewed against all checklists (A through I)
- [ ] All critical accessibility issues fixed
- [ ] All critical issues (spacing, color, hierarchy) fixed
- [ ] Performance metrics meet targets
- [ ] Verification screenshots show improvement
- [ ] Diff comparison shows intentional changes only
- [ ] No functionality regressions
- [ ] Mobile and dark mode verified
- [ ] **Theme Toggle Complete**
  - [ ] Visible in top-right corner on all pages
  - [ ] Defaults to system preference
  - [ ] Single click toggles light ↔ dark
  - [ ] Proper accessibility (aria-label, keyboard nav)
```

---

## Quick Reference Card

### Spacing Scale
| Use Case | Class |
|----------|-------|
| Card padding | `p-3` or `p-4` |
| Grid gap | `gap-3` |
| Section gap | `space-y-4` |
| Inline gap | `gap-2` |

### Typography Scale
| Use Case | Class |
|----------|-------|
| Page title | `text-2xl font-bold` |
| Section title | `text-lg font-semibold` |
| Card title | `text-base font-medium` |
| Body | `text-sm` |
| Caption | `text-xs text-muted-foreground` |

### Color Tokens
| Use Case | Class |
|----------|-------|
| Primary text | `text-foreground` |
| Secondary text | `text-muted-foreground` |
| Background | `bg-background` |
| Card | `bg-card` |
| Border | `border-border` |
| Accent | `bg-primary text-primary-foreground` |

### Traffic Light Colors
| Status | Background | Text |
|--------|------------|------|
| Green | `bg-green-500` | `text-white` |
| Yellow | `bg-yellow-400` | `text-yellow-900` |
| Orange | `bg-orange-500` | `text-white` |
| Red | `bg-red-500` | `text-white` |
| Grey | `bg-gray-300` | `text-gray-600` |

### Dark Mode Classes
| Element | Light | Dark |
|---------|-------|------|
| Main BG | `bg-white` | `dark:bg-gray-900` |
| Card BG | `bg-card` | `dark:bg-gray-800` |
| Text | `text-gray-900` | `dark:text-gray-100` |
| Muted text | `text-gray-600` | `dark:text-gray-400` |
| Border | `border-gray-200` | `dark:border-gray-800` |
| Header | `bg-white` | `dark:bg-gray-900` |

### Theme Toggle Location
| Property | Value |
|----------|-------|
| File | `src/components/layout/Header.tsx` |
| Position | Top-right corner, next to UserMenu |
| Default | System preference (auto-detect) |
| Behavior | Single click toggles light ↔ dark |
| Icons | Sun (light mode) / Moon (dark mode) |
| Accessibility | `aria-label="Switch to [light/dark] mode"` |

### Shadow Scale
| Use Case | Class |
|----------|-------|
| Cards | `shadow-sm` |
| Dropdowns | `shadow-md` |
| Modals | `shadow-lg` |
| Tooltips | `shadow` |

### Border Radius Scale
| Use Case | Class |
|----------|-------|
| Buttons | `rounded-md` |
| Cards | `rounded-lg` |
| Badges | `rounded-full` |
| Inputs | `rounded-md` |
| Modals | `rounded-lg` |

### Z-Index Layers
| Layer | Class | Value |
|-------|-------|-------|
| Dropdowns | `z-50` | 50 |
| Sticky headers | `z-40` | 40 |
| Modals | `z-50` | 50 |
| Toasts | `z-[100]` | 100 |
| Tooltips | `z-50` | 50 |

### Animation Durations
| Animation | Duration | Easing | Usage |
|-----------|----------|--------|-------|
| Hover | 150ms | ease-out | Buttons, links |
| Toggle | 150ms | ease-out | Switches, checkboxes |
| Dropdown | 200ms | ease-in-out | Menus, selects |
| Modal | 200ms | ease-in-out | Dialogs, sheets |
| Page | 300ms | ease-in-out | Route transitions |
| Skeleton | 1500ms | ease-in-out | Loading pulses |

### Transition Classes
```tsx
// Quick interactions
className="transition-colors duration-150 ease-out"

// Standard transitions
className="transition-all duration-200 ease-in-out"

// Enter/exit animations
className="data-[state=open]:animate-in data-[state=closed]:animate-out"
```
