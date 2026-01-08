import { test, expect } from '@playwright/test';

const PROD_URL = 'http://192.168.2.25:3000';

test('Super Admin login on production', async ({ page }) => {
  await page.goto(`${PROD_URL}/login`);
  await page.waitForLoadState('networkidle');

  await page.fill('input[name="email"]', 'admin@bni-tlr.com');
  await page.fill('input[name="password"]', 'admin123');
  await page.click('button[type="submit"]');

  // Should redirect away from login
  await page.waitForURL(/\/(traffic-lights|admin)/, { timeout: 15000 });
  expect(page.url()).not.toContain('/login');
  console.log('Super Admin login: SUCCESS - redirected to', page.url());
});

test('Chapter Admin login on production', async ({ page }) => {
  await page.goto(`${PROD_URL}/login`);
  await page.waitForLoadState('networkidle');

  await page.fill('input[name="email"]', 'kronos@bni-tlr.com');
  await page.fill('input[name="password"]', 'admin123');
  await page.click('button[type="submit"]');

  // Should redirect to traffic lights page
  await page.waitForURL('**/traffic-lights**', { timeout: 15000 });
  expect(page.url()).toContain('/traffic-lights');
  console.log('Chapter Admin login: SUCCESS - redirected to', page.url());
});
