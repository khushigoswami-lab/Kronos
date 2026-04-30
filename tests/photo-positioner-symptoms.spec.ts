/**
 * Symptom-confirmation test for the member-photo positioner. Drives a real
 * Chromium browser against the local dev server and captures screenshots at
 * each interaction point.
 */

import { test, expect, type Page } from "@playwright/test";
import path from "node:path";

const PROFILE_URL = "/profile/kR7xmP2qN4vW8L1y9bT3cFxx/test-member-1";
const TEST_IMAGE = path.resolve(__dirname, "..", "public", "images", "chapter-logo.png");

test.setTimeout(180_000);

async function bypassOtp(page: Page) {
  await page.route("**/api/public/*/otp/send", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, maskedEmail: "te****@example.com" }),
    }),
  );
  await page.route("**/api/public/*/otp/verify", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, valid: true }),
    }),
  );
}

test("photo positioner — symptom investigation", async ({ page }) => {
  await bypassOtp(page);
  await page.goto(PROFILE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  // Step 1: click Send Verification Code
  await page.getByRole("button", { name: /send verification code/i }).click();
  await page.waitForTimeout(500);

  // Step 2: enter 6-digit code in the single text input
  const otpInput = page.locator('input[maxlength="6"]');
  await otpInput.fill("123456");
  await page.getByRole("button", { name: /verify & submit/i }).click();

  // Wait for modal to close & form to unlock
  await page.waitForTimeout(2000);
  await page.screenshot({ path: "test-results/02-form-unlocked.png", fullPage: true });

  // Find the photo positioner
  const photoFrame = page.locator('[data-testid="photo-positioner-frame"]').first();
  await photoFrame.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);

  let box = await photoFrame.boundingBox();
  if (box) {
    await page.screenshot({
      path: "test-results/03-photo-block-empty.png",
      clip: clip(box, 40, 120),
    });
  }

  // ── Upload photo via the hidden file input ──────────────────────────────
  const fileInputs = page.locator('input[type="file"]');
  await fileInputs.first().setInputFiles(TEST_IMAGE);
  await page.waitForTimeout(3500); // upload + render

  await photoFrame.scrollIntoViewIfNeeded();
  box = await photoFrame.boundingBox();
  if (!box) {
    console.log("PHOTO FRAME NOT FOUND after upload");
    await page.screenshot({ path: "test-results/03b-frame-missing.png", fullPage: true });
    return;
  }

  await page.screenshot({
    path: "test-results/04-photo-with-controls.png",
    clip: clip(box, 40, 160),
  });

  // Hover to see if anything appears differently
  await photoFrame.hover();
  await page.waitForTimeout(200);
  await page.screenshot({
    path: "test-results/05-photo-hover.png",
    clip: clip(box, 40, 160),
  });

  // ── Drag pan ────────────────────────────────────────────────────────────
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 40, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  box = (await photoFrame.boundingBox())!;
  await page.screenshot({
    path: "test-results/06-after-drag.png",
    clip: clip(box, 40, 160),
  });

  // ── Zoom slider ─────────────────────────────────────────────────────────
  const zoomSlider = page.locator('input[type="range"][aria-label="Zoom"]').first();
  let beforeSliderZoom = "?";
  let afterSliderZoom = "?";
  if (await zoomSlider.isVisible().catch(() => false)) {
    beforeSliderZoom = await zoomSlider.inputValue();
    await zoomSlider.fill("3");
    await page.waitForTimeout(200);
    afterSliderZoom = await zoomSlider.inputValue();
    box = (await photoFrame.boundingBox())!;
    await page.screenshot({
      path: "test-results/07-after-zoom-slider-3x.png",
      clip: clip(box, 40, 160),
    });
  }

  // ── Wheel zoom (expected NOT implemented) ───────────────────────────────
  const beforeWheelSlider = await zoomSlider.inputValue().catch(() => "?");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(300);
  const afterWheelSlider = await zoomSlider.inputValue().catch(() => "?");
  box = (await photoFrame.boundingBox())!;
  await page.screenshot({
    path: "test-results/08-after-wheel.png",
    clip: clip(box, 40, 160),
  });

  // ── Cursor style ────────────────────────────────────────────────────────
  const cursorIdle = await photoFrame.evaluate((el) => getComputedStyle(el).cursor);
  await photoFrame.hover();
  const cursorHover = await photoFrame.evaluate((el) => getComputedStyle(el).cursor);

  // ── Replace / Remove button visibility check ────────────────────────────
  // Find the buttons by aria-label
  const replaceBtn = page.getByRole("button", { name: "Replace" }).first();
  const removeBtn = page.getByRole("button", { name: "Remove" }).first();
  const replaceBox = await replaceBtn.boundingBox().catch(() => null);
  const removeBox = await removeBtn.boundingBox().catch(() => null);

  // Are the buttons inside the frame's bounding rect at all?
  function within(b: { x: number; y: number; width: number; height: number } | null, frame: { x: number; y: number; width: number; height: number }) {
    if (!b) return null;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    return {
      cx, cy,
      insideFrame: cx >= frame.x && cx <= frame.x + frame.width && cy >= frame.y && cy <= frame.y + frame.height,
      // is it in the masked corner of a pill (rounded-full)?
      // Pill ellipse: ((cx - centerX)/halfW)^2 + ((cy - centerY)/halfH)^2 <= 1
      insideEllipse: (() => {
        const ex = frame.x + frame.width / 2;
        const ey = frame.y + frame.height / 2;
        const a = frame.width / 2;
        const bb = frame.height / 2;
        const dx = (cx - ex) / a;
        const dy = (cy - ey) / bb;
        return dx * dx + dy * dy <= 1;
      })(),
    };
  }

  const repPos = within(replaceBox, box);
  const remPos = within(removeBox, box);

  console.log("\n=== PHOTO POSITIONER SYMPTOM REPORT ===");
  console.log(`Cursor (idle):  ${cursorIdle}`);
  console.log(`Cursor (hover): ${cursorHover}`);
  console.log(`Slider zoom test: ${beforeSliderZoom} → ${afterSliderZoom} (works=${beforeSliderZoom !== afterSliderZoom})`);
  console.log(`Wheel zoom test:  ${beforeWheelSlider} → ${afterWheelSlider} (works=${beforeWheelSlider !== afterWheelSlider})`);
  console.log("Frame box:", box);
  console.log("Replace button position:", replaceBox, repPos);
  console.log("Remove button position:", removeBox, remPos);

  expect(true).toBe(true);
});

function clip(b: { x: number; y: number; width: number; height: number }, padX: number, padBelow: number) {
  return {
    x: Math.max(0, b.x - padX / 2),
    y: Math.max(0, b.y - 20),
    width: b.width + padX,
    height: b.height + padBelow,
  };
}
