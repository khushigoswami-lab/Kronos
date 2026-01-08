import { test, expect } from '@playwright/test';

test('Production login test', async ({ page }) => {
  // Navigate to login page
  await page.goto('https://kronos.letsdoitsmartly.com/login');

  // Wait for page to load
  await page.waitForLoadState('networkidle');

  // Take screenshot of login page
  await page.screenshot({ path: 'login-page.png', fullPage: true });

  // Fill in credentials
  await page.fill('input[type="email"]', 'admin@bni-tlr.com');
  await page.fill('input[type="password"]', 'Admin@123');

  // Click sign in button
  await page.click('button[type="submit"]');

  // Wait for navigation
  await page.waitForLoadState('networkidle');

  // Take screenshot after login attempt
  await page.screenshot({ path: 'after-login.png', fullPage: true });

  // Check if we're redirected (success) or still on login page (failure)
  const currentUrl = page.url();
  console.log('Current URL after login:', currentUrl);

  // Check for error messages
  const errorMessage = await page.locator('text=/error|invalid|incorrect/i').first().textContent().catch(() => null);
  if (errorMessage) {
    console.log('Error message found:', errorMessage);
  }

  // Check if we're logged in by looking for dashboard or user menu
  const isLoggedIn = currentUrl !== 'https://kronos.letsdoitsmartly.com/login' &&
                     !currentUrl.includes('/login');

  console.log('Login successful:', isLoggedIn);

  expect(isLoggedIn).toBeTruthy();
});
