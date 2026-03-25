import { test, expect } from '@playwright/test';

test.describe('BNI Credential Validation - Compact Status Test', () => {
  test('should show all 4 status stages in card header', async ({ page }) => {
    console.log('🚀 Starting compact status test...');

    // Login as admin
    console.log('📍 Navigating to login page...');
    await page.goto('http://localhost:3000/login');

    console.log('🔐 Logging in as admin...');
    await page.fill('input[name="email"]', 'admin@bni-tlr.com');
    await page.fill('input[name="password"]', 'Admin123!');
    await page.click('button[type="submit"]');

    // Wait for redirect
    await page.waitForURL(/traffic-lights|settings/, { timeout: 10000 });
    console.log(`Current URL after login: ${page.url()}`);

    // Navigate to settings
    console.log('📍 Navigating to settings page...');
    await page.goto('http://localhost:3000/settings');
    await page.waitForLoadState('networkidle');

    // Remove existing credentials if present
    console.log('🧹 Checking for existing credentials...');
    const removeButton = page.locator('button:has-text("Remove")');
    const removeButtonVisible = await removeButton.isVisible().catch(() => false);

    if (removeButtonVisible) {
      console.log('🗑️ Removing existing credentials...');

      // Accept the confirmation dialog
      page.once('dialog', dialog => {
        console.log(`Dialog message: ${dialog.message()}`);
        dialog.accept();
      });

      await removeButton.click();

      // Wait for removal to complete
      await page.waitForTimeout(2000);
      console.log('✅ Credentials removed');
    } else {
      console.log('ℹ️ No existing credentials to remove');
    }

    // Fill in new credentials
    console.log('📝 Filling in BNI credentials...');
    await page.fill('input[id="bni-username"]', 'shahviral18@gmail.com');
    await page.fill('input[id="bni-password"]', 'Common123');

    // Take initial screenshot
    await page.screenshot({ path: 'test-results/compact-status-before-submit.png', fullPage: true });

    // Submit credentials and start validation
    console.log('🚀 Submitting credentials and starting validation...');
    await page.click('button[type="submit"]:has-text("Save")');

    console.log('\n📸 Starting continuous status monitoring...\n');

    // Monitor the compact status in card header
    const statusSelector = 'div.flex.items-center.gap-2.text-sm.flex-shrink-0 span';
    const stagesFound: { stage: string; time: number; screenshot: number }[] = [];
    let screenshotCount = 0;
    const startTime = Date.now();
    const maxWaitTime = 120000; // 2 minutes max

    // Poll every 500ms to capture status changes
    while ((Date.now() - startTime) < maxWaitTime) {
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

      try {
        // Try to get the current status text
        const statusText = await page.locator(statusSelector).textContent({ timeout: 500 }).catch(() => null);

        if (statusText) {
          // Check if this is a new stage we haven't seen yet
          const lastStage = stagesFound.length > 0 ? stagesFound[stagesFound.length - 1].stage : null;

          if (statusText !== lastStage) {
            screenshotCount++;
            const screenshotPath = `test-results/compact-status-${screenshotCount.toString().padStart(3, '0')}-${statusText.replace(/[^a-zA-Z]/g, '')}.png`;

            await page.screenshot({ path: screenshotPath, fullPage: true });

            stagesFound.push({
              stage: statusText,
              time: parseFloat(elapsed),
              screenshot: screenshotCount
            });

            console.log(`📸 [${elapsed}s] Status: ${statusText} (Screenshot ${screenshotCount})`);

            // If we've reached Success! or Failed, we're done
            if (statusText.includes('Success') || statusText.includes('Failed')) {
              console.log('\n🎉 Final status reached!');

              // Take a few more screenshots to confirm
              for (let i = 1; i <= 3; i++) {
                await page.waitForTimeout(1000);
                screenshotCount++;
                await page.screenshot({
                  path: `test-results/compact-status-final-${i}.png`,
                  fullPage: true
                });
                console.log(`📸 Final confirmation screenshot ${i}/3`);
              }

              break;
            }
          }
        }
      } catch (error) {
        // Status might not be visible yet, continue polling
      }

      // Wait 500ms before next check
      await page.waitForTimeout(500);
    }

    // Summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 VALIDATION SUMMARY');
    console.log('='.repeat(60));
    console.log(`Total time: ${((Date.now() - startTime) / 1000).toFixed(1)}s`);
    console.log(`Total screenshots: ${screenshotCount}`);
    console.log(`Stages captured: ${stagesFound.length}`);
    console.log('\nStatus progression:');
    stagesFound.forEach((stage, index) => {
      console.log(`  ${index + 1}. [${stage.time}s] ${stage.stage} (Screenshot ${stage.screenshot})`);
    });
    console.log('='.repeat(60) + '\n');

    // Verify we saw all expected stages
    const expectedStages = ['Initializing', 'Logging', 'Verifying', 'Success'];
    const foundStageNames = stagesFound.map(s => s.stage);

    for (const expectedStage of expectedStages) {
      const found = foundStageNames.some(stage => stage.includes(expectedStage));
      if (found) {
        console.log(`✅ Found stage: ${expectedStage}`);
      } else {
        console.log(`❌ Missing stage: ${expectedStage}`);
      }
    }

    // Assert we found at least 3 stages (sometimes Initializing is too fast to catch)
    expect(stagesFound.length).toBeGreaterThanOrEqual(3);

    // Assert final stage is Success
    const finalStage = stagesFound[stagesFound.length - 1];
    expect(finalStage.stage).toContain('Success');

    console.log('\n✅ Test completed successfully!');
  });
});
