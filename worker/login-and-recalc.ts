import { chromium } from 'playwright';

const CHAPTER_ID = '612ceca3-d861-473f-981e-45e24f249c9b';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    console.log('1. Navigating to login page...');
    await page.goto('https://kronos.letsdoitsmartly.com/login', { waitUntil: 'networkidle' });

    console.log('2. Entering credentials...');
    await page.fill('input[name="email"]', 'admin@bni-tlr.com');
    await page.fill('input[name="password"]', 'Admin123!');

    console.log('3. Submitting login...');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.click('button[type="submit"]')
    ]);

    console.log('4. Login successful!');

    // Wait a bit to ensure session is established
    await page.waitForTimeout(2000);

    console.log('5. Calling recalculation API...');
    const response = await page.evaluate(async (chapterId) => {
      const res = await fetch(`/api/chapters/${chapterId}/scores/recalculate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      const data = await res.json();
      return {
        status: res.status,
        ok: res.ok,
        data
      };
    }, CHAPTER_ID);

    console.log('\n=== Recalculation API Response ===');
    console.log(`Status: ${response.status}`);
    console.log(`Response:`, JSON.stringify(response.data, null, 2));

    if (response.ok) {
      console.log('\n✓ Recalculation triggered successfully!');
      console.log(`  Months processed: ${response.data.monthsProcessed}`);
      console.log(`  Members processed: ${response.data.membersProcessed}`);

      // Wait a moment then verify sponsor scores
      console.log('\n6. Verifying sponsor scores via traffic lights page...');
      await page.goto(`https://kronos.letsdoitsmartly.com/traffic-lights`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(3000);

      console.log('\n✓ Visit https://kronos.letsdoitsmartly.com/traffic-lights to see updated scores!');
    } else {
      console.error('\n✗ Recalculation failed!');
      console.error('Error:', response.data.error || response.data.message);
    }

  } catch (error) {
    console.error('Error:', error);
    await page.screenshot({ path: '/tmp/error.png', fullPage: true });
    throw error;
  } finally {
    await browser.close();
  }
}

main();
