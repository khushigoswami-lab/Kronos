const { chromium } = require('playwright');
const path = require('path');

(async () => {
  console.log('Starting simple Playwright test (no networkidle wait)...');

  const browser = await chromium.launch({
    headless: false,
    slowMo: 100
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  // Log all console messages
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', error => console.error('PAGE ERROR:', error.message));
  page.on('requestfailed', request => console.error('REQUEST FAILED:', request.url(), request.failure().errorText));

  try {
    console.log('Navigating to http://127.0.0.1:3000...');
    const startTime = Date.now();

    await page.goto('http://127.0.0.1:3000', {
      waitUntil: 'domcontentloaded', // Much looser wait
      timeout: 10000
    });

    const loadTime = Date.now() - startTime;
    console.log(`✓ Page DOM loaded in ${loadTime}ms`);

    // Wait a bit for content
    await page.waitForTimeout(3000);

    // Take screenshot
    await page.screenshot({
      path: path.join(__dirname, 'screenshot-simple.png'),
      fullPage: true
    });
    console.log('✓ Screenshot saved: worker/screenshot-simple.png');

    // Get page title
    const title = await page.title();
    console.log(`✓ Page title: "${title}"`);

    // Get current URL
    const currentUrl = page.url();
    console.log(`✓ Current URL: ${currentUrl}`);

    // Check what's on the page
    const bodyText = await page.locator('body').textContent();
    console.log(`✓ Body text length: ${bodyText?.length || 0} characters`);
    console.log(`✓ First 200 chars: ${bodyText?.substring(0, 200)}...`);

    console.log('\n✅ Test complete - check screenshot!');

  } catch (error) {
    console.error('\n❌ ERROR:', error.message);

    try {
      await page.screenshot({
        path: path.join(__dirname, 'screenshot-error-simple.png'),
        fullPage: true
      });
      console.log('Error screenshot saved: worker/screenshot-error-simple.png');
    } catch (screenshotError) {
      console.error('Could not take error screenshot:', screenshotError.message);
    }
  } finally {
    await browser.close();
    console.log('\nBrowser closed.');
  }
})();
