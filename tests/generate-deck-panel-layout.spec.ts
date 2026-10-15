import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { createServer, type ViteDevServer } from "vite";

const repoRoot = process.cwd();
const fixtureRoot = path.join(repoRoot, "tests", "fixtures", "generate-deck-panel-layout");
const artifactRoot = path.join(repoRoot, "artifacts", "pathway-K", "K5-REVIEW-FIXES", "browser");

let fixtureServer: ViteDevServer;
let fixtureUrl: string;

test.beforeAll(async () => {
  fixtureServer = await createServer({
    configFile: path.join(fixtureRoot, "vite.config.ts"),
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
  });
  await fixtureServer.listen();
  const address = fixtureServer.httpServer?.address();
  if (!address || typeof address === "string") throw new Error("The panel fixture did not bind a loopback port");
  fixtureUrl = `http://127.0.0.1:${address.port}`;
  mkdirSync(artifactRoot, { recursive: true });
});

test.afterAll(async () => {
  await fixtureServer?.close();
});

async function openFixture(page: Page, theme: "light" | "dark", width: number, state = "done") {
  await page.setViewportSize({ width, height: 1000 });
  const attemptedExternalRequests: string[] = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== fixtureUrl) {
      attemptedExternalRequests.push(url.href);
      await route.abort();
      return;
    }
    await route.continue();
  });
  await page.goto(`${fixtureUrl}/?theme=${theme}&state=${state}`);
  await expect(page.getByTestId("generate-status-line")).toHaveText(
    state === "rendering" ? "Building Your Slides" : state === "error" ? "We Couldn't Finish Your Deck" : "Your Deck Is Ready",
  );
  return attemptedExternalRequests;
}

async function assertNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client);
}

for (const theme of ["light", "dark"] as const) {
  test(`${theme} 846px content keeps the completed result row readable`, async ({ page }) => {
    const attemptedExternalRequests = await openFixture(page, theme, 920);
    const status = page.getByTestId("generate-status-line");
    const resultRow = page.getByTestId("generate-deck-result-row");
    const controls = page.getByTestId("generate-deck-controls");
    await expect(resultRow.getByTestId("generate-status-line")).toHaveText("Your Deck Is Ready");
    const [controlsBox, resultBox, headlineBox] = await Promise.all([controls.boundingBox(), resultRow.boundingBox(), status.boundingBox()]);

    expect(controlsBox?.width).toBeCloseTo(846, 0);
    expect(resultBox?.x).toBeCloseTo(controlsBox!.x, 0);
    expect(resultBox?.width).toBeCloseTo(controlsBox!.width, 0);
    expect(resultBox!.y).toBeGreaterThan(controlsBox!.y + 48);
    expect(headlineBox!.x).toBeGreaterThanOrEqual(resultBox!.x);
    expect(headlineBox!.x + headlineBox!.width).toBeLessThanOrEqual(resultBox!.x + resultBox!.width);
    expect(await status.evaluate((node) => node.scrollHeight <= node.clientHeight && node.scrollWidth <= node.clientWidth)).toBe(true);

    const warningItems = page.locator('[role="alert"] li');
    await expect(warningItems).toHaveCount(3);
    await expect(page.getByRole("alert")).toContainText("3 Slides Were Left Out");
    for (let index = 0; index < 3; index += 1) {
      await expect(warningItems.nth(index)).toBeVisible();
    }
    await expect(page.getByRole("link", { name: "Download" })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    expect(attemptedExternalRequests).toEqual([]);

    await page.screenshot({ path: path.join(artifactRoot, `generate-deck-panel-${theme}-846.png`), fullPage: true });
  });
}

test("375px viewport keeps all three warnings readable and downloads once from the local fixture", async ({ page }) => {
  const attemptedExternalRequests = await openFixture(page, "light", 375);
  const warningItems = page.locator('[role="alert"] li');
  await expect(warningItems).toHaveCount(3);
  await expect(page.getByRole("alert")).toContainText("3 Slides Were Left Out");
  for (let index = 0; index < 3; index += 1) {
    await expect(warningItems.nth(index)).toBeVisible();
  }
  await assertNoHorizontalOverflow(page);

  let downloads = 0;
  page.on("download", () => { downloads += 1; });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("synthetic-weekly-deck.zip");
  expect(download.url()).toBe(`${fixtureUrl}/fixture-deck.zip`);
  expect(await download.failure()).toBeNull();
  expect(downloads).toBe(1);
  expect(attemptedExternalRequests).toEqual([]);

  await page.screenshot({ path: path.join(artifactRoot, "generate-deck-panel-mobile-375.png"), fullPage: true });
});

test("working loader respects reduced motion and keeps elapsed outside its live announcement", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const attemptedExternalRequests = await openFixture(page, "dark", 375, "rendering");
  const result = page.getByTestId("generate-deck-result-row");
  await expect(result.getByText(/Elapsed 1:0[5-9]/)).toBeVisible();
  await expect(result.getByRole("status")).not.toContainText("Elapsed");
  await expect(result.getByRole("status")).toHaveAttribute("aria-atomic", "true");
  expect(await result.locator('svg[class*="animate-spin"]').evaluate((node) => getComputedStyle(node).animationName)).toBe("none");
  await expect(result).not.toContainText(/\d+\s*%/);
  await assertNoHorizontalOverflow(page);
  expect(attemptedExternalRequests).toEqual([]);
  await page.screenshot({ path: path.join(artifactRoot, "working-reduced-motion-375.png"), fullPage: true });
});

test("failure exposes an alert and keyboard reachable retry locally", async ({ page }) => {
  const attemptedExternalRequests = await openFixture(page, "light", 375, "error");
  const result = page.getByTestId("generate-deck-result-row");
  await expect(result.getByRole("alert")).toContainText("Unable to reach the PPT service. Please try again.");
  const retry = result.getByRole("button", { name: "Try Again" });
  await retry.focus();
  await expect(retry).toBeFocused();
  await retry.press("Enter");
  await assertNoHorizontalOverflow(page);
  expect(attemptedExternalRequests).toEqual([]);
  await page.screenshot({ path: path.join(artifactRoot, "failure-keyboard-375.png"), fullPage: true });
});
