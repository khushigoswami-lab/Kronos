import { test, expect } from "@playwright/test";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

test.describe("Playwright Process Cleanup", () => {
  test("should not leave background Chrome processes after test", async ({ page, context }) => {
    // Get initial process count
    const getPlaywrightProcesses = async () => {
      try {
        const { stdout } = await execAsync('tasklist | findstr /i "chrome playwright"');
        const lines = stdout.trim().split('\n').filter(line => line.trim());
        return lines.length;
      } catch {
        return 0; // No processes found
      }
    };

    const beforeCount = await getPlaywrightProcesses();
    console.log(`Chrome/Playwright processes before: ${beforeCount}`);

    // Do a simple navigation
    await page.goto("/login");
    await page.waitForLoadState("networkidle");

    // Close explicitly
    await page.close();
    await context.close();

    // Wait a moment for cleanup
    await new Promise(resolve => setTimeout(resolve, 2000));

    const afterCount = await getPlaywrightProcesses();
    console.log(`Chrome/Playwright processes after: ${afterCount}`);

    // After closing, process count should not increase significantly
    // Allow some variance for system processes
    expect(afterCount).toBeLessThanOrEqual(beforeCount + 2);
    console.log("✓ No excessive background processes detected");
  });

  test.afterAll(async () => {
    // Final cleanup check
    console.log("\n=== FINAL CLEANUP CHECK ===");

    try {
      const { stdout } = await execAsync('tasklist | findstr /i "chrome"');
      const chromeProcesses = stdout.trim().split('\n').filter(line => line.includes('chrome'));
      console.log(`Chrome processes remaining: ${chromeProcesses.length}`);

      if (chromeProcesses.length > 0) {
        console.log("Note: Some Chrome processes may be from other applications");
      }
    } catch {
      console.log("✓ No Chrome processes found");
    }
  });
});
