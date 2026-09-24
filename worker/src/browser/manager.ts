import { Browser, BrowserContext, Page, chromium } from "playwright";
import { config } from "../config";
import { logger } from "../utils/logger";

export class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private jobsProcessed = 0;

  async initialize(): Promise<void> {
    if (this.browser) {
      return;
    }

    logger.info("Initializing browser", {
      headless: config.browser.headless,
    });

    this.browser = await chromium.launch({
      headless: config.browser.headless,
      slowMo: config.browser.slowMo,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--disable-dev-shm-usage',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-web-security',
      ],
    });

    this.context = await this.browser.newContext({
      viewport: { width: 1920, height: 1080 },
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    });

    this.page = await this.context.newPage();
    this.page.setDefaultTimeout(config.browser.timeout);

    logger.info("Browser initialized");
  }

  async getPage(): Promise<Page> {
    if (!this.page || this.page.isClosed() || !this.browser || !this.browser.isConnected()) {
      await this.cleanup();
      await this.initialize();
    }

    // Check if we need to recycle the browser
    if (this.jobsProcessed >= config.browser.recycleAfterJobs) {
      logger.info("Recycling browser", { jobsProcessed: this.jobsProcessed });
      await this.cleanup();
      await this.initialize();
      this.jobsProcessed = 0;
    }

    return this.page!;
  }

  markJobCompleted(): void {
    this.jobsProcessed++;
  }

  async cleanup(): Promise<void> {
    if (this.page) {
      try {
        await this.page.close();
      } catch {
        // Ignore errors during cleanup
      }
      this.page = null;
    }

    if (this.context) {
      try {
        await this.context.close();
      } catch {
        // Ignore errors during cleanup
      }
      this.context = null;
    }

    if (this.browser) {
      try {
        await this.browser.close();
      } catch {
        // Ignore errors during cleanup
      }
      this.browser = null;
    }

    logger.info("Browser cleaned up");
  }

  async handleCrash(): Promise<void> {
    logger.warn("Handling browser crash");
    await this.cleanup();
    await this.initialize();
  }
}
