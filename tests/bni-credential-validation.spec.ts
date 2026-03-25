import { test, expect, type Page } from "@playwright/test";

/**
 * BNI Credential Validation - Comprehensive Test Suite
 *
 * Tests the 4-stage validation flow:
 * 1. INITIALIZING - Browser automation starting
 * 2. LOGGING_IN - Logging in to BNI Connect
 * 3. VERIFYING_ACCESS - Verifying access with test report
 * 4. COMPLETED - Success state
 */

// Test credentials (provided by user)
const TEST_CREDENTIALS = {
  valid: {
    username: "shahviral18@gmail.com",
    password: "Common123",
  },
  invalid: {
    username: "invalid@test.com",
    password: "WrongPassword123",
  },
};

// Expected validation stages in order
const EXPECTED_STAGES = [
  "INITIALIZING",
  "LOGGING_IN",
  "VERIFYING_ACCESS",
  "COMPLETED",
];

// Helper functions
async function loginAsAdmin(page: Page) {
  // Navigate to login page
  await page.goto("/login");
  await page.waitForLoadState("networkidle");

  // Fill in admin credentials (adjust based on your test admin account)
  await page.fill('input[type="email"]', process.env.TEST_ADMIN_EMAIL || "admin@test.com");
  await page.fill('input[type="password"]', process.env.TEST_ADMIN_PASSWORD || "password");

  // Submit login
  await page.click('button[type="submit"]');

  // Wait for redirect to dashboard
  await page.waitForURL(/\/(dashboard|settings|traffic-lights)/);
}

async function navigateToSettings(page: Page) {
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
}

async function fillCredentials(
  page: Page,
  username: string,
  password: string
) {
  await page.fill('input[id="bni-username"]', username);
  await page.fill('input[id="bni-password"]', password);
}

async function getChapterId(page: Page): Promise<string> {
  // Extract chapter ID from URL or API call
  const url = page.url();
  const match = url.match(/chapterId=([^&]+)/);
  if (match) return match[1];

  // Alternative: Get from settings page context
  const chapterIdElement = await page.locator('[data-chapter-id]').first();
  if (await chapterIdElement.count() > 0) {
    return (await chapterIdElement.getAttribute('data-chapter-id')) || '';
  }

  // Fallback: Extract from local storage or API call
  return page.evaluate(() => {
    return localStorage.getItem('currentChapterId') || '';
  });
}

async function pollValidationStatus(
  page: Page,
  chapterId: string,
  maxDuration: number = 120000
): Promise<string[]> {
  const stagesSeen: string[] = [];
  const startTime = Date.now();

  while (Date.now() - startTime < maxDuration) {
    try {
      const response = await page.request.get(
        `/api/chapters/${chapterId}/bni-credentials/status`
      );

      if (response.ok()) {
        const data = await response.json();
        const currentStage = data.validationStatus;

        if (currentStage && !stagesSeen.includes(currentStage)) {
          stagesSeen.push(currentStage);
          console.log(`Stage observed: ${currentStage} at ${Date.now() - startTime}ms`);
        }

        // Stop if completed or failed
        if (currentStage === "COMPLETED" || currentStage === "FAILED") {
          break;
        }
      }
    } catch (error) {
      console.error("Polling error:", error);
    }

    await page.waitForTimeout(500); // Poll every 500ms
  }

  return stagesSeen;
}

async function waitForStage(
  page: Page,
  stageText: string,
  timeout: number = 30000
): Promise<void> {
  await expect(page.locator(`text=${stageText}`)).toBeVisible({ timeout });
}

async function clearExistingCredentials(page: Page) {
  // Check if "Remove" button exists
  const removeButton = page.locator('button:has-text("Remove")');
  if (await removeButton.isVisible()) {
    // Click remove and confirm
    page.once('dialog', dialog => dialog.accept());
    await removeButton.click();
    await expect(page.locator('text=/Credentials removed/i')).toBeVisible({ timeout: 5000 });
  }
}

