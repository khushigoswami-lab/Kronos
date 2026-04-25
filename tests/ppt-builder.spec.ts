import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";

test.setTimeout(120000);

// Helper: login as admin
async function loginAsAdmin(page: any) {
  await page.goto("/login");
  await page.fill("#email", "admin@kronos.com");
  await page.fill("#password", "Admin123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/(traffic-lights|dashboard|admin|members)/, { timeout: 15000 });
}

test.describe("PPT Builder Page", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
  });

  test("should load PPT Builder page with Auto and Manual modes", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    // Page title
    await expect(page.locator("h1")).toContainText("PPT Builder");

    // Mode toggle buttons
    await expect(page.getByText("Auto Generate")).toBeVisible();
    await expect(page.getByText("Manual Builder")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-01-loaded.png", fullPage: true });
  });

  test("should show Auto Generate mode with role preview", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    // Auto Generate is default
    await expect(page.getByText("Meeting Date")).toBeVisible();
    await expect(page.getByText("Auto Generate PPT")).toBeVisible();

    // Wait for auto-fill preview to load
    await page.waitForTimeout(2000);

    // Check if role preview loaded (should show roles from seeded data)
    const preview = page.getByText("Auto-fill Preview");
    if (await preview.isVisible()) {
      await expect(page.getByText("President")).toBeVisible();
      await expect(page.getByText("Vice President")).toBeVisible();
    }

    await page.screenshot({ path: "test-results/ppt-builder-02-auto-mode.png", fullPage: true });
  });

  test("should switch to Manual Builder mode", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    // Click Manual Builder
    await page.getByText("Manual Builder").click();

    // Should show manual builder UI
    await expect(page.getByText("Choose Your Name")).toBeVisible();
    await expect(page.getByText("Choose Slide")).toBeVisible();

    // Should show section filter tabs
    await expect(page.getByText("Opening")).toBeVisible();
    await expect(page.getByText("Closing")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-03-manual-mode.png", fullPage: true });
  });

  test("should load member names in dropdown", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    // Switch to manual mode
    await page.getByText("Manual Builder").click();

    // Check member count label shows members found
    await page.waitForTimeout(2000);
    const label = page.locator("text=Select from members");
    await expect(label).toBeVisible();

    // The label should show count > 0
    const labelText = await label.textContent();
    expect(labelText).toContain("(");
    expect(labelText).not.toContain("(0)");

    await page.screenshot({ path: "test-results/ppt-builder-04-members-loaded.png" });
  });

  test("should filter slides by section", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    // Switch to manual mode
    await page.getByText("Manual Builder").click();
    await page.waitForTimeout(1000);

    // Click "Opening" filter
    await page.getByRole("button", { name: "Opening" }).click();
    await page.waitForTimeout(500);

    // Should show only Opening slides
    await expect(page.getByText("Welcome Slide")).toBeVisible();
    await expect(page.getByText("National Anthem")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-05-section-filter.png", fullPage: true });

    // Click "Closing" filter
    await page.getByRole("button", { name: "Closing" }).click();
    await page.waitForTimeout(500);

    // Should show Closing slides including Weekly Presentation
    await expect(page.getByText("Weekly Presentation")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-06-closing-section.png", fullPage: true });
  });

  test("should select a slide and show card editor", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    // Switch to manual mode
    await page.getByText("Manual Builder").click();
    await page.waitForTimeout(1000);

    // Click on "Welcome Slide"
    await page.getByText("Welcome Slide").click();
    await page.waitForTimeout(500);

    // Should show the card editor
    await expect(page.getByText("Card 1")).toBeVisible();
    await expect(page.getByText("Save Cards")).toBeVisible();
    await expect(page.getByText("Add Another Card")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-07-card-editor.png", fullPage: true });
  });

  test("should show Weekly Presentation with countdown timer", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    // Switch to manual mode
    await page.getByText("Manual Builder").click();
    await page.waitForTimeout(1000);

    // Filter to Closing section
    await page.getByRole("button", { name: "Closing" }).click();
    await page.waitForTimeout(500);

    // Click Weekly Presentation
    await page.getByText("Weekly Presentation").click();
    await page.waitForTimeout(500);

    // Should show the weekly presentation card with timer
    await expect(page.getByText("Presenter 1")).toBeVisible();
    await expect(page.getByText("Presenter Name")).toBeVisible();
    await expect(page.getByText("Company Name")).toBeVisible();
    await expect(page.getByText("Next Presenter")).toBeVisible();

    // Timer should show 30
    await expect(page.locator("text=30")).toBeVisible();

    // Timer controls
    await expect(page.getByRole("button", { name: /Start/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Reset/ })).toBeVisible();

    // Timer duration buttons
    await expect(page.getByRole("button", { name: "30s" })).toBeVisible();
    await expect(page.getByRole("button", { name: "45s" })).toBeVisible();
    await expect(page.getByRole("button", { name: "60s" })).toBeVisible();

    // Upload buttons
    await expect(page.getByRole("button", { name: /Photo/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Video/ })).toBeVisible();

    // Countdown overlay options
    await expect(page.getByText("Countdown Overlay Options")).toBeVisible();
    await expect(page.getByText("Position")).toBeVisible();
    await expect(page.getByText("Shape")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-08-weekly-presentation.png", fullPage: true });
  });

  test("should run countdown timer on Weekly Presentation", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    // Switch to manual mode
    await page.getByText("Manual Builder").click();
    await page.waitForTimeout(1000);

    // Filter to Closing, click Weekly Presentation
    await page.getByRole("button", { name: "Closing" }).click();
    await page.waitForTimeout(500);
    await page.getByText("Weekly Presentation").click();
    await page.waitForTimeout(500);

    // Start timer
    await page.getByRole("button", { name: /Start/ }).click();

    // Wait 3 seconds
    await page.waitForTimeout(3000);

    // Timer should be running (value should be ~27)
    await expect(page.getByText("Running")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-09-timer-running.png" });

    // Pause timer
    await page.getByRole("button", { name: /Pause/ }).click();
    await page.waitForTimeout(500);

    // Should show Resume button
    await expect(page.getByRole("button", { name: /Resume/ })).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-10-timer-paused.png" });

    // Reset timer
    await page.getByRole("button", { name: /Reset/ }).click();
    await page.waitForTimeout(500);

    // Should show Start button again and 30
    await expect(page.getByRole("button", { name: /Start/ })).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-11-timer-reset.png" });
  });

  test("should change timer duration", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    await page.getByText("Manual Builder").click();
    await page.waitForTimeout(1000);

    await page.getByRole("button", { name: "Closing" }).click();
    await page.waitForTimeout(500);
    await page.getByText("Weekly Presentation").click();
    await page.waitForTimeout(500);

    // Click 60s button
    await page.getByRole("button", { name: "60s" }).click();
    await page.waitForTimeout(500);

    // Timer should show 60
    await expect(page.locator("text=60")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-12-timer-60s.png" });

    // Click 45s button
    await page.getByRole("button", { name: "45s" }).click();
    await page.waitForTimeout(500);

    // Timer should show 45
    await expect(page.locator("text=45")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-13-timer-45s.png" });
  });

  test("should add and remove presenter cards", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    await page.getByText("Manual Builder").click();
    await page.waitForTimeout(1000);

    await page.getByRole("button", { name: "Closing" }).click();
    await page.waitForTimeout(500);
    await page.getByText("Weekly Presentation").click();
    await page.waitForTimeout(500);

    // Should have Presenter 1
    await expect(page.getByText("Presenter 1")).toBeVisible();

    // Add another card
    await page.getByText("Add Another Card").click();
    await page.waitForTimeout(500);

    // Should now have Presenter 2
    await expect(page.getByText("Presenter 2")).toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-14-two-presenters.png", fullPage: true });

    // Remove second presenter (click the trash icon on Presenter 2)
    const trashButtons = page.locator("button").filter({ has: page.locator("svg.lucide-trash-2") });
    await trashButtons.last().click();
    await page.waitForTimeout(500);

    // Presenter 2 should be gone
    await expect(page.getByText("Presenter 2")).not.toBeVisible();

    await page.screenshot({ path: "test-results/ppt-builder-15-one-presenter.png", fullPage: true });
  });

  test("should customize timer overlay options", async ({ page }) => {
    await page.goto("/ppt-builder");
    await page.waitForLoadState("networkidle");

    await page.getByText("Manual Builder").click();
    await page.waitForTimeout(1000);

    await page.getByRole("button", { name: "Closing" }).click();
    await page.waitForTimeout(500);
    await page.getByText("Weekly Presentation").click();
    await page.waitForTimeout(500);

    // Change position to top-left
    await page.getByRole("button", { name: "top left" }).click();
    await page.waitForTimeout(300);

    // Change shape to circle
    await page.getByRole("button", { name: "circle" }).click();
    await page.waitForTimeout(300);

    // Change text size to small
    await page.getByRole("button", { name: "small" }).click();
    await page.waitForTimeout(300);

    await page.screenshot({ path: "test-results/ppt-builder-16-overlay-options.png", fullPage: true });
  });
});

