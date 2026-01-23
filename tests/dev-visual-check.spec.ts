import { test } from "@playwright/test";

const DEV_URL = "http://localhost:3000";
const ADMIN_EMAIL = "admin@bni-tlr.com";
const ADMIN_PASSWORD = "Admin123!";

test.describe("Dev Visual Check", () => {
  test("Capture dev screenshots in both themes", async ({ page }) => {
    test.setTimeout(180000); // 3 minutes

    console.log("\n🔐 Logging into DEV...\n");

    // Login
    await page.goto(`${DEV_URL}/auth/signin`);
    await page.waitForLoadState("networkidle");

    await page.fill('input[name="email"]', ADMIN_EMAIL);
    await page.fill('input[name="password"]', ADMIN_PASSWORD);

    await Promise.all([
      page.waitForURL((url) => !url.pathname.includes("/auth/signin"), {
        timeout: 15000,
      }),
      page.click('button[type="submit"]'),
    ]);

    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3000);

    console.log("✓ Logged in successfully\n");

    // Navigate to traffic lights
    await page.goto(`${DEV_URL}/traffic-lights`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(3000);

    console.log("📸 Capturing LIGHT MODE screenshot...\n");

    // Capture light mode screenshot
    await page.screenshot({
      path: "test-results/dev-traffic-lights-light.png",
      fullPage: false, // Just viewport for faster capture
    });

    console.log("✓ Light mode captured\n");

    // Try to find and click theme toggle
    console.log("🌙 Looking for theme toggle...\n");

    // Try multiple selectors
    let themeToggle = null;
    const selectors = [
      'button[aria-label^="Switch to"]',
      'button:has-text("Light")',
      'button:has-text("Dark")',
    ];

    for (const selector of selectors) {
      try {
        const element = page.locator(selector).first();
        const count = await element.count();
        if (count > 0) {
          console.log(`✓ Found theme toggle with selector: ${selector}`);
          themeToggle = element;
          break;
        }
      } catch (e) {
        // Try next selector
      }
    }

    if (themeToggle) {
      console.log("🔄 Clicking theme toggle...\n");
      await themeToggle.click();
      await page.waitForTimeout(2000);

      console.log("📸 Capturing DARK MODE screenshot...\n");

      // Capture dark mode screenshot
      await page.screenshot({
        path: "test-results/dev-traffic-lights-dark.png",
        fullPage: false,
      });

      console.log("✓ Dark mode captured\n");
    } else {
      console.log("⚠️  Could not find theme toggle button\n");
    }

    console.log("✅ Dev visual check complete!\n");
    console.log("Screenshots saved to test-results/\n");
  });
});
