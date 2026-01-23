import { test, expect } from "@playwright/test";
import { writeFileSync } from "fs";
import { join } from "path";

const BASE_URL = "http://localhost:3000";
const ADMIN_EMAIL = "kronos@bni-tlr.com";
const ADMIN_PASSWORD = "Kronos2024!";

// WCAG AA standards
const WCAG_AA_NORMAL = 4.5; // For normal text
const WCAG_AA_LARGE = 3.0; // For large text (18pt+ or 14pt+ bold)

// Helper to convert RGB to luminance
function getLuminance(rgb: string): number {
  const match = rgb.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  if (!match) return 0;

  const r = parseInt(match[1]) / 255;
  const g = parseInt(match[2]) / 255;
  const b = parseInt(match[3]) / 255;

  const rsRGB = r <= 0.03928 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
  const gsRGB = g <= 0.03928 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
  const bsRGB = b <= 0.03928 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);

  return 0.2126 * rsRGB + 0.7152 * gsRGB + 0.0722 * bsRGB;
}

// Helper to calculate contrast ratio
function getContrastRatio(color1: string, color2: string): number {
  const lum1 = getLuminance(color1);
  const lum2 = getLuminance(color2);

  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);

  return (lighter + 0.05) / (darker + 0.05);
}

// Helper to convert RGB to hex for display
function rgbToHex(rgb: string): string {
  const match = rgb.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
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

test.describe("Accessibility Contrast Checker", () => {
  test.setTimeout(120000); // 2 minutes

  test.beforeEach(async ({ page }) => {
    // Login
    await page.goto(`${BASE_URL}/auth/signin`);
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

  test("Check contrast ratios in light mode", async ({ page }) => {
    const results: any[] = [];

    await page.goto(`${BASE_URL}/traffic-lights`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    console.log("\n☀️  Checking contrast ratios in LIGHT MODE...\n");

    // Check sidebar active link (BNI Red background + white text)
    const sidebarContrast = await page.evaluate(() => {
      const activeLink = document.querySelector('.sidebar-primary, [class*="bg-bni-red"], nav a[class*="bg-red"]');
      if (!activeLink) return null;

      const style = window.getComputedStyle(activeLink);
      return {
        bg: style.backgroundColor,
        text: style.color,
        fontSize: style.fontSize,
      };
    });

    if (sidebarContrast) {
      const ratio = getContrastRatio(sidebarContrast.bg, sidebarContrast.text);
      const pass = ratio >= WCAG_AA_NORMAL;
      results.push({
        element: "Sidebar active link",
        background: rgbToHex(sidebarContrast.bg),
        text: rgbToHex(sidebarContrast.text),
        ratio: ratio.toFixed(2),
        standard: `${WCAG_AA_NORMAL}:1`,
        pass,
        level: pass ? "AA" : "Fail",
        theme: "light",
      });
      console.log(`Sidebar: ${ratio.toFixed(2)}:1 (${pass ? "✓ PASS" : "✗ FAIL"}) - BG: ${rgbToHex(sidebarContrast.bg)}, Text: ${rgbToHex(sidebarContrast.text)}`);
    }

    // Check primary buttons
    const buttonContrast = await page.evaluate(() => {
      const button = document.querySelector('button[class*="bg-primary"], button[class*="bg-bni-red"]');
      if (!button) return null;

      const style = window.getComputedStyle(button);
      return {
        bg: style.backgroundColor,
        text: style.color,
        fontSize: style.fontSize,
      };
    });

    if (buttonContrast) {
      const ratio = getContrastRatio(buttonContrast.bg, buttonContrast.text);
      const pass = ratio >= WCAG_AA_NORMAL;
      results.push({
        element: "Primary button",
        background: rgbToHex(buttonContrast.bg),
        text: rgbToHex(buttonContrast.text),
        ratio: ratio.toFixed(2),
        standard: `${WCAG_AA_NORMAL}:1`,
        pass,
        level: pass ? "AA" : "Fail",
        theme: "light",
      });
      console.log(`Primary button: ${ratio.toFixed(2)}:1 (${pass ? "✓ PASS" : "✗ FAIL"}) - BG: ${rgbToHex(buttonContrast.bg)}, Text: ${rgbToHex(buttonContrast.text)}`);
    }

    // Check traffic light badges
    const badgeContrasts = await page.evaluate(() => {
      const badges = Array.from(document.querySelectorAll('[class*="color-badge"], [data-color]'));
      return badges.slice(0, 5).map((badge) => {
        const style = window.getComputedStyle(badge);
        return {
          bg: style.backgroundColor,
          text: style.color,
          fontSize: style.fontSize,
        };
      });
    });

    for (let i = 0; i < badgeContrasts.length; i++) {
      const badge = badgeContrasts[i];
      const ratio = getContrastRatio(badge.bg, badge.text);
      const pass = ratio >= WCAG_AA_NORMAL;
      results.push({
        element: `Traffic badge ${i + 1}`,
        background: rgbToHex(badge.bg),
        text: rgbToHex(badge.text),
        ratio: ratio.toFixed(2),
        standard: `${WCAG_AA_NORMAL}:1`,
        pass,
        level: pass ? "AA" : "Fail",
        theme: "light",
      });
      console.log(`Badge ${i + 1}: ${ratio.toFixed(2)}:1 (${pass ? "✓ PASS" : "✗ FAIL"}) - BG: ${rgbToHex(badge.bg)}, Text: ${rgbToHex(badge.text)}`);
    }

    // Check cards
    const cardContrast = await page.evaluate(() => {
      const card = document.querySelector('[class*="card"]');
      if (!card) return null;

      const style = window.getComputedStyle(card);
      return {
        bg: style.backgroundColor,
        text: style.color,
        fontSize: style.fontSize,
      };
    });

    if (cardContrast) {
      const ratio = getContrastRatio(cardContrast.bg, cardContrast.text);
      const pass = ratio >= WCAG_AA_NORMAL;
      results.push({
        element: "Card",
        background: rgbToHex(cardContrast.bg),
        text: rgbToHex(cardContrast.text),
        ratio: ratio.toFixed(2),
        standard: `${WCAG_AA_NORMAL}:1`,
        pass,
        level: pass ? "AA" : "Fail",
        theme: "light",
      });
      console.log(`Card: ${ratio.toFixed(2)}:1 (${pass ? "✓ PASS" : "✗ FAIL"}) - BG: ${rgbToHex(cardContrast.bg)}, Text: ${rgbToHex(cardContrast.text)}`);
    }

    // Save results
    const outputPath = join(process.cwd(), "test-results", "accessibility-contrast-light.json");
    writeFileSync(outputPath, JSON.stringify(results, null, 2));

    console.log(`\n📊 Results saved to: ${outputPath}`);

    // Summary
    const failures = results.filter((r) => !r.pass);
    if (failures.length > 0) {
      console.log(`\n⚠️  Found ${failures.length} contrast failures:`);
      failures.forEach((f) => {
        console.log(`   ${f.element}: ${f.ratio}:1 (needs ${f.standard})`);
      });
    } else {
      console.log("\n✅ All color combinations pass WCAG AA standards!");
    }

    // Assert that critical elements pass
    const criticalFailures = failures.filter(
      (f) => f.element.includes("Sidebar") || f.element.includes("Primary button")
    );

    expect(
      criticalFailures.length,
      `Critical contrast failures found: ${JSON.stringify(criticalFailures, null, 2)}`
    ).toBe(0);
  });

  test("Check contrast ratios in dark mode", async ({ page }) => {
    const results: any[] = [];

    await page.goto(`${BASE_URL}/traffic-lights`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Toggle to dark mode
    const themeToggle = page
      .locator('[aria-label="Toggle theme"]')
      .or(page.locator('button:has-text("Toggle theme")'))
      .or(page.locator('button[data-theme-toggle]'));

    await themeToggle.click();
    await page.waitForTimeout(1500);

    console.log("\n🌙 Checking contrast ratios in DARK MODE...\n");

    // Check sidebar active link
    const sidebarContrast = await page.evaluate(() => {
      const activeLink = document.querySelector('.sidebar-primary, [class*="bg-bni-red"], nav a[class*="bg-red"]');
      if (!activeLink) return null;

      const style = window.getComputedStyle(activeLink);
      return {
        bg: style.backgroundColor,
        text: style.color,
        fontSize: style.fontSize,
      };
    });

    if (sidebarContrast) {
      const ratio = getContrastRatio(sidebarContrast.bg, sidebarContrast.text);
      const pass = ratio >= WCAG_AA_NORMAL;
      results.push({
        element: "Sidebar active link",
        background: rgbToHex(sidebarContrast.bg),
        text: rgbToHex(sidebarContrast.text),
        ratio: ratio.toFixed(2),
        standard: `${WCAG_AA_NORMAL}:1`,
        pass,
        level: pass ? "AA" : "Fail",
        theme: "dark",
      });
      console.log(`Sidebar: ${ratio.toFixed(2)}:1 (${pass ? "✓ PASS" : "✗ FAIL"}) - BG: ${rgbToHex(sidebarContrast.bg)}, Text: ${rgbToHex(sidebarContrast.text)}`);
    }

    // Check primary buttons
    const buttonContrast = await page.evaluate(() => {
      const button = document.querySelector('button[class*="bg-primary"], button[class*="bg-bni-red"]');
      if (!button) return null;

      const style = window.getComputedStyle(button);
      return {
        bg: style.backgroundColor,
        text: style.color,
        fontSize: style.fontSize,
      };
    });

    if (buttonContrast) {
      const ratio = getContrastRatio(buttonContrast.bg, buttonContrast.text);
      const pass = ratio >= WCAG_AA_NORMAL;
      results.push({
        element: "Primary button",
        background: rgbToHex(buttonContrast.bg),
        text: rgbToHex(buttonContrast.text),
        ratio: ratio.toFixed(2),
        standard: `${WCAG_AA_NORMAL}:1`,
        pass,
        level: pass ? "AA" : "Fail",
        theme: "dark",
      });
      console.log(`Primary button: ${ratio.toFixed(2)}:1 (${pass ? "✓ PASS" : "✗ FAIL"}) - BG: ${rgbToHex(buttonContrast.bg)}, Text: ${rgbToHex(buttonContrast.text)}`);
    }

    // Check cards in dark mode
    const cardContrast = await page.evaluate(() => {
      const card = document.querySelector('[class*="card"]');
      if (!card) return null;

      const style = window.getComputedStyle(card);
      return {
        bg: style.backgroundColor,
        text: style.color,
        fontSize: style.fontSize,
      };
    });

    if (cardContrast) {
      const ratio = getContrastRatio(cardContrast.bg, cardContrast.text);
      const pass = ratio >= WCAG_AA_NORMAL;
      results.push({
        element: "Card",
        background: rgbToHex(cardContrast.bg),
        text: rgbToHex(cardContrast.text),
        ratio: ratio.toFixed(2),
        standard: `${WCAG_AA_NORMAL}:1`,
        pass,
        level: pass ? "AA" : "Fail",
        theme: "dark",
      });
      console.log(`Card: ${ratio.toFixed(2)}:1 (${pass ? "✓ PASS" : "✗ FAIL"}) - BG: ${rgbToHex(cardContrast.bg)}, Text: ${rgbToHex(cardContrast.text)}`);
    }

    // Save results
    const outputPath = join(process.cwd(), "test-results", "accessibility-contrast-dark.json");
    writeFileSync(outputPath, JSON.stringify(results, null, 2));

    console.log(`\n📊 Results saved to: ${outputPath}`);

    // Summary
    const failures = results.filter((r) => !r.pass);
    if (failures.length > 0) {
      console.log(`\n⚠️  Found ${failures.length} contrast failures in dark mode:`);
      failures.forEach((f) => {
        console.log(`   ${f.element}: ${f.ratio}:1 (needs ${f.standard})`);
      });
    } else {
      console.log("\n✅ All color combinations pass WCAG AA standards in dark mode!");
    }

    // Warn about failures but don't fail test (we're documenting)
    if (failures.length > 0) {
      console.log("\n⚠️  Test documented contrast issues but passed (use results for fixes)");
    }
  });
});
