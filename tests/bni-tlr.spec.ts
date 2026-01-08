import { test, expect } from "@playwright/test";

test.describe("BNI TLR Application Tests", () => {
  test.describe("Public Pages", () => {
    test("homepage loads and shows sign in link", async ({ page }) => {
      await page.goto("/");
      await expect(page.locator("h1")).toContainText("BNI TLR Tracker");
      await expect(page.getByRole("link", { name: "Sign In" })).toBeVisible();
    });

    test("login page loads", async ({ page }) => {
      await page.goto("/login");
      await expect(page.locator("#email")).toBeVisible();
      await expect(page.locator("#password")).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
    });
  });

  test.describe("Authentication", () => {
    test("shows error for invalid credentials", async ({ page }) => {
      await page.goto("/login");
      await page.fill("#email", "invalid@test.com");
      await page.fill("#password", "wrongpassword");
      await page.click('button[type="submit"]');

      // Wait for error message
      await expect(page.locator("text=Invalid email or password")).toBeVisible({ timeout: 10000 });
    });

    test("successful login with admin credentials", async ({ page }) => {
      await page.goto("/login");
      await page.fill("#email", "admin@bni-tlr.com");
      await page.fill("#password", "Admin@123");
      await page.click('button[type="submit"]');

      // Should redirect to traffic-lights
      await expect(page).toHaveURL(/\/traffic-lights/, { timeout: 15000 });
    });
  });

  test.describe("Admin Dashboard (Authenticated)", () => {
    test.beforeEach(async ({ page }) => {
      // Login before each test
      await page.goto("/login");
      await page.fill("#email", "admin@bni-tlr.com");
      await page.fill("#password", "Admin@123");
      await page.click('button[type="submit"]');
      await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
    });

    test("admin page loads after login", async ({ page }) => {
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/admin/);
    });

    test("chapters page loads", async ({ page }) => {
      await page.goto("/admin/chapters");
      await expect(page).toHaveURL(/\/admin\/chapters/);
      await expect(page.getByRole("link", { name: "Chapters" })).toBeVisible({ timeout: 10000 });
    });

    test("users management page loads", async ({ page }) => {
      await page.goto("/admin/users");
      await expect(page.getByRole("heading", { name: "Users" })).toBeVisible({ timeout: 10000 });
    });

    test("settings page loads", async ({ page }) => {
      await page.goto("/admin/settings");
      await expect(page).toHaveURL(/\/admin\/settings/);
      await expect(page.getByRole("link", { name: "Settings", exact: true })).toBeVisible({ timeout: 10000 });
    });

    test("analytics page loads", async ({ page }) => {
      await page.goto("/admin/analytics");
      await expect(page.locator("text=Analytics")).toBeVisible({ timeout: 10000 });
    });
  });

  test.describe("Main Features (Authenticated)", () => {
    test.beforeEach(async ({ page }) => {
      await page.goto("/login");
      await page.fill("#email", "admin@bni-tlr.com");
      await page.fill("#password", "Admin@123");
      await page.click('button[type="submit"]');
      await page.waitForURL(/\/traffic-lights/, { timeout: 15000 });
    });

    test("traffic lights page loads", async ({ page }) => {
      await page.goto("/traffic-lights");
      await expect(page).toHaveURL(/\/traffic-lights/);
    });

    test("members page loads", async ({ page }) => {
      await page.goto("/members");
      await expect(page).toHaveURL(/\/members/);
    });

    test("data entry page loads", async ({ page }) => {
      await page.goto("/data-entry");
      await expect(page).toHaveURL(/\/data-entry/);
    });

    test("upload page loads", async ({ page }) => {
      await page.goto("/upload");
      await expect(page).toHaveURL(/\/upload/);
    });

    test("evolution page loads", async ({ page }) => {
      await page.goto("/evolution");
      await expect(page).toHaveURL(/\/evolution/);
    });

    test("summary page loads", async ({ page }) => {
      await page.goto("/summary");
      await expect(page).toHaveURL(/\/summary/);
    });

    test("scoring system page loads", async ({ page }) => {
      await page.goto("/scoring-system");
      await expect(page).toHaveURL(/\/scoring-system/);
    });

    test("settings page loads", async ({ page }) => {
      await page.goto("/settings");
      await expect(page).toHaveURL(/\/settings/);
    });
  });

  test.describe("API Endpoints", () => {
    test("chapters API responds with auth error", async ({ request }) => {
      const response = await request.get("/api/chapters");
      // API may return 401, 403, or 500 depending on auth middleware
      expect(response.status()).toBeGreaterThanOrEqual(400);
    });

    test("users API responds with auth error", async ({ request }) => {
      const response = await request.get("/api/users");
      expect(response.status()).toBeGreaterThanOrEqual(400);
    });

    test("scoring-rules API responds with auth error", async ({ request }) => {
      const response = await request.get("/api/scoring-rules");
      expect(response.status()).toBeGreaterThanOrEqual(400);
    });
  });
});
