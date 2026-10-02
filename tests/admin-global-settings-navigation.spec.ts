import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { shouldRemoveOwnedDockerContainer } from "./support/owned-docker-fixture";

test.setTimeout(180_000);

const repoRoot = process.cwd();
const containerName = `mr-s2-navigation-browser-${process.pid}`;
const fixtureOwnerLabel = `mr-s2-navigation-browser-${process.pid}`;
const fixtureOwnerLabelKey = "com.gogreen.fixture.owner";
const databaseName = "mr_s2_navigation_browser";
const databasePassword = "mr-s2-browser-only";
const superAdminEmail = "super-admin.navigation@example.test";
const chapterAdminEmail = "chapter-admin.navigation@example.test";
const password = "NavigationOnlyPassword!2026";

let databasePort = 0;
let appPort = 0;
let databaseUrl = "";
let baseUrl = "";
let prisma: PrismaClient | undefined;
let app: ChildProcess | undefined;
let ownedContainerId: string | undefined;

function command(name: string, args: string[], env?: NodeJS.ProcessEnv) {
  return execFileSync(name, args, {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    stdio: "pipe",
    windowsHide: true,
  });
}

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
    DATABASE_URL: databaseUrl,
    NEXTAUTH_SECRET: "mr-s2-local-browser-secret-that-is-not-a-production-secret",
    AUTH_SECRET: "mr-s2-local-browser-secret-that-is-not-a-production-secret",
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

async function waitForDatabase() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = spawnSync("docker", ["exec", containerName, "pg_isready", "-U", "postgres", "-d", databaseName], {
      windowsHide: true,
      stdio: "ignore",
    });
    if (result.status === 0) return;
    await delay(1_000);
  }
  throw new Error("Isolated SW08 PostgreSQL fixture did not become ready");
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

async function signIn(page: import("@playwright/test").Page, email: string) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(/traffic-lights/);
}

test.beforeAll(async () => {
  databasePort = await getFreePort();
  appPort = await getFreePort();
  databaseUrl = `postgresql://postgres:${databasePassword}@127.0.0.1:${databasePort}/${databaseName}?schema=public`;
  baseUrl = `http://127.0.0.1:${appPort}`;

  const existing = command("docker", ["ps", "-a", "--format", "{{.Names}}"]).split(/\r?\n/);
  expect(existing).not.toContain(containerName);

  ownedContainerId = command("docker", [
    "run", "--detach", "--rm", "--name", containerName,
    "--label", `${fixtureOwnerLabelKey}=${fixtureOwnerLabel}`,
    "--env", `POSTGRES_PASSWORD=${databasePassword}`,
    "--env", `POSTGRES_DB=${databaseName}`,
    "--publish", `127.0.0.1:${databasePort}:5432`,
    "postgres:16-alpine",
  ]).trim();
  await waitForDatabase();

  command(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], safeChildEnv());
  prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  await prisma.$connect();

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.chapter.create({
    data: { id: "navigation-chapter", name: "Navigation Chapter", slug: "navigation-chapter", status: "ACTIVE" },
  });
  await prisma.user.createMany({
    data: [
      {
        id: "navigation-super-admin", email: superAdminEmail, passwordHash, role: "SUPER_ADMIN",
        firstName: "Navigation", lastName: "Super Admin", status: "ACTIVE",
      },
      {
        id: "navigation-chapter-admin", email: chapterAdminEmail, passwordHash, role: "CHAPTER_ADMIN",
        chapterId: "navigation-chapter", firstName: "Navigation", lastName: "Chapter Admin", status: "ACTIVE",
      },
    ],
  });

  app = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)],
    { cwd: repoRoot, env: safeChildEnv(), stdio: "ignore", windowsHide: true },
  );
  await waitForApp();
});

test.afterAll(async () => {
  await stopApp();
  await prisma?.$disconnect();
  if (ownedContainerId) {
    const ownership = spawnSync(
      "docker",
      ["inspect", "--format", `{{ index .Config.Labels "${fixtureOwnerLabelKey}" }}`, ownedContainerId],
      { windowsHide: true, encoding: "utf8" },
    );
    const actualOwnerLabel = ownership.status === 0 ? ownership.stdout.trim() : undefined;
    if (shouldRemoveOwnedDockerContainer(ownedContainerId, actualOwnerLabel, fixtureOwnerLabel)) {
      spawnSync("docker", ["rm", "--force", ownedContainerId], { windowsHide: true, stdio: "ignore" });
    }
  }
});

test("an active Super Admin can open and reload Global Settings while a chapter admin is denied", async ({ browser, page }) => {
  await signIn(page, superAdminEmail);
  const mutationRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).origin === baseUrl && request.method() !== "GET") {
      mutationRequests.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });

  await page.goto(`${baseUrl}/admin`);
  await page.getByRole("link", { name: /Global Settings/i }).click();
  await page.waitForURL(`${baseUrl}/admin/global-settings`);
  await expect(page.getByRole("heading", { name: "Global Settings" })).toBeVisible();

  const reloadResponse = await page.reload({ waitUntil: "domcontentloaded" });
  expect(reloadResponse?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Global Settings" })).toBeVisible();
  expect(mutationRequests).toEqual([]);

  const chapterAdminContext = await browser.newContext();
  const chapterAdminPage = await chapterAdminContext.newPage();
  await signIn(chapterAdminPage, chapterAdminEmail);
  await chapterAdminPage.goto(`${baseUrl}/admin/global-settings`, { waitUntil: "domcontentloaded" });
  expect(chapterAdminPage.url()).not.toContain("/admin/global-settings");
  await expect(chapterAdminPage.getByRole("heading", { name: "Global Settings" })).toHaveCount(0);
  await chapterAdminContext.close();
});
