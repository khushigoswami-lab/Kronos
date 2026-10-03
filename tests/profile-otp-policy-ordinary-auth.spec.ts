import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { startMailboxCapture, type MailboxCapture } from "./helpers/profile-otp-policy-fixture";
import { hashOtp } from "@/lib/otp";

test.setTimeout(180_000);

const repoRoot = process.cwd();
const owner = `mr-h-otp-browser-${process.pid}`;
const databaseContainer = owner;
const databaseName = "mr_h_otp_browser";
const databasePassword = "fixture-only-password";
let databaseUrl = "";
let baseUrl = "";
let databasePort = 0;
let appPort = 0;
let prisma: PrismaClient | undefined;
let app: ChildProcess | undefined;
let mailbox: MailboxCapture | undefined;
let databaseContainerId = "";

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => error ? reject(error) : address && typeof address !== "string" ? resolve(address.port) : reject(new Error("no loopback port")));
    });
  });
}

function fixtureEnv(): NodeJS.ProcessEnv {
  const keep = ["PATH", "SystemRoot", "WINDIR", "COMSPEC", "PATHEXT", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "TEMP", "TMP"] as const;
  const system = Object.fromEntries(keep.flatMap((key) => process.env[key] ? [[key, process.env[key]]] : []));
  return {
    ...system,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL: databaseUrl,
    PROFILE_ACCESS_SIGNING_KEY: randomBytes(32).toString("hex"),
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(mailbox?.port),
    SMTP_SECURE: "false",
    SMTP_FROM: "fixture@profile-fixture.local",
  };
}

async function waitForDatabase() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (spawnSync("docker", ["exec", databaseContainer, "pg_isready", "-U", "postgres", "-d", databaseName], { stdio: "ignore", windowsHide: true }).status === 0) return;
    await delay(1_000);
  }
  throw new Error("Fixture PostgreSQL did not become ready");
}

async function waitForApp() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (app?.exitCode !== null && app?.exitCode !== undefined) throw new Error(`Fixture Next server exited ${app.exitCode}`);
    try { if ((await fetch(`${baseUrl}/profile/alpha/member-alpha`)).status < 500) return; } catch { /* start-up */ }
    await delay(250);
  }
  throw new Error("Fixture Next server did not become ready");
}

test.beforeAll(async () => {
  databasePort = await freePort();
  appPort = await freePort();
  mailbox = await startMailboxCapture();
  databaseUrl = `postgresql://postgres:${databasePassword}@127.0.0.1:${databasePort}/${databaseName}?schema=public`;
  baseUrl = `http://127.0.0.1:${appPort}`;
  const existing = spawnSync("docker", ["inspect", databaseContainer], { windowsHide: true, stdio: "ignore" });
  if (existing.status === 0) throw new Error(`Refusing to reuse existing fixture container ${databaseContainer}`);
  databaseContainerId = execFileSync("docker", ["run", "--detach", "--name", databaseContainer, "--label", `profile-write-floor.owner=${owner}`, "--env", `POSTGRES_PASSWORD=${databasePassword}`, "--env", `POSTGRES_DB=${databaseName}`, "--publish", `127.0.0.1:${databasePort}:5432`, "postgres:16-alpine"], { cwd: repoRoot, windowsHide: true, encoding: "utf8" }).trim();
  await waitForDatabase();
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], { cwd: repoRoot, env: fixtureEnv(), windowsHide: true });
  prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  await prisma.chapter.create({ data: { id: "chapter-alpha", name: "BNI Alpha", slug: "alpha", publicToken: "token-alpha", settings: { requireProfileOtp: true } } });
  await prisma.member.create({ data: { id: "member-alpha", chapterId: "chapter-alpha", firstName: "Alice", lastName: "Alpha", email: "alice@profile-fixture.local", company: "Fixture Co", category: "Testing", joinDate: new Date("2024-01-01T00:00:00.000Z") } });
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)], { cwd: repoRoot, env: fixtureEnv(), windowsHide: true, stdio: "ignore" });
  await waitForApp();
});

