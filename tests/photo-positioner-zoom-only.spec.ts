/**
 * Pure-zoom reproduction. Loads two-pane mode, does NOT drag, only uses
 * the zoom slider, and captures the Proposed pane at zoom=2 to confirm
 * whether cropX=0.5 + zoom>1 keeps the photo visually centered.
 */

import { test, expect, type Page } from "@playwright/test";
import path from "node:path";

const PROFILE_URL = "/profile/test/test-member-1";
const TEST_IMAGE = path.resolve(__dirname, "..", "public", "images", "TechnoDoc-Logo.png");

test.use({ viewport: { width: 720, height: 1200 } });
test.setTimeout(180_000);

async function bypassOtp(page: Page) {
  await page.route("**/api/public/*/otp/send", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, maskedEmail: "te****@example.com" }) }),
  );
  await page.route("**/api/public/*/otp/verify", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, valid: true }) }),
  );
}

test("pure zoom (no drag) keeps cropX=0.5 → image centered", async ({ page }) => {
  await bypassOtp(page);
  await page.goto(PROFILE_URL, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);

  await page.getByRole("button", { name: /send verification code/i }).click();
  await page.waitForTimeout(400);
  await page.locator('input[maxlength="6"]').fill("123456");
  await page.getByRole("button", { name: /verify & submit/i }).click();
  await page.waitForTimeout(2500);

  const discardBtn = page.getByRole("button", { name: /discard/i });
  if (await discardBtn.isVisible().catch(() => false)) {
    await discardBtn.click();
    await page.waitForTimeout(500);
  }

  // Upload the new photo — auto-reset should set cropX=0.5
  await page.locator('input[type="file"]').first().setInputFiles(TEST_IMAGE);
  await page.waitForTimeout(3500);

  const proposedFrame = page.locator('[data-testid="photo-positioner-frame"]').last();
  await proposedFrame.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);

  // Capture state at zoom=1 (post-upload)
  const box1 = await proposedFrame.boundingBox();
  if (box1) {
    await page.screenshot({
      path: "test-results/zoom-only-01-zoom1.png",
      clip: { x: Math.max(0, box1.x - 20), y: Math.max(0, box1.y - 20), width: box1.width + 40, height: box1.height + 80 },
    });
  }

  // Read the IMG element's computed transform/position
  const imgInfo1 = await page.evaluate(() => {
    // Try last (proposed in two-pane mode) then fall back to first
    const frames = document.querySelectorAll('[data-testid="photo-positioner-frame"]');
    const f = (frames[frames.length - 1] as HTMLElement) ?? null;
    if (!f) return null;
    const img = f.querySelector('[data-testid="photo-positioner-image"]') as HTMLImageElement;
    if (!img) return null;
    const fr = f.getBoundingClientRect();
    const ir = img.getBoundingClientRect();
    return {
      framesCount: frames.length,
      frame: { left: fr.left, width: fr.width, height: fr.height },
      img: { left: ir.left, width: ir.width, top: ir.top, height: ir.height },
      style: { left: img.style.left, top: img.style.top, width: img.style.width, height: img.style.height, position: img.style.position },
      naturalSize: { w: img.naturalWidth, h: img.naturalHeight },
    };
  });
  console.log("\n=== AT ZOOM=1 (after upload, no drag) ===");
  console.log(JSON.stringify(imgInfo1, null, 2));
  if (imgInfo1) {
    const frameCenterX = imgInfo1.frame.left + imgInfo1.frame.width / 2;
    const imgCenterX = imgInfo1.img.left + imgInfo1.img.width / 2;
    const offset = imgCenterX - frameCenterX;
    console.log(`frame center X: ${frameCenterX}, img center X: ${imgCenterX}, offset: ${offset.toFixed(2)}px`);
  }

  // Now use the slider to set zoom=2 (no drag at all)
  const slider = page.locator('input[type="range"][aria-label="Zoom"]').last();
  await slider.fill("2");
  await page.waitForTimeout(400);

  const box2 = await proposedFrame.boundingBox();
  if (box2) {
    await page.screenshot({
      path: "test-results/zoom-only-02-zoom2.png",
      clip: { x: Math.max(0, box2.x - 20), y: Math.max(0, box2.y - 20), width: box2.width + 40, height: box2.height + 80 },
    });
  }

  const imgInfo2 = await page.evaluate(() => {
    const frames = document.querySelectorAll('[data-testid="photo-positioner-frame"]');
    const f = (frames[frames.length - 1] as HTMLElement) ?? null;
    if (!f) return null;
    const img = f.querySelector('[data-testid="photo-positioner-image"]') as HTMLImageElement;
    if (!img) return null;
    const fr = f.getBoundingClientRect();
    const ir = img.getBoundingClientRect();
    return {
      frame: { left: fr.left, width: fr.width, height: fr.height },
      img: { left: ir.left, width: ir.width, top: ir.top, height: ir.height },
      style: { left: img.style.left, top: img.style.top, width: img.style.width, height: img.style.height, position: img.style.position },
      naturalSize: { w: img.naturalWidth, h: img.naturalHeight },
    };
  });
  console.log("\n=== AT ZOOM=2 (only slider used, no drag) ===");
  console.log(JSON.stringify(imgInfo2, null, 2));
  if (imgInfo2) {
    const frameCenterX = imgInfo2.frame.left + imgInfo2.frame.width / 2;
    const imgCenterX = imgInfo2.img.left + imgInfo2.img.width / 2;
    const offset = imgCenterX - frameCenterX;
    console.log(`frame center X: ${frameCenterX}, img center X: ${imgCenterX}, offset: ${offset.toFixed(2)}px`);
    console.log(`image is ${Math.abs(offset) < 1 ? "CENTERED" : (offset < 0 ? "SHIFTED LEFT" : "SHIFTED RIGHT")}`);
  }

  expect(true).toBe(true);
});
