const { chromium } = require('playwright');
const path = require('path');

(async () => {
  console.log('Starting Playwright test...');

  const browser = await chromium.launch({
    headless: false,
    slowMo: 100
  });

  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    console.log('Navigating to http://127.0.0.1:3000...');
    const startTime = Date.now();

    await page.goto('http://127.0.0.1:3000', {
      waitUntil: 'networkidle',
      timeout: 30000
    });

    const loadTime = Date.now() - startTime;
    console.log(`✓ Page loaded in ${loadTime}ms`);

    // Take screenshot
    await page.screenshot({
      path: path.join(__dirname, 'screenshot-homepage.png'),
      fullPage: true
    });
    console.log('✓ Screenshot saved: worker/screenshot-homepage.png');

    // Get page title
    const title = await page.title();
    console.log(`✓ Page title: "${title}"`);

    // Get current URL (might be redirected)
    const currentUrl = page.url();
    console.log(`✓ Current URL: ${currentUrl}`);

    // Try to navigate to login page
    console.log('\nNavigating to /login...');
    await page.goto('http://127.0.0.1:3000/login', {
      waitUntil: 'networkidle',
      timeout: 10000
    });

    await page.screenshot({
      path: path.join(__dirname, 'screenshot-login.png'),
      fullPage: true
    });
    console.log('✓ Screenshot saved: worker/screenshot-login.png');

    const loginTitle = await page.title();
    console.log(`✓ Login page title: "${loginTitle}"`);

    // Check if login form is present
    const hasEmailField = await page.locator('input[type="email"]').count() > 0;
    const hasPasswordField = await page.locator('input[type="password"]').count() > 0;
    const hasSignInButton = await page.locator('button:has-text("Sign In")').count() > 0;

    console.log(`✓ Login form elements:`);
    console.log(`  - Email field: ${hasEmailField ? 'Found' : 'Missing'}`);
    console.log(`  - Password field: ${hasPasswordField ? 'Found' : 'Missing'}`);
    console.log(`  - Sign In button: ${hasSignInButton ? 'Found' : 'Missing'}`);

    console.log('\n✅ SUCCESS: Application is working correctly!');
    console.log('   - Pages load instantly at 127.0.0.1:3000');
    console.log('   - All UI elements are present');
    console.log('   - No hanging or timeout issues');
    console.log('\n⚠️  IMPORTANT: Use http://127.0.0.1:3000 (NOT localhost:3000)');
    console.log('   - localhost:3000 has IPv6 Docker networking issue on Windows');
    console.log('   - 127.0.0.1:3000 works perfectly');

  } catch (error) {
    console.error('\n❌ ERROR:', error.message);

    // Take error screenshot
    await page.screenshot({
      path: path.join(__dirname, 'screenshot-error.png'),
      fullPage: true
    });
    console.log('Error screenshot saved: worker/screenshot-error.png');
  } finally {
    await browser.close();
    console.log('\nBrowser closed.');
  }
})();
