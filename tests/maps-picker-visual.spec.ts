/**
 * Visual sanity check that the new MapsLocationPicker renders under both
 * Office and Residence address sections, with the geolocate button only on
 * Residence.
 */

import { test, expect, type Page } from "@playwright/test";

const PROFILE_URL = "/profile/test/test-member-1";

test.use({ viewport: { width: 720, height: 1400 } });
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

test("Office and Residence each render a MapsLocationPicker", async ({ page }) => {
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
    await page.waitForTimeout(300);
  }

  const pickers = page.locator('[data-testid="maps-location-picker"]');
  await expect(pickers).toHaveCount(2);

  // Office picker (first) should NOT have geolocate
  const office = pickers.first();
  await office.scrollIntoViewIfNeeded();
  const officeBox = await office.boundingBox();
  if (officeBox) {
    await page.screenshot({
      path: "test-results/maps-01-office.png",
      clip: { x: 0, y: Math.max(0, officeBox.y - 30), width: 720, height: officeBox.height + 60 },
    });
  }
  expect(
    await office.getByRole("button", { name: /current location/i }).isVisible().catch(() => false),
  ).toBe(false);
  await expect(office.getByRole("link", { name: /open google maps/i })).toBeVisible();

  // Residence picker (second) SHOULD have geolocate
  const residence = pickers.last();
  await residence.scrollIntoViewIfNeeded();
  const residenceBox = await residence.boundingBox();
  if (residenceBox) {
    await page.screenshot({
      path: "test-results/maps-02-residence.png",
      clip: { x: 0, y: Math.max(0, residenceBox.y - 30), width: 720, height: residenceBox.height + 60 },
    });
  }
  await expect(residence.getByRole("link", { name: /open google maps/i })).toBeVisible();
  await expect(residence.getByRole("button", { name: /current location|i'm at home/i })).toBeVisible();

  // Paste a coord pair into the Office picker → verify chip appears
  const officeInput = office.getByPlaceholder(/paste maps link/i);
  await officeInput.fill("23.0225, 72.5714");
  await page.waitForTimeout(300);
  await expect(office.getByText(/pinned at/i)).toBeVisible();
  if (officeBox) {
    await page.screenshot({
      path: "test-results/maps-03-office-after-paste.png",
      clip: { x: 0, y: Math.max(0, officeBox.y - 30), width: 720, height: officeBox.height + 60 },
    });
  }
});
