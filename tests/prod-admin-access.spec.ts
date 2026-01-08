import { test, expect } from "@playwright/test";

/**
 * Production Admin Access Test
 * Tests that Super Admin can login and access admin pages
 * Uses correct production credentials after password fix
 */

test.describe("Production Admin Access", () => {
  test("Super Admin should login and access admin pages", async ({ page }) => {
    console.log("=== Starting Production Admin Access Test ===");

    // Step 1: Navigate to login page
    console.log("1. Navigating to login page...");
    await page.goto("/login");
    await page.waitForLoadState("networkidle");

    // Verify we're on login page
    expect(page.url()).toContain("/login");
    console.log("✓ On login page:", page.url());

    // Step 2: Fill in Super Admin credentials
    console.log("\n2. Filling in Super Admin credentials...");
    await page.fill('input[type="email"]', "admin@bni-tlr.com");
    await page.fill('input[type="password"]', "Admin123!");
    console.log("✓ Credentials filled");

    // Step 3: Submit login form
    console.log("\n3. Submitting login form...");
    await page.click('button[type="submit"]');

    // Step 4: Wait for redirect after successful login
    console.log("\n4. Waiting for redirect after login...");
    try {
      await page.waitForURL(/\/(traffic-lights|admin|dashboard)/, {
        timeout: 15000,
      });
      console.log("✓ Redirected to:", page.url());
    } catch (error) {
      console.error("❌ Failed to redirect after login");
      console.error("Current URL:", page.url());
      const errorText = await page.textContent("body");
      console.error("Page content:", errorText?.substring(0, 500));
      throw error;
    }

    // Verify we're not on login page anymore
    expect(page.url()).not.toContain("/login");
    console.log("✓ Successfully logged in");

    // Step 5: Navigate to admin page
    console.log("\n5. Navigating to /admin page...");
    await page.goto("/admin");
    await page.waitForLoadState("networkidle");

    // Step 6: Verify we're on admin page (not redirected to login)
    console.log("\n6. Verifying admin page access...");
    const currentUrl = page.url();
    console.log("Current URL:", currentUrl);

    if (currentUrl.includes("/login")) {
      console.error("❌ FAILED: Redirected to login page!");
      console.error("This means session is not persisting or middleware is blocking");
      throw new Error("Admin page redirected to login");
    }

    expect(currentUrl).toContain("/admin");
    console.log("✓ Successfully accessed admin page");

    // Step 7: Try accessing admin users page
    console.log("\n7. Navigating to /admin/users page...");
    await page.goto("/admin/users");
    await page.waitForLoadState("networkidle");

    const usersPageUrl = page.url();
    console.log("Current URL:", usersPageUrl);

    if (usersPageUrl.includes("/login")) {
      console.error("❌ FAILED: Redirected to login on /admin/users");
      throw new Error("Admin users page redirected to login");
    }

    expect(usersPageUrl).toContain("/admin/users");
    console.log("✓ Successfully accessed admin users page");

    console.log("\n=== ✅ ALL TESTS PASSED ===");
    console.log("Super Admin can:");
    console.log("  - Login successfully");
    console.log("  - Access /admin page");
    console.log("  - Access /admin/users page");
    console.log("  - Session persists across pages");
  });

  test("Should see debug logs for admin access", async ({ page }) => {
    console.log("\n=== Testing with Debug Logging ===");

    // Login first
    await page.goto("/login");
    await page.fill('input[type="email"]', "admin@bni-tlr.com");
    await page.fill('input[type="password"]', "Admin123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/(traffic-lights|admin)/, { timeout: 15000 });

    console.log("✓ Logged in");
    console.log("\nNow check server logs with:");
    console.log("ssh bni@192.168.2.25 'docker logs bni-tlr-app-1 --tail 50 | grep \"AUTH DEBUG\"'");
    console.log("\nYou should see logs showing:");
    console.log("  - hasAuth: true");
    console.log("  - hasUser: true");
    console.log("  - isLoggedIn: true");
    console.log("  - userRole: SUPER_ADMIN");
  });
});
