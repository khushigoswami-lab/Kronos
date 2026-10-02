import { expect, test } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

test.setTimeout(120_000);

const repoRoot = process.cwd();
let appPort = 0;
let baseUrl = "";
let app: ChildProcess | undefined;

function safeChildEnv(): NodeJS.ProcessEnv {
  const inheritedKeys = [
    "PATH", "SystemRoot", "WINDIR", "COMSPEC", "PATHEXT", "APPDATA",
    "LOCALAPPDATA", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "TEMP", "TMP",
  ] as const;
  const system = Object.fromEntries(
    inheritedKeys.flatMap((key) => process.env[key] ? [[key, process.env[key]]] : []),
  );

  return {
    ...system,
    NEXTAUTH_SECRET: "mr-s3-local-browser-secret-that-is-not-a-production-secret",
    AUTH_SECRET: "mr-s3-local-browser-secret-that-is-not-a-production-secret",
    NEXTAUTH_URL: baseUrl,
    AUTH_URL: baseUrl,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    EMAIL_SERVER: "",
    EMAIL_FROM: "",
    RESEND_API_KEY: "",
  };
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate an isolated loopback port"));
        return;
      }
      server.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
}

async function waitForApp() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (app?.exitCode !== null && app?.exitCode !== undefined) {
      throw new Error(`Isolated Next server exited with ${app.exitCode}`);
    }
    try {
      const response = await fetch(`${baseUrl}/login`);
      if (response.status < 500) return;
    } catch {
      // The production server is still starting.
    }
    await delay(250);
  }
  throw new Error("Isolated Next server did not become ready");
}

async function stopApp() {
  if (!app || app.exitCode !== null) return;
  app.kill();
  for (let attempt = 0; attempt < 20 && app.exitCode === null; attempt += 1) {
    await delay(250);
  }
  if (app.exitCode === null && app.pid) {
    spawnSync("taskkill", ["/pid", String(app.pid), "/t", "/f"], {
      windowsHide: true,
      stdio: "ignore",
    });
  }
}

test.beforeAll(async () => {
  appPort = await getFreePort();
  baseUrl = `http://127.0.0.1:${appPort}`;
  app = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)],
    { cwd: repoRoot, env: safeChildEnv(), stdio: "ignore", windowsHide: true },
  );
  await waitForApp();
});

test.afterAll(async () => {
  await stopApp();
});

test("the public password-help flow routes users to the platform-admin handoff", async ({ page }) => {
  await page.goto(`${baseUrl}/login`);
  const nonGetRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).origin === baseUrl && request.method() !== "GET") {
      nonGetRequests.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });

  await page.getByRole("link", { name: "Password help" }).click();
  await page.waitForURL(`${baseUrl}/forgot-password`);
  await expect(page.getByRole("heading", { name: "Password help" })).toBeVisible();
  await expect(page.getByText(/chapter administrator to pass your password-reset request/i)).toBeVisible();
  await expect(page.getByText(/platform administrator arranges a temporary password/i)).toBeVisible();
  await expect(page.locator("form, input")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Contact support" })).toHaveAttribute(
    "href",
    "mailto:support@letsdoitsmartly.com",
  );
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await page.waitForURL(`${baseUrl}/login`);
  expect(nonGetRequests).toEqual([]);
});
