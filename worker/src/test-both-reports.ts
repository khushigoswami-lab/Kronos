/**
 * Test script: Scrape Chapter Roster + Member Training reports from BNI Connect
 *
 * Run: cd worker && npx tsx src/test-both-reports.ts
 * Output: worker/test-output/member-data.json
 */

import { chromium, Frame } from "playwright";
import { writeFileSync, mkdirSync } from "fs";
import path from "path";
import { parseChapterRoster } from "./parsers/roster-parser";
import { parseMemberTraining } from "./parsers/training-parser";

const BNI_USERNAME = "shahviral18@gmail.com";
const BNI_PASSWORD = "Common123";
const OUTPUT_DIR = path.join(__dirname, "..", "test-output");

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function getEndOfNextMonth(): string {
  const now = new Date();
  // Next month
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0);
  const dd = String(nextMonth.getDate()).padStart(2, "0");
  const mm = String(nextMonth.getMonth() + 1).padStart(2, "0");
  const yyyy = nextMonth.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

async function getReportFrame(page: any): Promise<Frame | null> {
  // Reports load inside an iframe — find it
  await sleep(3000);
  const frames = page.frames();
  for (const frame of frames) {
    try {
      const hasTable = await frame.$("table[id*='bookmark']");
      if (hasTable) return frame;
    } catch {
      // frame may be detached
    }
  }

  // Try waiting longer
  await sleep(5000);
  const frames2 = page.frames();
  for (const frame of frames2) {
    try {
      const hasTable = await frame.$("table[id*='bookmark']");
      if (hasTable) return frame;
    } catch {}
  }

  return null;
}

async function extractMemberTable(
  frame: Frame,
  outputPrefix: string
): Promise<string> {
  // Get ALL tables in the frame
  const tables = await frame.$$("table");
  console.log(`  Found ${tables.length} tables in iframe`);

  // Find the table that has "Classification" or "Company Name" or "Email" or "Join Date" in headers
  for (let i = 0; i < tables.length; i++) {
    const html = await tables[i].evaluate((el: Element) => el.outerHTML);
    const headerText = html.toLowerCase();

    if (
      headerText.includes("classification") ||
      headerText.includes("company name") ||
      headerText.includes("join date") ||
      headerText.includes("email")
    ) {
      // Check it has data rows (at least a few <td colspan="2">)
      const colspanCount = (html.match(/colspan="2"/g) || []).length;
      if (colspanCount >= 2) {
        writeFileSync(
          path.join(OUTPUT_DIR, `${outputPrefix}-table.html`),
          html
        );
        console.log(
          `  Found member data table ${i} (${html.length} chars, ${colspanCount} member rows)`
        );
        return html;
      }
    }
  }

  // Fallback: dump all tables for inspection
  console.log("  No matching table found. Dumping all tables...");
  for (let i = 0; i < tables.length; i++) {
    const html = await tables[i].evaluate((el: Element) => el.outerHTML);
    const id = await tables[i].getAttribute("id");
    writeFileSync(
      path.join(OUTPUT_DIR, `${outputPrefix}-table-${i}-${id || "noid"}.html`),
      html
    );
    console.log(
      `  Saved ${outputPrefix}-table-${i}-${id || "noid"}.html (${html.length} chars)`
    );
  }

  return "";
}

