/**
 * Visual capture of the photo positioner with Replace/Remove buttons visible.
 * Smaller viewport so the pill is fully on-screen for a clean screenshot.
 */

import { test, expect, type Page } from "@playwright/test";
import path from "node:path";

// Use publicToken (not slug) — the slug-based resolver is on a parallel
// branch (MR !88) that hasn't merged yet. Once it does, /profile/test works too.
const PROFILE_URL = "/profile/kR7xmP2qN4vW8L1y9bT3cFxx/test-member-1";
const TEST_IMAGE = path.resolve(__dirname, "..", "public", "images", "chapter-logo.png");

test.use({ viewport: { width: 480, height: 1400 } });
test.setTimeout(180_000);

async function bypassOtp(page: Page) {
  await page.route("**/api/public/*/otp/send", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, maskedEmail: "te****@example.com" }) }),
  );
  await page.route("**/api/public/*/otp/verify", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, valid: true }) }),
  );
}

test("clean visual capture", async ({ page }) => {
  await bypassOtp(page);
  await page.goto(PROFILE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  await page.getByRole("button", { name: /send verification code/i }).click();
  await page.waitForTimeout(400);
  await page.locator('input[maxlength="6"]').fill("123456");
  await page.getByRole("button", { name: /verify & submit/i }).click();
  await page.waitForTimeout(2000);

  // Upload
  await page.locator('input[type="file"]').first().setInputFiles(TEST_IMAGE);
  await page.waitForTimeout(3500);

  const frame = page.locator('[data-testid="photo-positioner-frame"]').first();
  await frame.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);

  // Hover to ensure any hover-revealed buttons appear, then full screenshot
  await frame.hover();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "test-results/visual-01-positioner-hover.png" });

  // Add a red overlay marking the elliptical visible area to make the
  // out-of-pill button position obvious in the screenshot.
  await page.evaluate(() => {
    const f = document.querySelector('[data-testid="photo-positioner-frame"]') as HTMLElement;
    if (!f) return;
    const r = f.getBoundingClientRect();
    const overlay = document.createElement("div");
    overlay.style.position = "fixed";
    overlay.style.left = `${r.left}px`;
    overlay.style.top = `${r.top}px`;
    overlay.style.width = `${r.width}px`;
    overlay.style.height = `${r.height}px`;
    overlay.style.borderRadius = "50%";
    overlay.style.border = "2px dashed red";
    overlay.style.pointerEvents = "none";
    overlay.style.zIndex = "9999";
    overlay.id = "_pill-overlay";
    document.body.appendChild(overlay);
  });
  await page.screenshot({ path: "test-results/visual-02-with-pill-overlay.png" });

  // Hover again to keep buttons visible, screenshot
  await frame.hover();
  await page.screenshot({ path: "test-results/visual-03-hover-with-overlay.png" });

  expect(true).toBe(true);
});
