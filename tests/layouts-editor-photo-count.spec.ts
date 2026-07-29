import { test, expect } from "@playwright/test";

test.setTimeout(120000);

// Helper: login as admin (mirrors tests/layouts-editor-flow.spec.ts)
async function loginAsAdmin(page: any) {
  await page.goto("/login");
  await page.fill("#email", "admin@kronos.com");
  await page.fill("#password", "Admin123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(traffic-lights|dashboard|admin|members|layouts)/, { timeout: 15000 });
}

test.describe("BNI Layouts Editor - Photo grid preview-people count", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("photo grid preview-people selector offers 1 through 8", async ({ page }) => {
    await page.goto("/layouts");
    await page.waitForLoadState("networkidle");

    // Open a default layout backed by a photo_grid-bearing template
    // (default layouts ship named "Default — <templateKey>", e.g. multi_person).
    const multiPersonEntry = page.getByText(/Default\s*[—-]\s*multi_person/i).first();
    await expect(multiPersonEntry).toBeVisible({ timeout: 10000 });
    await multiPersonEntry.click();

    await page.waitForLoadState("networkidle");
    const stage = page.locator(".konvajs-content");
    await expect(stage).toBeVisible({ timeout: 10000 });

    // Click around the canvas to find and select the photo_grid slot -
    // exact slot position is layout-dependent, so probe a few candidate
    // points until the "Preview people" inspector section appears.
    const box = await stage.boundingBox();
    expect(box).not.toBeNull();
    const candidates = [
      { x: 0.5, y: 0.4 },
      { x: 0.3, y: 0.4 },
      { x: 0.5, y: 0.6 },
      { x: 0.25, y: 0.5 },
    ];

    let found = false;
    for (const c of candidates) {
      if (!box) break;
      await page.mouse.click(box.x + box.width * c.x, box.y + box.height * c.y);
      await page.waitForTimeout(300);
      if (await page.getByText("Preview people").isVisible().catch(() => false)) {
        found = true;
        break;
      }
    }
    expect(found).toBe(true);

    const countButtons = page.getByText("Preview people").locator("..").locator("button");
    await expect(countButtons).toHaveCount(8);
    await expect(countButtons.first()).toHaveText("1");
  });
});
