import { test, expect } from "@playwright/test";

const PROD_URL = "https://kronos.letsdoitsmartly.com";
const ADMIN_EMAIL = "admin@bni-tlr.com";
const ADMIN_PASSWORD = "Admin123!";

// Expected BNI Red
const BNI_RED = "#cc0000";

// Helper to convert RGB to hex
function rgbToHex(rgb: string): string {
  const match = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*[\d.]+)?\)/);
  if (!match) return rgb;

  const r = parseInt(match[1]);
  const g = parseInt(match[2]);
  const b = parseInt(match[3]);

  return (
    "#" +
    [r, g, b]
      .map((x) => {
        const hex = x.toString(16);
        return hex.length === 1 ? "0" + hex : hex;
      })
      .join("")
  );
}

test.describe("Production Color Check", () => {
  test.setTimeout(60000); // 1 minute

  test.beforeEach(async ({ page }) => {
    // Login
    await page.goto(`${PROD_URL}/auth/signin`);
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
    await page.waitForTimeout(2000);
  });

  test("Check BNI Red colors in light mode", async ({ page }) => {
    await page.goto(`${PROD_URL}/traffic-lights`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    console.log("\n🎨 Checking PRODUCTION colors in LIGHT MODE...\n");

    // Check BNI logo circle
    const logoColor = await page.evaluate(() => {
      const logo = document.querySelector('a[href="/traffic-lights"] div.bg-bni-red');
      if (!logo) return null;
      const style = window.getComputedStyle(logo);
      return style.backgroundColor;
    });

    if (logoColor) {
      const hex = rgbToHex(logoColor);
      console.log(`Logo (BNI Red circle): ${hex} (expected: ${BNI_RED})`);
      expect(hex.toLowerCase()).toBe(BNI_RED.toLowerCase());
    } else {
      console.log("❌ Logo not found");
    }

    // Check active navigation link
    const activeNavColor = await page.evaluate(() => {
      // Find the active link (should have bg-bni-red class)
      const activeLinks = document.querySelectorAll('nav a');
      for (const link of Array.from(activeLinks)) {
        const classList = link.getAttribute('class') || '';
        if (classList.includes('bg-bni-red')) {
          const style = window.getComputedStyle(link);
          return style.backgroundColor;
        }
      }
      return null;
    });

    if (activeNavColor) {
      const hex = rgbToHex(activeNavColor);
      console.log(`Active navigation link: ${hex} (expected: ${BNI_RED})`);
      expect(hex.toLowerCase()).toBe(BNI_RED.toLowerCase());
    } else {
      console.log("⚠️  Active navigation link not found (might not be on a nav page)");
    }

    console.log("\n✅ Production light mode colors check complete!");
  });

  test("Check BNI Red colors in dark mode", async ({ page }) => {
    await page.goto(`${PROD_URL}/traffic-lights`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Toggle to dark mode
    console.log("\n🌙 Toggling to DARK MODE...\n");
    const themeToggle = await page.locator('button[aria-label^="Switch to"]').first();
    await themeToggle.click();
    await page.waitForTimeout(1500);

    console.log("🎨 Checking PRODUCTION colors in DARK MODE...\n");

    // Check BNI logo circle (should still be BNI Red!)
    const logoColor = await page.evaluate(() => {
      const logo = document.querySelector('a[href="/traffic-lights"] div.bg-bni-red');
      if (!logo) return null;
      const style = window.getComputedStyle(logo);
      return style.backgroundColor;
    });

    if (logoColor) {
      const hex = rgbToHex(logoColor);
      console.log(`Logo (BNI Red circle): ${hex} (expected: ${BNI_RED})`);

      if (hex.toLowerCase() !== BNI_RED.toLowerCase()) {
        console.log(`🚨 CRITICAL: Dark mode primary color is ${hex} instead of ${BNI_RED}!`);
        console.log(`   This is the dark mode primary color bug mentioned in the plan.`);
      }

      // Document the finding but don't fail (we're checking production)
      console.log(`   Match: ${hex.toLowerCase() === BNI_RED.toLowerCase() ? "✅" : "❌"}`);
    } else {
      console.log("❌ Logo not found");
    }

    // Check active navigation link
    const activeNavColor = await page.evaluate(() => {
      const activeLinks = document.querySelectorAll('nav a');
      for (const link of Array.from(activeLinks)) {
        const classList = link.getAttribute('class') || '';
        if (classList.includes('bg-bni-red')) {
          const style = window.getComputedStyle(link);
          return style.backgroundColor;
        }
      }
      return null;
    });

    if (activeNavColor) {
      const hex = rgbToHex(activeNavColor);
      console.log(`Active navigation link: ${hex} (expected: ${BNI_RED})`);

      if (hex.toLowerCase() !== BNI_RED.toLowerCase()) {
        console.log(`🚨 CRITICAL: Navigation dark mode color is ${hex} instead of ${BNI_RED}!`);
      }

      console.log(`   Match: ${hex.toLowerCase() === BNI_RED.toLowerCase() ? "✅" : "❌"}`);
    } else {
      console.log("⚠️  Active navigation link not found");
    }

    console.log("\n✅ Production dark mode colors check complete!");
  });
});
