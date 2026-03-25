import { test, expect } from "@playwright/test";
import * as path from "path";

test.describe("Docker Connectivity Test with Screenshots", () => {
  test.setTimeout(120000); // 2 minutes

  const urls = [
    { name: "127.0.0.1", url: "http://127.0.0.1:3000" },
    { name: "192.168.2.100", url: "http://192.168.2.100:3000" },
    { name: "localhost", url: "http://localhost:3000" },
  ];

  for (const urlConfig of urls) {
    test(`should access ${urlConfig.name} and capture screenshots`, async ({
      page,
    }) => {
      console.log(`\n${"=".repeat(60)}`);
      console.log(`Testing: ${urlConfig.name}`);
      console.log(`URL: ${urlConfig.url}`);
      console.log("=".repeat(60));

      const screenshotDir = path.join(
        process.cwd(),
        "test-results",
        "connectivity"
      );

      try {
        console.log(`\n1. Attempting to navigate to ${urlConfig.url}...`);

        // Try to navigate with a reasonable timeout
        const response = await page.goto(urlConfig.url, {
          waitUntil: "domcontentloaded",
          timeout: 30000,
        });

        console.log(`✓ Page loaded successfully`);
        console.log(`   Status: ${response?.status()}`);
        console.log(`   URL: ${response?.url()}`);

        // Wait a bit for any redirects or JS to execute
        await page.waitForTimeout(2000);

        // Take screenshot of the loaded page
        const screenshotPath = path.join(
          screenshotDir,
          `${urlConfig.name}-success.png`
        );
        await page.screenshot({
          path: screenshotPath,
          fullPage: true,
        });
        console.log(`   Screenshot saved: ${screenshotPath}`);

        // Check what page we landed on
        const currentUrl = page.url();
        const title = await page.title();
        console.log(`   Current URL: ${currentUrl}`);
        console.log(`   Page Title: ${title}`);

        // Try to find login form or other key elements
        const hasLoginForm = await page.locator('input[type="email"]').count();
        const hasPasswordInput = await page
          .locator('input[type="password"]')
          .count();

        console.log(`\n2. Page Analysis:`);
        console.log(
          `   Login form detected: ${hasLoginForm > 0 ? "YES" : "NO"}`
        );
        console.log(
          `   Password field detected: ${hasPasswordInput > 0 ? "YES" : "NO"}`
        );

        // Get page text content for analysis
        const bodyText = await page.locator("body").textContent();
        console.log(`   Page has content: ${bodyText && bodyText.length > 0 ? "YES" : "NO"}`);

        if (bodyText && bodyText.length < 500) {
          console.log(`   Body text: ${bodyText.substring(0, 200)}`);
        }

        // Final assessment
        if (response?.status() === 200 || currentUrl.includes("/login")) {
          console.log(`\n✅ SUCCESS: ${urlConfig.name} is accessible!`);
        } else {
          console.log(
            `\n⚠️  WARNING: Unexpected status or redirect for ${urlConfig.name}`
          );
        }
      } catch (error: any) {
        console.log(`\n❌ FAILED: Could not access ${urlConfig.name}`);
        console.log(`   Error: ${error.message}`);

        // Take screenshot of the error state
        try {
          const errorScreenshotPath = path.join(
            screenshotDir,
            `${urlConfig.name}-error.png`
          );
          await page.screenshot({
            path: errorScreenshotPath,
            fullPage: true,
          });
          console.log(`   Error screenshot saved: ${errorScreenshotPath}`);
        } catch (screenshotError) {
          console.log(`   Could not capture error screenshot`);
        }

        // Re-throw to mark test as failed
        throw error;
      }

      console.log("=".repeat(60) + "\n");
    });
  }

  test("Summary - Check all URLs and provide recommendations", async ({
    page,
  }) => {
    console.log("\n" + "=".repeat(60));
    console.log("CONNECTIVITY TEST SUMMARY");
    console.log("=".repeat(60));

    const results: { [key: string]: boolean } = {};

    for (const urlConfig of urls) {
      try {
        console.log(`\nTesting ${urlConfig.name}...`);
        const response = await page.goto(urlConfig.url, {
          waitUntil: "domcontentloaded",
          timeout: 15000,
        });

        if (response && response.status() < 400) {
          console.log(`  ✅ ${urlConfig.name}: ACCESSIBLE`);
          results[urlConfig.name] = true;
        } else {
          console.log(
            `  ⚠️  ${urlConfig.name}: Status ${response?.status()}`
          );
          results[urlConfig.name] = false;
        }
      } catch (error: any) {
        console.log(`  ❌ ${urlConfig.name}: FAILED - ${error.message}`);
        results[urlConfig.name] = false;
      }
    }

    console.log("\n" + "=".repeat(60));
    console.log("RECOMMENDATIONS:");
    console.log("=".repeat(60));

    const workingUrls = Object.entries(results).filter(([_, works]) => works);
    const failedUrls = Object.entries(results).filter(([_, works]) => !works);

    if (workingUrls.length > 0) {
      console.log("\n✅ Working URLs:");
      workingUrls.forEach(([name]) => {
        const config = urls.find((u) => u.name === name);
        console.log(`   - ${config?.url}`);
      });
    }

    if (failedUrls.length > 0) {
      console.log("\n❌ Failed URLs:");
      failedUrls.forEach(([name]) => {
        const config = urls.find((u) => u.name === name);
        console.log(`   - ${config?.url}`);
      });
    }

    if (workingUrls.length === 0) {
      console.log("\n⚠️  CRITICAL: No URLs are accessible!");
      console.log("   This suggests Docker containers may not be running");
      console.log("   or there's a firewall/network issue.");
    }

    console.log("\n" + "=".repeat(60) + "\n");
  });
});
