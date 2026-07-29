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
  // Tracks the id of any layout created by a test in this file so it can be
  // deleted afterward — these specs can run with PROD_TEST=true (see
  // playwright.config.ts), so leftover "Automated Test …" layouts must not
  // accumulate in a real chapter's library.
  let createdLayoutId: string | null = null;

  test.beforeEach(async ({ page }) => {
    createdLayoutId = null;
    await loginAsAdmin(page);
  });

  test.afterEach(async ({ page }) => {
    if (!createdLayoutId) return;
    // DELETE archives the layout (isArchived: true) rather than hard-
    // deleting the row — that's enough to keep it out of the default
    // library listing (see master-layout/[id]/route.ts), which is the
    // actual goal: no accumulating "Automated Test …" rows in a real
    // chapter's visible library.
    await page
      .request.delete(`/api/master-layout/${createdLayoutId}`)
      .catch(() => {
        // Best-effort cleanup — don't fail the test run over teardown.
      });
    createdLayoutId = null;
  });

  test("+ Title button stays visible after adding, and adding it twice creates two independent Title slots", async ({
    page,
  }) => {
    await page.goto("/layouts");
    await page.waitForLoadState("networkidle");

    // Create a fresh Blank layout — the truly-blank flow (no templateKey)
    // shows the generic "Add a field" list (COMMON_FIELDS), which includes
    // a "+ Title" shortcut button.
    const newLayoutBtn = page.getByRole("button", { name: "New Slide Layout" });
    await expect(newLayoutBtn).toBeVisible({ timeout: 10000 });
    await newLayoutBtn.click();

    await expect(page.getByText("CHOOSE SLIDE LAYOUT TEMPLATE")).toBeVisible();
    await page.getByText("Blank", { exact: true }).first().click();

    const nameInput = page.getByLabel("Layout Name");
    await nameInput.fill("Automated Test Multi-Field Layout");

    const [createResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.request().method() === "POST" && res.url().endsWith("/api/master-layout"),
      ),
      page.getByRole("button", { name: "Create Layout" }).click(),
    ]);
    const created = (await createResponse.json()) as { layout: { id: string } };
    createdLayoutId = created.layout.id;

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

    // Verify the real outcome, not just button presence: save the document
    // and inspect the actual payload sent to the server for two distinct
    // "title" slots. Canvas content is Konva (rendered to a single <canvas>
    // element), so DOM assertions can't see individual slots — the save
    // payload is the least-fragile way to confirm the document model
    // actually holds two independent Title slots rather than one slot that
    // was clicked twice.
    const [saveResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "PATCH" &&
          /\/api\/master-layout\//.test(res.url()),
      ),
      page.getByTitle("Save changes").click(),
    ]);
    expect(saveResponse.ok()).toBe(true);

    const requestBody = saveResponse.request().postDataJSON() as {
      document?: { slots?: Array<{ kind: string }> };
    };
    const titleSlots = (requestBody.document?.slots ?? []).filter(
      (slot) => slot.kind === "title",
    );
    expect(titleSlots.length).toBe(2);
  });
});