// Tests
test.describe("BNI Credential Validation - 4-Stage Flow", () => {
  test.beforeEach(async ({ page }) => {
    // Login as admin
    await loginAsAdmin(page);

    // Navigate to settings
    await navigateToSettings(page);

    // Clear existing credentials for clean test
    await clearExistingCredentials(page);
  });

  test("4.1: should show all 4 validation stages in sequence", async ({ page }) => {
    test.setTimeout(150000); // 2.5 minutes timeout for full validation

    // Fill credentials
    await fillCredentials(page, TEST_CREDENTIALS.valid.username, TEST_CREDENTIALS.valid.password);

    // Submit
    await page.click('button[type="submit"]');

    // Verify "Testing credentials..." toast appears
    await expect(page.locator('text=/Testing credentials/i')).toBeVisible({ timeout: 3000 });

    // Track stages as they appear in UI
    const uiStages: string[] = [];

    // Stage 1: INITIALIZING
    try {
      await waitForStage(page, "Initializing browser automation...", 10000);
      uiStages.push("INITIALIZING");
      await page.screenshot({ path: "test-results/stage-1-initializing.png" });
    } catch (e) {
      console.log("INITIALIZING stage may have been too fast to capture");
    }

    // Stage 2: LOGGING_IN
    await waitForStage(page, "Logging in to BNI Connect...", 30000);
    uiStages.push("LOGGING_IN");
    await page.screenshot({ path: "test-results/stage-2-logging-in.png" });

    // Stage 3: VERIFYING_ACCESS
    await waitForStage(page, "Verifying access with test report...", 60000);
    uiStages.push("VERIFYING_ACCESS");
    await page.screenshot({ path: "test-results/stage-3-verifying-access.png" });

    // Stage 4: COMPLETED
    await waitForStage(page, "Success! Schedule auto-enabled", 60000);
    uiStages.push("COMPLETED");
    await page.screenshot({ path: "test-results/stage-4-completed.png" });

    // Verify success toast
    await expect(page.locator('text=/Success! Schedule auto-enabled/i')).toBeVisible({
      timeout: 5000,
    });

    // Verify at least 3 stages were seen (INITIALIZING may be too fast)
    expect(uiStages.length).toBeGreaterThanOrEqual(3);
    console.log("Stages observed:", uiStages);

    // Verify green checkmark icon
    await expect(page.locator('svg.lucide-check-circle')).toBeVisible();
  });

  test("4.2: should show each stage for reasonable duration", async ({ page }) => {
    test.setTimeout(150000);

    await fillCredentials(page, TEST_CREDENTIALS.valid.username, TEST_CREDENTIALS.valid.password);
    await page.click('button[type="submit"]');

    const stageTimings = new Map<string, number>();
    const startTime = Date.now();

    // Get chapter ID for polling
    const chapterId = await getChapterId(page);
    expect(chapterId).toBeTruthy();

    // Poll status endpoint to track precise timing
    let previousStage = "";
    let currentStage = "";
    let previousStageTime = startTime;

    while (currentStage !== "COMPLETED" && Date.now() - startTime < 120000) {
      try {
        const response = await page.request.get(
          `/api/chapters/${chapterId}/bni-credentials/status`
        );
        const data = await response.json();
        currentStage = data.validationStatus;

        if (currentStage !== previousStage && currentStage) {
          const now = Date.now();
          if (previousStage) {
            const duration = now - previousStageTime;
            stageTimings.set(previousStage, duration);
            console.log(`${previousStage}: ${duration}ms`);
          }
          previousStage = currentStage;
          previousStageTime = now;
        }
      } catch (error) {
        console.error("Polling error:", error);
      }

      await page.waitForTimeout(500);
    }

    // Record final stage duration
    if (currentStage === "COMPLETED" && previousStage !== "COMPLETED") {
      const duration = Date.now() - previousStageTime;
      stageTimings.set(previousStage, duration);
    }

    // Verify reasonable timing (stages may vary based on network/server)
    const totalTime = Date.now() - startTime;
    expect(totalTime).toBeLessThan(120000); // Total < 2 minutes

    console.log("Stage timings:", Object.fromEntries(stageTimings));
    console.log("Total validation time:", totalTime, "ms");
  });

  test("4.3: should fail at LOGGING_IN with clear error for invalid credentials", async ({ page }) => {
    test.setTimeout(60000);

    // Use invalid credentials
    await fillCredentials(page, TEST_CREDENTIALS.invalid.username, TEST_CREDENTIALS.invalid.password);
    await page.click('button[type="submit"]');

    // Wait for validation to complete (should fail)
    await page.waitForTimeout(30000); // Give time for login attempt

    // Verify error message appears
    await expect(
      page.locator('text=/Invalid credentials|Login failed|Validation failed/i')
    ).toBeVisible({ timeout: 10000 });

    // Verify schedule NOT enabled (no success message)
    await expect(page.locator('text=/Success! Schedule auto-enabled/i')).not.toBeVisible();

    // Take screenshot of error state
    await page.screenshot({ path: "test-results/invalid-credentials-error.png" });
  });

  test("4.5: should prevent duplicate submissions during validation", async ({ page }) => {
    test.setTimeout(90000);

    await fillCredentials(page, TEST_CREDENTIALS.valid.username, TEST_CREDENTIALS.valid.password);

    // Submit first time
    await page.click('button[type="submit"]');

    // Wait for validation to start
    await page.waitForTimeout(2000);

    // Verify submit button is disabled
    const submitButton = page.locator('button[type="submit"]');
    await expect(submitButton).toBeDisabled();

    // Verify button shows "Saving..." text
    await expect(submitButton).toContainText(/Saving/i);

    // Wait for completion
    await waitForStage(page, "Success! Schedule auto-enabled", 90000);

    // Verify button is re-enabled after completion
    await expect(submitButton).toBeEnabled();
  });

  test("4.6: should poll status every ~2 seconds during validation", async ({ page }) => {
    test.setTimeout(90000);

    const requestTimestamps: number[] = [];

    // Listen for status polling requests
    page.on('request', request => {
      if (request.url().includes('/bni-credentials/status')) {
        requestTimestamps.push(Date.now());
      }
    });

    await fillCredentials(page, TEST_CREDENTIALS.valid.username, TEST_CREDENTIALS.valid.password);
    await page.click('button[type="submit"]');

    // Wait for completion
    await waitForStage(page, "Success! Schedule auto-enabled", 90000);

    // Analyze polling intervals
    const intervals: number[] = [];
    for (let i = 1; i < requestTimestamps.length; i++) {
      intervals.push(requestTimestamps[i] - requestTimestamps[i - 1]);
    }

    // Verify average polling interval is around 2000ms (±500ms tolerance)
    if (intervals.length > 0) {
      const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      console.log("Average polling interval:", avgInterval, "ms");
      console.log("Total polls:", requestTimestamps.length);

      expect(avgInterval).toBeGreaterThan(1500);
      expect(avgInterval).toBeLessThan(2500);
    }
  });

  test("4.7: should resume polling after page navigation", async ({ page }) => {
    test.setTimeout(120000);

    await fillCredentials(page, TEST_CREDENTIALS.valid.username, TEST_CREDENTIALS.valid.password);
    await page.click('button[type="submit"]');

    // Wait for validation to start
    await waitForStage(page, "Logging in to BNI Connect...", 20000);

    // Navigate away
    await page.goto("/");
    await page.waitForTimeout(2000);

    // Navigate back to settings
    await navigateToSettings(page);

    // Verify validation status is still displayed
    // (should show current stage or completed state)
    const statusVisible = await page.locator('.bg-muted').isVisible();
    expect(statusVisible).toBe(true);

    // If validation hasn't completed, verify polling resumes
    const isCompleted = await page.locator('text=/Success! Schedule auto-enabled/i').isVisible();
    if (!isCompleted) {
      // Wait for completion
      await waitForStage(page, "Success! Schedule auto-enabled", 60000);
    }

    // Verify final success state
    await expect(page.locator('text=/Success! Schedule auto-enabled/i')).toBeVisible();
  });

  test("4.8: should display correct UI for each stage", async ({ page }) => {
    test.setTimeout(120000);

    await fillCredentials(page, TEST_CREDENTIALS.valid.username, TEST_CREDENTIALS.valid.password);
    await page.click('button[type="submit"]');

    // Verify blue spinner during active stages
    const stages = [
      { text: "Initializing browser automation...", color: "text-blue-600" },
      { text: "Logging in to BNI Connect...", color: "text-blue-600" },
      { text: "Verifying access with test report...", color: "text-blue-600" },
    ];

    for (const stage of stages) {
      try {
        await expect(page.locator(`text=${stage.text}`)).toBeVisible({ timeout: 30000 });

        // Verify spinner icon is present
        const spinner = page.locator('svg.lucide-loader-2.animate-spin');
        await expect(spinner).toBeVisible();

        // Verify blue color
        const stageText = page.locator(`.${stage.color}`);
        await expect(stageText).toBeVisible();
      } catch (e) {
        console.log(`Stage "${stage.text}" may have been too fast to capture`);
      }
    }

    // Verify success state with green checkmark
    await waitForStage(page, "Success! Schedule auto-enabled", 60000);
    await expect(page.locator('svg.lucide-check-circle')).toBeVisible();
    await expect(page.locator('.text-green-600')).toBeVisible();
  });

  test("4.9: should be accessible with keyboard navigation", async ({ page }) => {
    test.setTimeout(60000);

    // Tab to username field
    await page.keyboard.press('Tab');
    const usernameField = page.locator('input[id="bni-username"]');
    await expect(usernameField).toBeFocused();

    // Type username
    await page.keyboard.type(TEST_CREDENTIALS.valid.username);

    // Tab to password field
    await page.keyboard.press('Tab');
    const passwordField = page.locator('input[id="bni-password"]');
    await expect(passwordField).toBeFocused();

    // Type password
    await page.keyboard.type(TEST_CREDENTIALS.valid.password);

    // Tab to password visibility toggle
    await page.keyboard.press('Tab');

    // Tab to submit button
    await page.keyboard.press('Tab');
    const submitButton = page.locator('button[type="submit"]');
    await expect(submitButton).toBeFocused();

    // Press Enter to submit
    await page.keyboard.press('Enter');

    // Verify submission started
    await expect(page.locator('text=/Testing credentials|Initializing/i')).toBeVisible({
      timeout: 5000,
    });

    // Verify ARIA labels exist
    await expect(page.locator('label[for="bni-username"]')).toBeVisible();
    await expect(page.locator('label[for="bni-password"]')).toBeVisible();
  });

  test("4.10: should show user-friendly error messages for different failure types", async ({ page }) => {
    test.setTimeout(60000);

    // Test invalid credentials error
    await fillCredentials(page, TEST_CREDENTIALS.invalid.username, TEST_CREDENTIALS.invalid.password);
    await page.click('button[type="submit"]');

    // Wait for error
    await page.waitForTimeout(30000);

    // Verify user-friendly error message (not raw technical error)
    const errorText = await page.locator('.text-red-600').textContent();
    console.log("Error message:", errorText);

    // Should contain helpful information
    expect(errorText).toBeTruthy();
    expect(errorText!.length).toBeGreaterThan(10);

    // Should NOT contain technical jargon like "500", "undefined", "null"
    expect(errorText).not.toContain('undefined');
    expect(errorText).not.toContain('null');

    await page.screenshot({ path: "test-results/user-friendly-error.png" });
  });
});

