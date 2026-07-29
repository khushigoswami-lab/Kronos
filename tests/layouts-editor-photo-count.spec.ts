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
    // The factory-default layouts (named "Default — <templateKey>") are no
    // longer auto-seeded on first /layouts mount — auto-bootstrap was
    // removed (see useLayoutLibrary.ts), admins now create their first
    // layout explicitly via "+ New Slide Layout". Call the idempotent
    // bootstrap endpoint directly so this test doesn't depend on which
    // chapter/environment it happens to run against — it's a no-op if the
    // layouts already exist.
    //
    // Skip this write entirely against production (PROD_TEST=true, see
    // playwright.config.ts) — a real chapter's library may deliberately
    // never have been bootstrapped, and this suite has no teardown for the
    // 26 layouts bootstrap would create there.
    if (process.env.PROD_TEST !== "true") {
      const res = await page.request.post("/api/master-layout/bootstrap");
      expect(res.ok()).toBeTruthy();
    }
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

    // The default preview count is 8, so the last ("8") button starts out
    // styled as the active option. Capture that "active" background color,
    // then click "1" and confirm the SAME color moves to the "1" button and
    // off "8" — i.e. previewCount actually became 1, rather than snapping
    // back up to some floor (the bug: a stale `Math.max(2, …)` clamp in
    // LayoutsEditor.tsx meant clicking "1" silently re-selected "2").
    const oneBtn = countButtons.first();
    const eightBtn = countButtons.nth(7);
    const activeColor = await eightBtn.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    await expect(oneBtn).not.toHaveCSS("background-color", activeColor);

    await oneBtn.click();

    await expect(oneBtn).toHaveCSS("background-color", activeColor);
    await expect(eightBtn).not.toHaveCSS("background-color", activeColor);
  });
});
