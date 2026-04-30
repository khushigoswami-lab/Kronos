/**
 * Reproduces the user-reported symptoms after MR !95 landed:
 *  - Pending review badge appears to overlap the zoom slider area.
 *  - Zoom feels off-center because the wrapper around the badge contains the
 *    slider, so absolute bottom-3 sits BELOW the pill.
 *
 * Captures one focused screenshot of the Proposed pane with the badge,
 * controls, and slider all visible.
 */

import { test, expect, type Page } from "@playwright/test";
import path from "node:path";

const PROFILE_URL = "/profile/test/test-member-1";
const TEST_IMAGE = path.resolve(__dirname, "..", "public", "images", "TechnoDoc-Logo.png");

test.use({ viewport: { width: 480, height: 1200 } });
test.setTimeout(180_000);

async function bypassOtp(page: Page) {
  await page.route("**/api/public/*/otp/send", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, maskedEmail: "te****@example.com" }) }),
  );
  await page.route("**/api/public/*/otp/verify", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, valid: true }) }),
  );
}

test("badge + zoom focused capture", async ({ page }) => {
  await bypassOtp(page);
  await page.goto(PROFILE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  await page.getByRole("button", { name: /send verification code/i }).click();
  await page.waitForTimeout(400);
  await page.locator('input[maxlength="6"]').fill("123456");
  await page.getByRole("button", { name: /verify & submit/i }).click();
  await page.waitForTimeout(2500);

  // Discard any restored draft so we start clean
  const discardBtn = page.getByRole("button", { name: /discard/i });
  if (await discardBtn.isVisible().catch(() => false)) {
    await discardBtn.click();
    await page.waitForTimeout(500);
  }

  await page.locator('input[type="file"]').first().setInputFiles(TEST_IMAGE);
  await page.waitForTimeout(3500);

  // Find the PROPOSED pane's PhotoPositioner (second one if two-pane mode).
  const frames = page.locator('[data-testid="photo-positioner-frame"]');
  const proposedFrame = frames.last();
  await proposedFrame.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);

  const box = await proposedFrame.boundingBox();
  if (!box) {
    await page.screenshot({ path: "test-results/no-frame.png", fullPage: true });
    return;
  }

  // Capture frame + slider + everything below to bottom-of-card.
  await page.screenshot({
    path: "test-results/badge-zoom-01-current-state.png",
    clip: { x: 0, y: Math.max(0, box.y - 30), width: 480, height: Math.min(900, 1200 - Math.max(0, box.y - 30)) },
  });

  // Move slider to ~3 to see whether the image appears to "shift left"
  const slider = page.locator('input[type="range"][aria-label="Zoom"]').last();
  await slider.fill("3");
  await page.waitForTimeout(300);

  await page.screenshot({
    path: "test-results/badge-zoom-02-after-zoom-3x.png",
    clip: { x: 0, y: Math.max(0, box.y - 30), width: 480, height: Math.min(900, 1200 - Math.max(0, box.y - 30)) },
  });

  // Programmatic check on Pending badge position
  const badge = page.locator('[data-testid="photo-pending-badge"]').first();
  if (await badge.isVisible().catch(() => false)) {
    const bBox = await badge.boundingBox();
    const fBox = await proposedFrame.boundingBox();
    if (bBox && fBox) {
      const bCenterY = bBox.y + bBox.height / 2;
      const frameBottom = fBox.y + fBox.height;
      const distanceBelowFrame = bCenterY - frameBottom;
      console.log("\n=== PENDING BADGE POSITION ===");
      console.log(`badge center y: ${bCenterY}`);
      console.log(`pill frame bottom y: ${frameBottom}`);
      console.log(`badge is ${distanceBelowFrame > 0 ? "BELOW" : "INSIDE"} the pill frame (distance ${distanceBelowFrame}px)`);
    }
  }

  expect(true).toBe(true);
});