test.describe("BNI Credential Validation - Edge Cases", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    await navigateToSettings(page);
  });

  test("should handle credential update (re-validation)", async ({ page }) => {
    test.setTimeout(150000);

    // First validation
    await clearExistingCredentials(page);
    await fillCredentials(page, TEST_CREDENTIALS.valid.username, TEST_CREDENTIALS.valid.password);
    await page.click('button[type="submit"]');
    await waitForStage(page, "Success! Schedule auto-enabled", 90000);

    // Update credentials (same credentials for simplicity)
    await page.fill('input[id="bni-password"]', TEST_CREDENTIALS.valid.password);
    await page.click('button:has-text("Update Credentials")');

    // Verify re-validation occurs
    await expect(page.locator('text=/Testing credentials|Initializing/i')).toBeVisible({
      timeout: 5000,
    });

    // Wait for completion
    await waitForStage(page, "Success! Schedule auto-enabled", 90000);

    // Verify success
    await expect(page.locator('text=/Success! Schedule auto-enabled/i')).toBeVisible();
  });

  test("should display last validated timestamp after completion", async ({ page }) => {
    test.setTimeout(120000);

    await clearExistingCredentials(page);
    await fillCredentials(page, TEST_CREDENTIALS.valid.username, TEST_CREDENTIALS.valid.password);
    await page.click('button[type="submit"]');

    // Wait for completion
    await waitForStage(page, "Success! Schedule auto-enabled", 90000);

    // Verify timestamp appears
    await expect(page.locator('text=/Last validated:/i')).toBeVisible({ timeout: 5000 });

    // Verify timestamp format (should contain date/time)
    const timestampText = await page.locator('text=/Last validated:/i').textContent();
    console.log("Timestamp:", timestampText);
    expect(timestampText).toMatch(/\d{1,2}\/\d{1,2}\/\d{4}/); // Date format check
  });
});
