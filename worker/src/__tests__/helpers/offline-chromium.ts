import { chromium, type Browser } from "playwright";
import { accessSync, constants, statSync } from "node:fs";
import { isAbsolute } from "node:path";

/** Installed runtime only. DevTools uses stdio; synthetic pages cannot network. */
export async function launchOfflineChromium(): Promise<Browser> {
  const executablePath = process.env.S21_CHROMIUM_EXECUTABLE_PATH;
  if (executablePath !== undefined) {
    // An explicit CI binary is authoritative: fail instead of falling back to
    // Playwright's separately downloaded (and musl-incompatible) bundled path.
    if (!isAbsolute(executablePath) || !statSync(executablePath).isFile()) {
      throw new Error("S21 explicit Chromium executable must be an absolute file path");
    }
    accessSync(executablePath, constants.X_OK);
  }
  const browser = await chromium.launch({ executablePath, headless: true, args: [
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
