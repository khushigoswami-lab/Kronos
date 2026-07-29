import { test, expect } from "@playwright/test";

test.setTimeout(120000);

// Helper: login as admin — mirrors tests/layouts-editor-flow.spec.ts.
async function loginAsAdmin(page: any) {
  await page.goto("/login");
  await page.fill("#email", "admin@kronos.com");
  await page.fill("#password", "Admin123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(traffic-lights|dashboard|admin|members|layouts)/, { timeout: 15000 });
}

test.describe("BNI Layouts Editor - Add a field allows repeats", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("+ Title button stays visible after adding, so the same field can be added more than once", async ({
    page,
  }) => {
    await page.goto("/layouts");
    await page.waitForLoadState("networkidle");

    // Create a fresh Blank layout — the truly-blank flow (no templateKey)
    // shows the generic "Add a field" list (COMMON_FIELDS), which includes
    // a "+ Title" shortcut button.
    const newLayoutBtn = page.getByRole("button", { name: "+ New layout" });
    await expect(newLayoutBtn).toBeVisible({ timeout: 10000 });
    await newLayoutBtn.click();

    await expect(page.getByText("CHOOSE SLIDE LAYOUT TEMPLATE")).toBeVisible();
    await page.getByText("Blank", { exact: true }).click();

    const nameInput = page.locator('input[placeholder="e.g. Weekly Executive Header"]');
    await nameInput.fill("Automated Test Multi-Field Layout");
    await page.getByRole("button", { name: "Create Layout" }).click();

    // Wait for the new layout to load in the editor canvas.
    await page.waitForTimeout(2000);
    await expect(page.getByText("Automated Test Multi-Field Layout")).toBeVisible();

    // With nothing selected on the canvas, the right rail's Background
    // Inspector shows the "Add a field" section.
    const addTitleBtn = page.getByRole("button", { name: /^\+ Title/ });
    await expect(addTitleBtn).toBeVisible();

    // Click once — before the fix, this would place a "title" slot and
    // remove "+ Title" from the list entirely (the `placedNames` filter),
    // making the button impossible to click again.
    await addTitleBtn.click();

    // Click the background/empty canvas area to deselect the newly-added
    // slot and return to the "Add a field" list.
    await page.locator(".editor-canvas-backdrop").click({ position: { x: 5, y: 5 } });

    // The button must still be visible — the whole point of this fix.
    await expect(addTitleBtn).toBeVisible();

    // And it must still be clickable, adding a second Title instance
    // without error.
    await addTitleBtn.click();
    await page.locator(".editor-canvas-backdrop").click({ position: { x: 5, y: 5 } });
    await expect(addTitleBtn).toBeVisible();
  });
});
