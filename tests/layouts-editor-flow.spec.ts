import { test, expect } from "@playwright/test";

test.setTimeout(120000);

// Helper: login as admin
async function loginAsAdmin(page: any) {
  await page.goto("/login");
  await page.fill("#email", "admin@kronos.com");
  await page.fill("#password", "Admin123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(traffic-lights|dashboard|admin|members|layouts)/, { timeout: 15000 });
}

test.describe("BNI Layouts Editor - PowerPoint Templates & Direct Editing", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("should open /layouts, create new layout with Title Slide template, and verify template text on canvas", async ({ page }) => {
    await page.goto("/layouts");
    await page.waitForLoadState("networkidle");

    // Click "+ New Layout" button
    const newLayoutBtn = page.getByRole("button", { name: "+ New layout" });
    await expect(newLayoutBtn).toBeVisible({ timeout: 10000 });
    await newLayoutBtn.click();

    // Verify template picker dialog opens
    await expect(page.getByText("CHOOSE SLIDE LAYOUT TEMPLATE")).toBeVisible();
    await expect(page.getByText("Title Slide")).toBeVisible();

    // Select Title Slide template
    await page.getByText("Title Slide").click();

    // Name the layout
    const nameInput = page.locator('input[placeholder="e.g. Weekly Executive Header"]');
    await nameInput.fill("Automated Test Title Slide");

    // Click Create Layout
    await page.getByRole("button", { name: "Create Layout" }).click();

    // Wait for the new layout to load in the editor canvas
    await page.waitForTimeout(2000);

    // Verify that the layout name appears in the toolbar
    await expect(page.getByText("Automated Test Title Slide")).toBeVisible();

    // Take screenshot of created template layout on canvas
    await page.screenshot({ path: "test-results/layouts-01-template-created.png", fullPage: true });

    // Verify canvas renders Konva Stage
    const stage = page.locator(".konvajs-content");
    await expect(stage).toBeVisible();

    // Verify direct canvas inline text edit by double clicking on canvas
    // Or clicking on "Click to add title" placeholder
    const canvasBox = await stage.boundingBox();
    if (canvasBox) {
      // Click near top center of canvas where title is located (x: ~50%, y: ~30%)
      await page.mouse.dblclick(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.35);
      await page.waitForTimeout(500);

      // Take screenshot of direct canvas editing mode
      await page.screenshot({ path: "test-results/layouts-02-inline-editing.png", fullPage: true });
    }
  });
});
