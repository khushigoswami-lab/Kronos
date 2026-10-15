import { chromium, type Browser } from "playwright";

/** Installed runtime only. DevTools uses stdio; synthetic pages cannot network. */
export async function launchOfflineChromium(): Promise<Browser> {
  const browser = await chromium.launch({ headless: true, args: [
    "--disable-background-networking", "--disable-component-update", "--no-proxy-server",
    "--host-resolver-rules=MAP * ~NOTFOUND",
  ] });
  console.info("S21_OFFLINE_CHROMIUM", browser.version());
  return browser;
}

export async function offlinePage(browser: Browser) {
  const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
  await context.route("**/*", route => route.abort());
  return context.newPage();
}
