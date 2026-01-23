import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

const DEV_URL = "http://localhost:3000";
const PROD_URL = "https://kronos.letsdoitsmartly.com";

// Test credentials
const ADMIN_EMAIL = "admin@bni-tlr.com";
const ADMIN_PASSWORD = "Admin123!";

// Pages to test
const PAGES_TO_TEST = [
  { name: "traffic-lights", path: "/traffic-lights" },
  { name: "summary", path: "/summary" },
  { name: "members", path: "/members" },
  { name: "settings", path: "/settings" },
];

test.describe("Theme Color Comparison: Dev vs Prod", () => {
  test.setTimeout(300000); // 5 minutes for the whole suite

  // Helper function to login
  async function login(page: any, baseUrl: string) {
    await page.goto(`${baseUrl}/auth/signin`);
    await page.waitForLoadState("networkidle");

    await page.fill('input[name="email"]', ADMIN_EMAIL);
    await page.fill('input[name="password"]', ADMIN_PASSWORD);

    await Promise.all([
      page.waitForURL((url: URL) => !url.pathname.includes("/auth/signin"), {
        timeout: 15000,
      }),
      page.click('button[type="submit"]'),
    ]);

    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000); // Wait for session to establish
  }

  // Helper function to toggle dark mode
  async function toggleDarkMode(page: any) {
    // Look for theme toggle button (usually in header)
    const themeToggle = page.locator('[aria-label="Toggle theme"]').or(
      page.locator('button:has-text("Toggle theme")').or(
        page.locator('button[data-theme-toggle]')
      )
    );

    await themeToggle.click();
    await page.waitForTimeout(1000); // Wait for theme transition
  }

  // Helper function to capture page in both themes
  async function capturePageInBothThemes(
    page: any,
    baseUrl: string,
    pageName: string,
    pagePath: string,
    outputDir: string,
    envName: string
  ) {
    // Navigate to page
    await page.goto(`${baseUrl}${pagePath}`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000); // Wait for data to load

    // Capture light mode
    await page.screenshot({
      path: join(outputDir, `${envName}-${pageName}-light.png`),
      fullPage: true,
    });

    console.log(`✓ Captured ${envName} ${pageName} (light mode)`);

    // Toggle to dark mode
    await toggleDarkMode(page);

    // Capture dark mode
    await page.screenshot({
      path: join(outputDir, `${envName}-${pageName}-dark.png`),
      fullPage: true,
    });

    console.log(`✓ Captured ${envName} ${pageName} (dark mode)`);

    // Toggle back to light mode for next page
    await toggleDarkMode(page);
  }

  test("Capture dev and prod screenshots for comparison", async ({
    browser,
  }) => {
    // Create output directory
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const outputDir = join(
      process.cwd(),
      "test-results",
      "color-comparison",
      timestamp
    );

    if (!existsSync(outputDir)) {
      mkdirSync(outputDir, { recursive: true });
    }

    console.log(`\n📁 Output directory: ${outputDir}\n`);

    // Create contexts for dev and prod
    const devContext = await browser.newContext();
    const prodContext = await browser.newContext();

    const devPage = await devContext.newPage();
    const prodPage = await prodContext.newPage();

    try {
      // Login to both environments
      console.log("🔐 Logging into DEV environment...");
      await login(devPage, DEV_URL);

      console.log("🔐 Logging into PROD environment...");
      await login(prodPage, PROD_URL);

      // Capture screenshots for each page
      for (const page of PAGES_TO_TEST) {
        console.log(`\n📸 Testing ${page.name} page...`);

        // Capture dev
        await capturePageInBothThemes(
          devPage,
          DEV_URL,
          page.name,
          page.path,
          outputDir,
          "dev"
        );

        // Capture prod
        await capturePageInBothThemes(
          prodPage,
          PROD_URL,
          page.name,
          page.path,
          outputDir,
          "prod"
        );
      }

      // Generate HTML comparison report
      generateComparisonReport(outputDir, timestamp);

      console.log(`\n✅ All screenshots captured successfully!`);
      console.log(`📊 Open comparison report: ${join(outputDir, "comparison.html")}\n`);
    } finally {
      await devContext.close();
      await prodContext.close();
    }
  });
});

