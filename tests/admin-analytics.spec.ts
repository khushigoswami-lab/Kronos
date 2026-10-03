import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

test.setTimeout(180_000);

const repoRoot = process.cwd();
const containerName = `mr-s1-analytics-browser-${process.pid}`;
const databaseName = "mr_s1_analytics_browser";
const databasePassword = "mr-s1-browser-only";
const superAdminEmail = "super-admin.analytics@example.test";
const superAdminPassword = "AnalyticsOnlyPassword!2026";

let databasePort = 0;
let appPort = 0;
let databaseUrl = "";
let baseUrl = "";
let prisma: PrismaClient | undefined;
let app: ChildProcess | undefined;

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
    "PATH",
    "SystemRoot",
    "WINDIR",
    "COMSPEC",
    "PATHEXT",
    "APPDATA",
    "LOCALAPPDATA",
    "USERPROFILE",
    "HOMEDRIVE",
    "HOMEPATH",
    "TEMP",
    "TMP",
  ] as const;
  const system = Object.fromEntries(
    inheritedKeys.flatMap((key) => process.env[key] ? [[key, process.env[key]]] : []),
  );

  return {
    ...system,
    DATABASE_URL: databaseUrl,
    NEXTAUTH_SECRET: "mr-s1-local-browser-secret-that-is-not-a-production-secret",
    AUTH_SECRET: "mr-s1-local-browser-secret-that-is-not-a-production-secret",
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
  throw new Error("Isolated SW07 PostgreSQL fixture did not become ready");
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
  databasePort = await getFreePort();
  appPort = await getFreePort();
  databaseUrl = `postgresql://postgres:${databasePassword}@127.0.0.1:${databasePort}/${databaseName}?schema=public`;
  baseUrl = `http://127.0.0.1:${appPort}`;

  const existing = command("docker", ["ps", "-a", "--format", "{{.Names}}"]).split(/\r?\n/);
  expect(existing).not.toContain(containerName);

  command("docker", [
    "run", "--detach", "--rm", "--name", containerName,
    "--env", `POSTGRES_PASSWORD=${databasePassword}`,
    "--env", `POSTGRES_DB=${databaseName}`,
    "--publish", `127.0.0.1:${databasePort}:5432`,
    "postgres:16-alpine",
  ]);
  await waitForDatabase();

  command(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], safeChildEnv());
  prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  await prisma.$connect();

  const passwordHash = await bcrypt.hash(superAdminPassword, 12);
  const chapters = Array.from({ length: 201 }, (_, index) => ({
    id: `analytics-chapter-${index + 1}`,
    name: `Analytics Chapter ${index + 1}`,
    slug: `analytics-chapter-${index + 1}`,
    status: index < 101 ? "ACTIVE" as const : "INACTIVE" as const,
  }));
  await prisma.chapter.createMany({ data: chapters });
  await prisma.member.createMany({
    data: chapters.flatMap((chapter, chapterIndex) => [1, 2].map((memberIndex) => ({
      id: `analytics-member-${chapterIndex + 1}-${memberIndex}`,
      chapterId: chapter.id,
      firstName: "Analytics",
      lastName: `Member ${chapterIndex + 1}-${memberIndex}`,
      email: `analytics.member.${chapterIndex + 1}.${memberIndex}@example.test`,
      company: "Analytics Fixture",
      category: "Analytics",
      joinDate: new Date("2026-01-01T00:00:00.000Z"),
    }))),
  });
  await prisma.user.createMany({
    data: [
      {
        id: "analytics-super-admin",
        email: superAdminEmail,
        passwordHash,
        role: "SUPER_ADMIN",
        firstName: "Analytics",
        lastName: "Super Admin",
        status: "ACTIVE",
      },
      ...chapters.slice(0, 200).map((chapter, index) => ({
        id: `analytics-chapter-admin-${index + 1}`,
        email: `analytics.admin.${index + 1}@example.test`,
        passwordHash,
        role: "CHAPTER_ADMIN" as const,
        chapterId: chapter.id,
        firstName: "Analytics",
        lastName: `Admin ${index + 1}`,
        status: index < 100 ? "ACTIVE" as const : "INACTIVE" as const,
      })),
    ],
  });

  // This runs only after `npm run build`, so the browser exercises a production
  // server and a real loopback-only PostgreSQL fixture with ordinary credentials.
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
  spawnSync("docker", ["rm", "--force", containerName], { windowsHide: true, stdio: "ignore" });
});

test("an active Super Admin sees the true 201-row analytics aggregate after ordinary login", async ({ page }) => {
  const analyticsResponses: number[] = [];
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === "/api/admin/analytics") {
      analyticsResponses.push(response.status());
    }
  });

  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Email").fill(superAdminEmail);
  await page.locator("#password").fill(superAdminPassword);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(/traffic-lights/);

  const response = await page.goto(`${baseUrl}/admin/analytics`, { waitUntil: "domcontentloaded" });
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Platform Analytics" })).toBeVisible();
  await expect(page.getByText("201", { exact: true })).toHaveCount(2);
  await expect(page.getByText("402", { exact: true })).toBeVisible();
  await expect(page.getByText("200", { exact: true })).toBeVisible();
  await expect(page.getByText("101", { exact: true })).toHaveCount(3);
  await expect.poll(() => analyticsResponses.length).toBeGreaterThan(0);
  expect(analyticsResponses.every((status) => status === 200)).toBe(true);
});