test.describe("PPT Builder API", () => {
  test("should return member names from /api/ppt/members", async ({ request }) => {
    const res = await request.get("/api/ppt/members");
    expect(res.ok()).toBeTruthy();

    const data = await res.json();
    expect(data.names).toBeDefined();
    expect(Array.isArray(data.names)).toBeTruthy();
    expect(data.names.length).toBeGreaterThan(0);
    expect(data.members).toBeDefined();
    expect(data.members.length).toBeGreaterThan(0);

    // Members carry identity + company context used by PPT slides
    const sample = data.members[0];
    expect(sample.firstName).toBeTruthy();
    expect(sample.lastName).toBeTruthy();
    expect(sample.company).toBeTruthy();
  });

  test("should return auto-generate preview from /api/ppt/auto-generate", async ({ request }) => {
    const res = await request.get("/api/ppt/auto-generate");
    expect(res.ok()).toBeTruthy();

    const data = await res.json();
    expect(data.members).toBeDefined();
    expect(data.byRole).toBeDefined();
    expect(data.byRole["President"]).toBeDefined();
    expect(data.byRole["Vice President"]).toBeDefined();
    expect(data.byRole["Visitor Host"]).toBeDefined();
    expect(data.roleSlideMap).toBeDefined();
  });

  test("should return meeting config from Flask service", async ({ request }) => {
    const res = await request.get("/api/ppt?action=meeting-config");
    expect(res.ok()).toBeTruthy();

    const data = await res.json();
    expect(data.slides).toBeDefined();
    expect(Array.isArray(data.slides)).toBeTruthy();
    expect(data.slides.length).toBeGreaterThan(40);

    // Check weekly presentation slide exists
    const weeklyPres = data.slides.find((s: any) => s.id === "slide_52_weekly_presentation");
    expect(weeklyPres).toBeDefined();
    expect(weeklyPres.template).toBe("weekly_presentation");
    expect(weeklyPres.multi).toBe(true);
  });

  test("should return templates from Flask service", async ({ request }) => {
    const res = await request.get("/api/ppt?action=templates");
    expect(res.ok()).toBeTruthy();

    const data = await res.json();
    expect(data.templates).toBeDefined();
    expect(data.templates).toContain("weekly_presentation");
    expect(data.templates).toContain("welcome");
    expect(data.templates).toContain("single_person");
  });
});