// Helper function to generate HTML comparison report
function generateComparisonReport(outputDir: string, timestamp: string) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Theme Color Comparison - ${timestamp}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            background: #f5f5f5;
            padding: 2rem;
        }

        .container {
            max-width: 1800px;
            margin: 0 auto;
            background: white;
            padding: 2rem;
            border-radius: 8px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        }

        h1 {
            margin-bottom: 0.5rem;
            color: #cc0000;
        }

        .timestamp {
            color: #666;
            margin-bottom: 2rem;
            font-size: 0.9rem;
        }

        .legend {
            background: #f9f9f9;
            border: 1px solid #ddd;
            border-radius: 4px;
            padding: 1rem;
            margin-bottom: 2rem;
        }

        .legend h3 {
            margin-bottom: 0.5rem;
        }

        .legend-item {
            display: inline-block;
            margin-right: 2rem;
            margin-bottom: 0.5rem;
        }

        .legend-color {
            display: inline-block;
            width: 20px;
            height: 20px;
            vertical-align: middle;
            margin-right: 0.5rem;
            border: 1px solid #ccc;
        }

        .page-section {
            margin-bottom: 3rem;
        }

        .page-title {
            font-size: 1.5rem;
            margin-bottom: 1rem;
            color: #333;
            border-bottom: 2px solid #cc0000;
            padding-bottom: 0.5rem;
        }

        .comparison-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 1.5rem;
            margin-bottom: 2rem;
        }

        .screenshot-box {
            border: 1px solid #ddd;
            border-radius: 4px;
            overflow: hidden;
        }

        .screenshot-header {
            background: #f9f9f9;
            padding: 0.75rem;
            font-weight: 600;
            border-bottom: 1px solid #ddd;
        }

        .dev-header {
            background: #e3f2fd;
            color: #1976d2;
        }

        .prod-header {
            background: #e8f5e9;
            color: #388e3c;
        }

        .screenshot-box img {
            width: 100%;
            display: block;
        }

        .theme-divider {
            margin: 2rem 0;
            padding: 0.5rem;
            background: #fafafa;
            text-align: center;
            font-weight: 600;
            color: #666;
        }

        @media (max-width: 1200px) {
            .comparison-grid {
                grid-template-columns: 1fr;
            }
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>🎨 Theme & Color Comparison Report</h1>
        <div class="timestamp">Generated: ${timestamp}</div>

        <div class="legend">
            <h3>Color Reference (Expected Values)</h3>
            <div class="legend-item">
                <span class="legend-color" style="background: #cc0000;"></span>
                <strong>BNI Red:</strong> #cc0000
            </div>
            <div class="legend-item">
                <span class="legend-color" style="background: #4caf50;"></span>
                <strong>Traffic Green:</strong> #4caf50
            </div>
            <div class="legend-item">
                <span class="legend-color" style="background: #ff9800;"></span>
                <strong>Traffic Amber:</strong> #ff9800
            </div>
            <div class="legend-item">
                <span class="legend-color" style="background: #f44336;"></span>
                <strong>Traffic Red:</strong> #f44336
            </div>
            <div class="legend-item">
                <span class="legend-color" style="background: #9e9e9e;"></span>
                <strong>Traffic Grey:</strong> #9e9e9e
            </div>
        </div>

        ${PAGES_TO_TEST.map(
          (page) => `
        <div class="page-section">
            <h2 class="page-title">📄 ${page.name.replace(/-/g, " ").toUpperCase()}</h2>

            <h3>☀️ Light Mode</h3>
            <div class="comparison-grid">
                <div class="screenshot-box">
                    <div class="screenshot-header dev-header">DEV (localhost:3000)</div>
                    <img src="dev-${page.name}-light.png" alt="Dev ${page.name} Light Mode">
                </div>
                <div class="screenshot-box">
                    <div class="screenshot-header prod-header">PROD (kronos.letsdoitsmartly.com)</div>
                    <img src="prod-${page.name}-light.png" alt="Prod ${page.name} Light Mode">
                </div>
            </div>

            <div class="theme-divider">● ● ●</div>

            <h3>🌙 Dark Mode</h3>
            <div class="comparison-grid">
                <div class="screenshot-box">
                    <div class="screenshot-header dev-header">DEV (localhost:3000)</div>
                    <img src="dev-${page.name}-dark.png" alt="Dev ${page.name} Dark Mode">
                </div>
                <div class="screenshot-box">
                    <div class="screenshot-header prod-header">PROD (kronos.letsdoitsmartly.com)</div>
                    <img src="prod-${page.name}-dark.png" alt="Prod ${page.name} Dark Mode">
                </div>
            </div>
        </div>
        `
        ).join("\n")}

        <div style="margin-top: 3rem; padding-top: 2rem; border-top: 2px solid #ddd; color: #666; font-size: 0.9rem;">
            <p><strong>Review Instructions:</strong></p>
            <ul style="margin-left: 2rem; line-height: 1.8;">
                <li>Compare colors side-by-side for each page and theme</li>
                <li>Check that BNI Red (#cc0000) appears correctly in both themes</li>
                <li>Verify traffic light colors match exact brand guidelines</li>
                <li>Ensure skeleton loaders are visible in dark mode</li>
                <li>Look for any hardcoded colors that break in dark mode</li>
            </ul>
        </div>
    </div>
</body>
</html>`;

  writeFileSync(join(outputDir, "comparison.html"), html, "utf-8");
}
