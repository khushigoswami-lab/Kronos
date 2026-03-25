import { test, expect, type Page } from "@playwright/test";

/**
 * BNI Credential Validation - Network Logging Test
 *
 * This test monitors network requests to log all validation stage transitions
 */

const TEST_CREDENTIALS = {
  username: "shahviral18@gmail.com",
  password: "Common123",
};

test.describe("BNI Credential Validation - Network Logging", () => {
  test("should log all validation stages via network monitoring", async ({ page }) => {
    test.setTimeout(180000); // 3 minutes

    // Track all status API responses
    const statusResponses: Array<{ timestamp: string; status: string; data: any }> = [];

    // Intercept status API calls
    page.on('response', async (response) => {
      if (response.url().includes('/bni-credentials/status')) {
        try {
          const data = await response.json();
          const timestamp = new Date().toISOString();
          statusResponses.push({
            timestamp,
            status: data.validationStatus || 'null',
            data
          });

          console.log(`\n[${timestamp}] 📡 Status API Response:`);
          console.log(`  validationStatus: ${data.validationStatus}`);
          console.log(`  isValidated: ${data.isValidated}`);
          console.log(`  error: ${data.error || 'null'}`);
        } catch (e) {
          // Not JSON or failed to parse
        }
      }
    });

    console.log("🚀 Starting validation with network logging...\n");

    // Login
    await page.goto("http://localhost:3000/login");
    await page.fill('input[type="email"]', "admin@bni-tlr.com");
    await page.fill('input[type="password"]', "Admin123!");
    await page.click('button[type="submit"]');
    await page.waitForTimeout(3000);

    // Navigate to settings
    await page.goto("http://localhost:3000/settings");
    await page.waitForTimeout(2000);

    // Fill credentials
    await page.fill('input[id="bni-username"]', TEST_CREDENTIALS.username);
    await page.fill('input[id="bni-password"]', TEST_CREDENTIALS.password);

    const submissionTime = Date.now();
    console.log(`\n⏰ Submitting credentials at: ${new Date().toISOString()}\n`);

    // Submit
    await page.click('button[type="submit"]');

    // Wait and monitor for up to 2.5 minutes
    await page.waitForTimeout(150000);

    // Analysis
    console.log("\n\n📊 VALIDATION STAGE TIMELINE:\n");
    console.log("=" .repeat(80));

    const uniqueStages: string[] = [];
    let lastStage = "";

    statusResponses.forEach((resp, idx) => {
      const elapsedMs = new Date(resp.timestamp).getTime() - submissionTime;
      const elapsedSec = (elapsedMs / 1000).toFixed(1);

      if (resp.status !== lastStage) {
        uniqueStages.push(resp.status);
        console.log(`\n${uniqueStages.length}. ${resp.status || 'null'}`);
        console.log(`   Time: +${elapsedSec}s after submission`);
        console.log(`   Data: ${JSON.stringify(resp.data, null, 2).split('\n').map(l => '   ' + l).join('\n').trim()}`);
        lastStage = resp.status;
      }
    });

    console.log("\n" + "=".repeat(80));
    console.log(`\n📈 Total API calls: ${statusResponses.length}`);
    console.log(`📝 Unique stages seen: ${uniqueStages.join(" → ")}`);
    console.log(`⏱️  Total duration: ${((Date.now() - submissionTime) / 1000).toFixed(1)}s\n`);

    // Verify we saw all expected stages
    expect(uniqueStages).toContain("COMPLETED");
  });
});
