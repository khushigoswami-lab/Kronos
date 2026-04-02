/**
 * Test script: Scrape Chapter Roster Report from BNI Connect
 *
 * Run: cd worker && npx tsx src/test-roster.ts
 * Output: worker/test-output/roster.html, roster.png
 */

import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "fs";
import path from "path";

const BNI_USERNAME = "shahviral18@gmail.com";
const BNI_PASSWORD = "Common123";
const OUTPUT_DIR = path.join(__dirname, "..", "test-output");

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  console.log("Launching browser (headed)...");
  const browser = await chromium.launch({
    headless: false,
    slowMo: 500,
    args: ["--disable-blink-features=AutomationControlled"],
  });

  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  });

  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  try {
    // === 1. LOGIN ===
    console.log("1. Navigating to BNI login...");
    await page.goto("https://www.bniconnectglobal.com/login/", {
      waitUntil: "networkidle",
    });
    await sleep(2000);

    console.log("2. Filling credentials...");
    const usernameField = page.getByRole("textbox", { name: "Username" });
    await usernameField.click();
    await sleep(500);
    await usernameField.fill(BNI_USERNAME);
    await sleep(1000);

    const passwordField = page.getByRole("textbox", { name: "Password" });
    await passwordField.click();
    await sleep(500);
    await passwordField.fill(BNI_PASSWORD);
    await sleep(1000);

    console.log("3. Clicking Sign In...");
    await page.getByRole("button", { name: "Sign In" }).click();

    console.log("4. Waiting for dashboard...");
    await page.waitForURL("**/dashboard**", { timeout: 30000 });
    await sleep(3000);
    console.log("   Logged in! URL:", page.url());

    // === 2. NAVIGATE TO REPORTS ===
    console.log("5. Navigating to Reports → Chapter...");
    await page.goto(
      "https://www.bniconnectglobal.com/web/reports?tab=chapter",
      { waitUntil: "networkidle" }
    );
    await sleep(3000);

    await page.screenshot({
      path: path.join(OUTPUT_DIR, "01-reports-page.png"),
      fullPage: true,
    });
    console.log("   Screenshot: 01-reports-page.png");

    // === 3. CLICK CHAPTER ROSTER REPORT ===
    console.log("6. Clicking 'Chapter Roster Report'...");

    // Try clicking the report link
    const rosterLink = page.getByText("Chapter Roster Report", { exact: true });
    await rosterLink.click();
    await sleep(2000);

    await page.screenshot({
      path: path.join(OUTPUT_DIR, "02-roster-selected.png"),
      fullPage: true,
    });
    console.log("   Screenshot: 02-roster-selected.png");

    // === 4. SELECT "VIEW ON SCREEN" AND CLICK GO ===
    console.log("7. Selecting 'View on screen'...");

    // Click the "View on screen" radio button
    const viewOnScreen = page.getByText("View on screen");
    await viewOnScreen.click();
    await sleep(1000);

    await page.screenshot({
      path: path.join(OUTPUT_DIR, "03-view-on-screen.png"),
      fullPage: true,
    });
    console.log("   Screenshot: 03-view-on-screen.png");

    console.log("8. Clicking 'Go'...");
    const goButton = page.getByRole("button", { name: "Go" });
    await goButton.click();

    // Wait for the report to load — could be tables or a new page section
    console.log("9. Waiting for report to load...");
    await sleep(5000);

    // Wait for any table to appear
    try {
      await page.waitForSelector("table", { timeout: 15000 });
      console.log("   Tables found!");
    } catch {
      console.log("   No <table> found, checking for other content...");
    }

    await page.screenshot({
      path: path.join(OUTPUT_DIR, "04-roster-report.png"),
      fullPage: true,
    });
    console.log("   Screenshot: 04-roster-report.png");

    // === 5. CAPTURE HTML ===
    console.log("10. Capturing page HTML...");

    // Get the full page HTML
    const fullHtml = await page.content();
    writeFileSync(path.join(OUTPUT_DIR, "roster-full.html"), fullHtml);
    console.log("   Saved: roster-full.html");

    // Try to get just the report content area
    const tables = await page.$$("table");
    console.log(`   Found ${tables.length} tables on page`);

    for (let i = 0; i < tables.length; i++) {
      const tableHtml = await tables[i].innerHTML();
      writeFileSync(
        path.join(OUTPUT_DIR, `roster-table-${i + 1}.html`),
        `<table>${tableHtml}</table>`
      );
      console.log(
        `   Saved: roster-table-${i + 1}.html (${tableHtml.length} chars)`
      );
    }

    // Scroll down to capture any tables below the fold
    console.log("11. Scrolling to check for more content...");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await sleep(2000);

    await page.screenshot({
      path: path.join(OUTPUT_DIR, "05-roster-scrolled.png"),
      fullPage: true,
    });
    console.log("   Screenshot: 05-roster-scrolled.png");

    // Get all table headers to understand structure
    console.log("\n=== TABLE STRUCTURE ===");
    for (let i = 0; i < tables.length; i++) {
      const headers = await tables[i].$$eval("th", (ths) =>
        ths.map((th) => th.textContent?.trim() || "")
      );
      const rowCount = await tables[i].$$eval("tr", (trs) => trs.length);
      console.log(`Table ${i + 1}: ${rowCount} rows, headers: [${headers.join(", ")}]`);
    }

    console.log("\nDone! Check worker/test-output/ for results.");
  } catch (error) {
    console.error("ERROR:", error);
    await page.screenshot({
      path: path.join(OUTPUT_DIR, "error.png"),
      fullPage: true,
    });
    console.log("Error screenshot saved.");
  } finally {
    await sleep(3000);
    await browser.close();
  }
}

main().catch(console.error);
