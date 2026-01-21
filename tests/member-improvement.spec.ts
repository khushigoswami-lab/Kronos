import { test, expect } from "@playwright/test";

test.setTimeout(90000);

test.describe("Member Improvement Dashboard", () => {
  test("should display improvement opportunities correctly", async ({ page }) => {
    console.log("Starting member improvement test...");

    // Go to login page
    await page.goto("/login");
    console.log("Navigated to login page");

    // Fill in credentials
    await page.fill("#email", "admin@bni-tlr.com");
    await page.fill("#password", "Admin123!");
    console.log("Filled in credentials");

    // Click submit
    await page.click('button[type="submit"]');
    console.log("Clicked submit button");

    // Wait for navigation
    try {
      await page.waitForURL(/\/(traffic-lights|dashboard|admin)/, { timeout: 30000 });
      console.log("Logged in successfully, URL:", page.url());
    } catch (error) {
      console.log("Login may have failed, taking screenshot...");
      await page.screenshot({ path: "test-results/member-improvement-login-error.png", fullPage: true });
      throw error;
    }

    // Take screenshot after login
    await page.screenshot({ path: "test-results/member-improvement-01-after-login.png", fullPage: true });

    // Select a chapter first - click the chapter dropdown
    const chapterDropdown = page.locator('button:has-text("Select a chapter"), [role="combobox"]:has-text("Select")').first();
    if (await chapterDropdown.isVisible()) {
      await chapterDropdown.click();
      await page.waitForTimeout(500);

      // Click on Kronos chapter
      const kronosOption = page.locator('text=Kronos').first();
      if (await kronosOption.isVisible({ timeout: 3000 })) {
        await kronosOption.click();
        console.log("Selected Kronos chapter");
        await page.waitForTimeout(1000);
      }
    }

    await page.screenshot({ path: "test-results/member-improvement-01b-chapter-selected.png", fullPage: true });

    // Navigate to members page
    await page.goto("/members");
    await page.waitForLoadState("networkidle");
    console.log("Navigated to members page");

    await page.screenshot({ path: "test-results/member-improvement-02-members-list.png", fullPage: true });

    // Navigate to the specific member's improvement page
    await page.goto("/members/265c82d2-c7f4-4cc2-9a56-b8874808e88c");
    await page.waitForLoadState("networkidle");
    console.log("Navigated to member detail page");

    // Wait for content to load
    await page.waitForTimeout(2000);

    // Take desktop screenshot
    await page.screenshot({ path: "test-results/member-improvement-03-desktop.png", fullPage: true });
    console.log("Took desktop screenshot");

    // Check that Improvement Opportunities heading exists
    const heading = page.locator("text=Improvement Opportunities");
    await expect(heading).toBeVisible({ timeout: 10000 });
    console.log("Improvement Opportunities section is visible");

    // Check for metric cards
    const metricCards = page.locator('[class*="Card"]');
    const cardCount = await metricCards.count();
    console.log(`Found ${cardCount} cards on the page`);

    // Take tablet viewport screenshot
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: "test-results/member-improvement-04-tablet.png", fullPage: true });
    console.log("Took tablet screenshot");

    // Take mobile viewport screenshot
    await page.setViewportSize({ width: 375, height: 812 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: "test-results/member-improvement-05-mobile.png", fullPage: true });
    console.log("Took mobile screenshot");

    // Reset to desktop
    await page.setViewportSize({ width: 1280, height: 720 });

    console.log("✅ Member improvement test PASSED");
  });
});
