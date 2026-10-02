import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

test.setTimeout(180_000);

const repoRoot = process.cwd();
const containerName = `mr-b-profile-browser-${process.pid}`;
const databaseName = "mr_b_profile_browser";
const databasePassword = "mr-b-browser-only";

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
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_BYPASS_PROFILE_OTP: "true",
    BYPASS_PROFILE_OTP: "true",
    REQUIRE_PROFILE_OTP: "false",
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
  throw new Error("Isolated MR-B PostgreSQL fixture did not become ready");
}

async function waitForApp() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (app?.exitCode !== null && app?.exitCode !== undefined) {
      throw new Error(`Isolated Next server exited with ${app.exitCode}`);
    }
    try {
      const response = await fetch(`${baseUrl}/profile/alpha`);
      if (response.status < 500) return;
    } catch {
      // The development server is still starting or compiling its first route.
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

  await prisma.chapter.createMany({
    data: [
      { id: "chapter-alpha", name: "BNI Alpha", slug: "alpha", publicToken: "opaque-alpha" },
      { id: "chapter-beta", name: "BNI Beta", slug: "beta", publicToken: "opaque-beta" },
    ],
  });
  await prisma.member.createMany({
    data: [
      {
        id: "member-alpha",
        chapterId: "chapter-alpha",
        firstName: "Alice",
        lastName: "Alpha",
        email: "alice.alpha@example.test",
        company: "Alpha Company",
        category: "Alpha",
        joinDate: new Date("2024-01-01T00:00:00.000Z"),
      },
      {
        id: "member-beta",
        chapterId: "chapter-beta",
        firstName: "Bruno",
        lastName: "Beta",
        email: "bruno.beta@example.test",
        company: "Beta Company",
        category: "Beta",
        joinDate: new Date("2024-01-01T00:00:00.000Z"),
      },
    ],
  });

  // This isolated browser check is invoked after `npm run build` so it can
  // exercise the production server without a development-overlay POST.
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)], {
    cwd: repoRoot,
    env: safeChildEnv(),
    stdio: "ignore",
    windowsHide: true,
  });
  await waitForApp();
});

test.afterAll(async () => {
  await stopApp();
  await prisma?.$disconnect();
  spawnSync("docker", ["rm", "--force", containerName], {
    windowsHide: true,
    stdio: "ignore",
  });
});

test("keeps A then B then A chapter profile pages isolated in one browser", async ({ page }) => {
  const nonGetRequests: string[] = [];
  const externalRequests: string[] = [];
  page.on("request", (request) => {
    if (["GET", "HEAD"].includes(request.method())) return;
    nonGetRequests.push(`${request.method()} ${request.url()}`);
  });
  await page.route("**/*", async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin !== baseUrl) {
      externalRequests.push(requestUrl.origin);
      await route.abort();
      return;
    }
    await route.continue();
  });

  async function expectOnlyMember(path: string, visible: string, absent: string) {
    const response = await page.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("button", { name: new RegExp(visible) })).toBeVisible();
    await expect(page.getByText(absent, { exact: true })).toHaveCount(0);
  }

  await expectOnlyMember("/profile/alpha", "Alice Alpha", "Bruno Beta");
  await expectOnlyMember("/profile/beta", "Bruno Beta", "Alice Alpha");
  await expectOnlyMember("/profile/alpha", "Alice Alpha", "Bruno Beta");

  const opaqueResponse = await page.goto(`${baseUrl}/profile/opaque-alpha`, { waitUntil: "domcontentloaded" });
  expect(opaqueResponse?.status()).toBe(200);
  await expect(page).toHaveURL(`${baseUrl}/profile/alpha`);
  await expect(page.getByRole("button", { name: /Alice Alpha/ })).toBeVisible();

  const foreignMemberResponse = await page.goto(`${baseUrl}/profile/alpha/member-beta`, { waitUntil: "domcontentloaded" });
  expect(foreignMemberResponse?.status()).toBe(404);
  expect(nonGetRequests).toEqual([]);
  expect(externalRequests).toEqual([]);
});
