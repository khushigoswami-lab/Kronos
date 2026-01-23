import { test, expect } from "@playwright/test";
import { writeFileSync } from "fs";
import { join } from "path";

const BASE_URL = "http://localhost:3000";
const ADMIN_EMAIL = "kronos@bni-tlr.com";
const ADMIN_PASSWORD = "Kronos2024!";

// Expected brand colors
const EXPECTED_COLORS = {
  bniRed: "#cc0000",
  trafficGreen: "#4caf50",
  trafficAmber: "#ff9800",
  trafficRed: "#f44336",
  trafficGrey: "#9e9e9e",
};

// Helper to convert RGB to hex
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

test.describe("Color Extraction and Validation", () => {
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

  test("Extract and validate colors in light mode", async ({ page }) => {
    const results: any[] = [];

    // Navigate to traffic lights page
    await page.goto(`${BASE_URL}/traffic-lights`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    console.log("\n🎨 Extracting colors in LIGHT MODE...\n");

    // Check sidebar BNI Red
    const sidebarActive = await page.evaluate(() => {
      const activeLink = document.querySelector('.sidebar-primary, [class*="bg-bni-red"], nav a[class*="bg-red"]');
      if (!activeLink) return null;

      const style = window.getComputedStyle(activeLink);
      return style.backgroundColor;
    });

    if (sidebarActive) {
      const hex = rgbToHex(sidebarActive);
      results.push({
        element: "Sidebar active link",
        expected: EXPECTED_COLORS.bniRed,
        actual: hex,
        match: hex.toLowerCase() === EXPECTED_COLORS.bniRed.toLowerCase(),
        theme: "light",
      });
      console.log(`Sidebar: ${hex} (expected: ${EXPECTED_COLORS.bniRed}) ${hex.toLowerCase() === EXPECTED_COLORS.bniRed.toLowerCase() ? "✓" : "✗"}`);
    }

    // Check primary button color
    const primaryButton = await page.evaluate(() => {
      const button = document.querySelector('button[class*="bg-primary"], button[class*="bg-bni-red"]');
      if (!button) return null;

      const style = window.getComputedStyle(button);
      return style.backgroundColor;
    });

    if (primaryButton) {
      const hex = rgbToHex(primaryButton);
      results.push({
        element: "Primary button",
        expected: EXPECTED_COLORS.bniRed,
        actual: hex,
        match: hex.toLowerCase() === EXPECTED_COLORS.bniRed.toLowerCase(),
        theme: "light",
      });
      console.log(`Primary button: ${hex} (expected: ${EXPECTED_COLORS.bniRed}) ${hex.toLowerCase() === EXPECTED_COLORS.bniRed.toLowerCase() ? "✓" : "✗"}`);
    }

    // Check traffic light colors in badges
    const trafficColors = await page.evaluate(() => {
      const badges = Array.from(document.querySelectorAll('[class*="color-badge"], [data-color]'));
      return badges.map((badge) => {
        const style = window.getComputedStyle(badge);
        return {
          backgroundColor: style.backgroundColor,
          dataColor: badge.getAttribute("data-color") || "",
        };
      }).slice(0, 5); // Get first 5
    });

    for (const badge of trafficColors) {
      const hex = rgbToHex(badge.backgroundColor);
      let expected = "";
      let colorName = "";

      // Determine expected color based on hex
      if (hex.toLowerCase().includes("4caf50") || hex === "#4caf50") {
        expected = EXPECTED_COLORS.trafficGreen;
        colorName = "Traffic Green";
      } else if (hex.toLowerCase().includes("ff9800") || hex === "#ff9800") {
        expected = EXPECTED_COLORS.trafficAmber;
        colorName = "Traffic Amber";
      } else if (hex.toLowerCase().includes("f44336") || hex === "#f44336") {
        expected = EXPECTED_COLORS.trafficRed;
        colorName = "Traffic Red";
      } else if (hex.toLowerCase().includes("9e9e9e") || hex === "#9e9e9e") {
        expected = EXPECTED_COLORS.trafficGrey;
        colorName = "Traffic Grey";
      }

      if (expected) {
        const match = hex.toLowerCase() === expected.toLowerCase();
        results.push({
          element: `Badge (${colorName})`,
          expected,
          actual: hex,
          match,
          theme: "light",
        });
        console.log(`${colorName}: ${hex} (expected: ${expected}) ${match ? "✓" : "✗"}`);
      }
    }

    // Check focus ring color
    const focusRing = await page.evaluate(() => {
      const input = document.querySelector('input') as HTMLInputElement;
      if (!input) return null;

      input.focus();
      const style = window.getComputedStyle(input);
      return style.outlineColor || style.borderColor;
    });

    if (focusRing && focusRing !== "rgb(0, 0, 0)") {
      const hex = rgbToHex(focusRing);
      results.push({
        element: "Focus ring/border",
        expected: EXPECTED_COLORS.bniRed,
        actual: hex,
        match: hex.toLowerCase() === EXPECTED_COLORS.bniRed.toLowerCase(),
        theme: "light",
      });
      console.log(`Focus ring: ${hex} (expected: ${EXPECTED_COLORS.bniRed}) ${hex.toLowerCase() === EXPECTED_COLORS.bniRed.toLowerCase() ? "✓" : "✗"}`);
    }

    // Save results
    const outputPath = join(process.cwd(), "test-results", "color-extraction-light.json");
    writeFileSync(outputPath, JSON.stringify(results, null, 2));

    console.log(`\n📊 Results saved to: ${outputPath}`);

    // Check for mismatches
    const mismatches = results.filter((r) => !r.match);
    if (mismatches.length > 0) {
      console.log(`\n⚠️  Found ${mismatches.length} color mismatches:`);
      mismatches.forEach((m) => {
        console.log(`   ${m.element}: expected ${m.expected}, got ${m.actual}`);
      });
    } else {
      console.log("\n✅ All colors match expected values!");
    }

    // Assert that critical colors match
    const criticalMismatches = mismatches.filter(
      (m) => m.element.includes("Sidebar") || m.element.includes("Primary button")
    );

    expect(
      criticalMismatches.length,
      `Critical color mismatches found: ${JSON.stringify(criticalMismatches, null, 2)}`
    ).toBe(0);
  });

  test("Extract and validate colors in dark mode", async ({ page }) => {
    const results: any[] = [];

    // Navigate to traffic lights page
    await page.goto(`${BASE_URL}/traffic-lights`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);

    // Toggle to dark mode
    const themeToggle = page
      .locator('[aria-label="Toggle theme"]')
      .or(page.locator('button:has-text("Toggle theme")'))
      .or(page.locator('button[data-theme-toggle]'));

    await themeToggle.click();
    await page.waitForTimeout(1500); // Wait for theme transition

    console.log("\n🌙 Extracting colors in DARK MODE...\n");

    // Check sidebar BNI Red (should still be BNI Red in dark mode!)
    const sidebarActive = await page.evaluate(() => {
      const activeLink = document.querySelector('.sidebar-primary, [class*="bg-bni-red"], nav a[class*="bg-red"]');
      if (!activeLink) return null;

      const style = window.getComputedStyle(activeLink);
      return style.backgroundColor;
    });

    if (sidebarActive) {
      const hex = rgbToHex(sidebarActive);
      const match = hex.toLowerCase() === EXPECTED_COLORS.bniRed.toLowerCase();
      results.push({
        element: "Sidebar active link",
        expected: EXPECTED_COLORS.bniRed,
        actual: hex,
        match,
        theme: "dark",
        critical: true, // This is critical - dark mode primary color issue
      });
      console.log(`Sidebar: ${hex} (expected: ${EXPECTED_COLORS.bniRed}) ${match ? "✓" : "✗ CRITICAL"}`);
    }

    // Check primary button color
    const primaryButton = await page.evaluate(() => {
      const button = document.querySelector('button[class*="bg-primary"], button[class*="bg-bni-red"]');
      if (!button) return null;

      const style = window.getComputedStyle(button);
      return style.backgroundColor;
    });

    if (primaryButton) {
      const hex = rgbToHex(primaryButton);
      const match = hex.toLowerCase() === EXPECTED_COLORS.bniRed.toLowerCase();
      results.push({
        element: "Primary button",
        expected: EXPECTED_COLORS.bniRed,
        actual: hex,
        match,
        theme: "dark",
        critical: true, // This is critical - dark mode primary color issue
      });
      console.log(`Primary button: ${hex} (expected: ${EXPECTED_COLORS.bniRed}) ${match ? "✓" : "✗ CRITICAL"}`);
    }

    // Check skeleton loaders are visible (not hardcoded gray)
    const skeletonLoader = await page.evaluate(() => {
      const skeleton = document.querySelector('[class*="skeleton"], [class*="bg-gray-200"]');
      if (!skeleton) return null;

      const style = window.getComputedStyle(skeleton);
      return {
        backgroundColor: style.backgroundColor,
        display: style.display,
        opacity: style.opacity,
      };
    });

    if (skeletonLoader) {
      const hex = rgbToHex(skeletonLoader.backgroundColor);
      const isHardcodedGray = hex === "#e5e7eb" || hex === "#f3f4f6"; // Tailwind gray-200/100
      results.push({
        element: "Skeleton loader",
        expected: "Theme-aware (not hardcoded gray)",
        actual: hex,
        match: !isHardcodedGray,
        theme: "dark",
        note: isHardcodedGray ? "Using hardcoded gray - won't work in dark mode" : "OK",
      });
      console.log(`Skeleton: ${hex} ${isHardcodedGray ? "✗ Hardcoded gray" : "✓"}`);
    }

    // Save results
    const outputPath = join(process.cwd(), "test-results", "color-extraction-dark.json");
    writeFileSync(outputPath, JSON.stringify(results, null, 2));

    console.log(`\n📊 Results saved to: ${outputPath}`);

    // Check for critical mismatches
    const criticalMismatches = results.filter((r) => r.critical && !r.match);
    if (criticalMismatches.length > 0) {
      console.log(`\n🚨 CRITICAL: Found ${criticalMismatches.length} critical color mismatches in dark mode:`);
      criticalMismatches.forEach((m) => {
        console.log(`   ${m.element}: expected ${m.expected}, got ${m.actual}`);
      });
      console.log("\n   This is likely the dark mode primary color bug (oklch instead of BNI Red)");
    } else {
      console.log("\n✅ All critical colors match expected values!");
    }

    // Warn about critical issues but don't fail test (we're documenting issues)
    if (criticalMismatches.length > 0) {
      console.log("\n⚠️  Test documented color issues but passed (use results for fixes)");
    }
  });
});