async function main() {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  console.log("Launching browser (headed)...");
  const browser = await chromium.launch({
    headless: false,
    slowMo: 300,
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
    console.log("\n=== LOGIN ===");
    console.log("Navigating to BNI login...");
    await page.goto("https://www.bniconnectglobal.com/login/", {
      waitUntil: "networkidle",
    });
    await sleep(2000);

    console.log("Filling credentials...");
    await page.getByRole("textbox", { name: "Username" }).click();
    await sleep(500);
    await page.getByRole("textbox", { name: "Username" }).fill(BNI_USERNAME);
    await sleep(1000);
    await page.getByRole("textbox", { name: "Password" }).click();
    await sleep(500);
    await page.getByRole("textbox", { name: "Password" }).fill(BNI_PASSWORD);
    await sleep(1000);

    console.log("Clicking Sign In...");
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForURL("**/dashboard**", { timeout: 30000 });
    await sleep(3000);
    console.log("Logged in! URL:", page.url());

    // =========================================
    // === 2. CHAPTER ROSTER REPORT ===
    // =========================================
    console.log("\n=== CHAPTER ROSTER REPORT ===");
    console.log("Navigating to Reports...");
    await page.goto(
      "https://www.bniconnectglobal.com/web/reports?tab=chapter",
      { waitUntil: "networkidle" }
    );
    await sleep(3000);

    console.log("Clicking 'Chapter Roster Report'...");
    await page.getByText("Chapter Roster Report", { exact: true }).click();
    await sleep(2000);

    console.log("Selecting 'View on screen' and clicking Go...");
    await page.getByText("View on screen").click();
    await sleep(1000);
    await page.getByRole("button", { name: "Go" }).click();
    await sleep(5000);

    // Find the iframe containing the report
    console.log("Looking for report iframe...");
    const rosterFrame = await getReportFrame(page);

    let rosterHtml = "";
    if (rosterFrame) {
      console.log("Found iframe! Searching for member data table...");
      rosterHtml = await extractMemberTable(rosterFrame, "roster");
    } else {
      console.log("No iframe found!");
    }

    await page.screenshot({
      path: path.join(OUTPUT_DIR, "roster-report.png"),
      fullPage: true,
    });

    // Close the report modal/dialog if there's a close button
    try {
      const closeBtn = await page.$('button:has-text("Close")');
      if (closeBtn) {
        await closeBtn.click();
        await sleep(1000);
      }
    } catch {}

    // =========================================
    // === 3. MEMBER TRAINING REPORT ===
    // =========================================
    console.log("\n=== MEMBER TRAINING REPORT ===");

    // Navigate back to reports page
    console.log("Navigating to Reports...");
    await page.goto(
      "https://www.bniconnectglobal.com/web/reports?tab=chapter",
      { waitUntil: "networkidle" }
    );
    await sleep(3000);

    console.log("Clicking 'Member Training Report'...");
    await page.getByText("Member Training Report", { exact: true }).click();
    await sleep(2000);

    // Set start date to 01/01/2011
    console.log("Setting start date to 01/01/2011...");
    const startDateInput = page.locator('input[id*="startDate"], input[name*="startDate"]').first();
    if (await startDateInput.count() > 0) {
      await startDateInput.click({ clickCount: 3 });
      await startDateInput.fill("01/01/2011");
    } else {
      // Try by label
      const startField = page.getByLabel("Start date");
      if (await startField.count() > 0) {
        await startField.click({ clickCount: 3 });
        await startField.fill("01/01/2011");
      } else {
        // Try finding any date input near "Start date" text
        console.log("  Trying to find start date input by position...");
        const inputs = page.locator('input[type="text"]');
        const count = await inputs.count();
        for (let i = 0; i < count; i++) {
          const val = await inputs.nth(i).inputValue().catch(() => "");
          if (val.includes("/") && val.length >= 8) {
            console.log(`  Found date input ${i}: "${val}"`);
            if (i === 0 || val.startsWith("01/")) {
              await inputs.nth(i).click({ clickCount: 3 });
              await inputs.nth(i).fill("01/01/2011");
              console.log("  Set start date");
              break;
            }
          }
        }
      }
    }
    await sleep(1000);

    // Set end date to end of next month
    const endDate = getEndOfNextMonth();
    console.log(`Setting end date to ${endDate}...`);
    const endDateInput = page.locator('input[id*="endDate"], input[name*="endDate"]').first();
    if (await endDateInput.count() > 0) {
      await endDateInput.click({ clickCount: 3 });
      await endDateInput.fill(endDate);
    } else {
      const endField = page.getByLabel("End date");
      if (await endField.count() > 0) {
        await endField.click({ clickCount: 3 });
        await endField.fill(endDate);
      } else {
        console.log("  Trying to find end date input by position...");
        const inputs = page.locator('input[type="text"]');
        const count = await inputs.count();
        for (let i = 0; i < count; i++) {
          const val = await inputs.nth(i).inputValue().catch(() => "");
          if (val.includes("/") && val.length >= 8) {
            console.log(`  Found date input ${i}: "${val}"`);
            if (i === 1 || val.startsWith("31/")) {
              await inputs.nth(i).click({ clickCount: 3 });
              await inputs.nth(i).fill(endDate);
              console.log("  Set end date");
              break;
            }
          }
        }
      }
    }
    await sleep(1000);

    // Event Types should already be "*Member Success Program" — verify
    console.log("Verifying Event Type is '*Member Success Program'...");
    await page.screenshot({
      path: path.join(OUTPUT_DIR, "training-before-go.png"),
      fullPage: true,
    });

    // Select "View on screen"
    console.log("Selecting 'View on screen' and clicking Go...");
    await page.getByText("View on screen").click();
    await sleep(1000);
    await page.getByRole("button", { name: "Go" }).click();

    // This report may take longer to load (large date range)
    console.log("Waiting for report to load (may take a while)...");
    await sleep(10000);

    // Find the iframe
    console.log("Looking for report iframe...");
    const trainingFrame = await getReportFrame(page);

    let trainingHtml = "";
    if (trainingFrame) {
      console.log("Found iframe! Searching for member data table...");
      trainingHtml = await extractMemberTable(trainingFrame, "training");
    } else {
      console.log("No iframe found!");
    }

    await page.screenshot({
      path: path.join(OUTPUT_DIR, "training-report.png"),
      fullPage: true,
    });

    // =========================================
    // === 4. PARSE AND MERGE ===
    // =========================================
    console.log("\n=== PARSING ===");

    const rosterMembers = rosterHtml
      ? parseChapterRoster(rosterHtml)
      : [];
    console.log(`Roster: parsed ${rosterMembers.length} members`);

    const trainingMembers = trainingHtml
      ? parseMemberTraining(trainingHtml)
      : [];
    console.log(`Training: parsed ${trainingMembers.length} unique members`);

    // Merge by name
    console.log("\n=== MERGING ===");
    const merged: Record<
      string,
      {
        name: string;
        company?: string;
        classification?: string;
        phone?: string;
        email?: string;
        joinDate?: string;
      }
    > = {};

    for (const m of rosterMembers) {
      merged[m.name] = {
        name: m.name,
        company: m.company,
        classification: m.classification,
        phone: m.phone,
      };
    }

    for (const m of trainingMembers) {
      if (merged[m.name]) {
        merged[m.name].email = m.email;
        merged[m.name].joinDate = m.joinDate;
        // Use training phone if roster didn't have one
        if (!merged[m.name].phone) {
          merged[m.name].phone = m.phone;
        }
      } else {
        merged[m.name] = {
          name: m.name,
          email: m.email,
          joinDate: m.joinDate,
          phone: m.phone,
        };
      }
    }

    const mergedArray = Object.values(merged).sort((a, b) =>
      a.name.localeCompare(b.name)
    );

    writeFileSync(
      path.join(OUTPUT_DIR, "member-data.json"),
      JSON.stringify(mergedArray, null, 2)
    );
    console.log(`\nSaved member-data.json (${mergedArray.length} members)`);

    // Print summary
    console.log("\n=== SUMMARY ===");
    console.log(`Total merged members: ${mergedArray.length}`);
    console.log(`With company: ${mergedArray.filter((m) => m.company).length}`);
    console.log(`With classification: ${mergedArray.filter((m) => m.classification).length}`);
    console.log(`With email: ${mergedArray.filter((m) => m.email).length}`);
    console.log(`With phone: ${mergedArray.filter((m) => m.phone).length}`);
    console.log(`With joinDate: ${mergedArray.filter((m) => m.joinDate).length}`);

    // Print first 5 as sample
    console.log("\n=== SAMPLE (first 5) ===");
    for (const m of mergedArray.slice(0, 5)) {
      console.log(JSON.stringify(m, null, 2));
    }

    // Check for roster-only and training-only members
    const rosterNames = new Set(rosterMembers.map((m) => m.name));
    const trainingNames = new Set(trainingMembers.map((m) => m.name));
    const rosterOnly = rosterMembers.filter((m) => !trainingNames.has(m.name));
    const trainingOnly = trainingMembers.filter((m) => !rosterNames.has(m.name));

    if (rosterOnly.length > 0) {
      console.log(`\n⚠ ${rosterOnly.length} members in Roster but NOT in Training:`);
      rosterOnly.forEach((m) => console.log(`  - ${m.name}`));
    }
    if (trainingOnly.length > 0) {
      console.log(`\n⚠ ${trainingOnly.length} members in Training but NOT in Roster:`);
      trainingOnly.forEach((m) => console.log(`  - ${m.name}`));
    }

    console.log("\nDone! Check worker/test-output/ for all files.");
  } catch (error) {
    console.error("ERROR:", error);
    await page.screenshot({
      path: path.join(OUTPUT_DIR, "error.png"),
      fullPage: true,
    });
  } finally {
    await sleep(3000);
    await browser.close();
  }
}

main().catch(console.error);