test.afterAll(async () => {
  if (app?.exitCode === null) app.kill();
  await prisma?.$disconnect();
  await mailbox?.close();
  const inspect = spawnSync("docker", ["inspect", databaseContainer, "--format", "{{json .}}"], { encoding: "utf8", windowsHide: true });
  if (inspect.status === 0) {
    const record = JSON.parse(inspect.stdout) as { Id: string; Config: { Labels?: Record<string, string> } };
    if (record.Id === databaseContainerId && record.Config.Labels?.["profile-write-floor.owner"] === owner) {
      spawnSync("docker", ["rm", "--force", databaseContainer], { windowsHide: true, stdio: "ignore" });
    }
  }
});

test("uses the production OTP email path and grants ordinary browser access without auth bypass", async ({ page, context }) => {
  const draftRequestIds: string[] = [];
  const dirtyBodies: string[] = [];
  let floorOnce = true;
  let expireOnce = true;
  await page.route("**/api/public/alpha/members/member-alpha/profile/draft", async (route) => {
    if (route.request().method() !== "PUT") {
      await route.continue();
      return;
    }
    const body = route.request().postDataJSON() as { requestId?: string };
    const isDirtyFixture = (route.request().postData() ?? "").includes("Alicia");
    if (isDirtyFixture && body.requestId) {
      draftRequestIds.push(body.requestId);
      dirtyBodies.push(route.request().postData() ?? "");
    }
    if (floorOnce && isDirtyFixture) {
      floorOnce = false;
      await route.fulfill({ status: 503, headers: { "Retry-After": "0", "Cache-Control": "no-store" }, body: JSON.stringify({ error: "Profile write floor active" }) });
      return;
    }
    if (expireOnce && isDirtyFixture) {
      expireOnce = false;
      await route.fulfill({ status: 401, body: JSON.stringify({ error: "Profile verification is required" }) });
      return;
    }
    await route.continue();
  });
  await page.goto(`${baseUrl}/profile/alpha/member-alpha`);
  await page.getByRole("button", { name: "Send Verification Code" }).click();
  const code = await mailbox!.waitForOtp();
  const persistedOtp = await prisma!.profileOtp.findFirst({ where: { memberId: "member-alpha" }, orderBy: { createdAt: "desc" } });
  expect(persistedOtp?.codeHash).toBe(hashOtp(code));
  await page.getByPlaceholder("------").fill(code);
  await page.getByRole("button", { name: "Verify & Submit" }).click();
  await expect(page.getByPlaceholder("First name")).toHaveValue("Alice");
  const grant = (await context.cookies()).find((cookie) => cookie.name === "profile_access_grant");
  expect(grant?.httpOnly).toBe(true);
  await page.getByPlaceholder("First name").fill("Alicia");
  await expect(page.getByText("Couldn't save draft")).toBeVisible();
  await expect(page.getByPlaceholder("First name")).toHaveValue("Alicia");
  await page.getByRole("button", { name: "Retry saving draft" }).click();
  await page.getByRole("button", { name: "Send Verification Code" }).click();
  const reverifyCode = await mailbox!.waitForOtp(10_000, code);
  await page.getByPlaceholder("------").fill(reverifyCode);
  await page.getByRole("button", { name: "Verify & Submit" }).click();
  await expect(page.getByText("Saved")).toBeVisible();
  await expect(page.getByPlaceholder("First name")).toHaveValue("Alicia");
  expect(draftRequestIds).toHaveLength(3);
  expect(draftRequestIds[1]).toBe(draftRequestIds[0]);
  expect(draftRequestIds[2]).toBe(draftRequestIds[0]);
  expect(dirtyBodies[1]).toBe(dirtyBodies[0]);
  expect(dirtyBodies[2]).toBe(dirtyBodies[0]);
});
