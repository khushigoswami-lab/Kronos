import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

test.setTimeout(180_000);

const repoRoot = process.cwd();
const owner = `bni-showrunner-review-policy-browser-${process.pid}`;
const containerName = owner;
const databaseName = "bni_showrunner_review_policy_browser";
const databasePassword = "fixture-only-password";
const password = "ReviewPolicyOnlyPassword!2026";
const chapterId = randomUUID();
const chapterSlug = chapterId;
const adminUserId = `review-policy-browser-admin-${process.pid}`;
const showrunnerUserId = `review-policy-browser-showrunner-${process.pid}`;
const showrunnerMemberId = `review-policy-browser-member-${process.pid}`;
const firstTargetMemberId = `review-policy-browser-target-one-${process.pid}`;
const secondTargetMemberId = `review-policy-browser-target-two-${process.pid}`;
const firstSubmissionId = `review-policy-browser-submission-one-${process.pid}`;
const secondSubmissionId = `review-policy-browser-submission-two-${process.pid}`;
const adminEmail = `review-policy-admin-${process.pid}@fixture.test`;
const showrunnerEmail = `review-policy-showrunner-${process.pid}@fixture.test`;

let databasePort = 0;
let appPort = 0;
let databaseUrl = "";
let baseUrl = "";
let prisma: PrismaClient | undefined;
let app: ChildProcess | undefined;
let containerId = "";

function childEnv(): NodeJS.ProcessEnv {
  const inherited = [
    "PATH", "SystemRoot", "WINDIR", "COMSPEC", "PATHEXT", "APPDATA",
    "LOCALAPPDATA", "USERPROFILE", "HOMEDRIVE", "HOMEPATH", "TEMP", "TMP",
  ] as const;
  const system = Object.fromEntries(inherited.flatMap((key) => process.env[key] ? [[key, process.env[key]]] : []));
  return {
    ...system,
    DATABASE_URL: databaseUrl,
    NEXTAUTH_SECRET: "bni-showrunner-review-policy-browser-secret-only",
    AUTH_SECRET: "bni-showrunner-review-policy-browser-secret-only",
    NEXTAUTH_URL: baseUrl,
    AUTH_URL: baseUrl,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    EMAIL_SERVER: "",
    EMAIL_FROM: "",
    RESEND_API_KEY: "",
    WORKER_API_KEY: "",
    BNI_USERNAME: "",
    BNI_PASSWORD: "",
    NEXT_PUBLIC_BYPASS_PROFILE_OTP: "",
    BYPASS_PROFILE_OTP: "",
    REQUIRE_PROFILE_OTP: "",
  };
}

function command(name: string, args: string[], env?: NodeJS.ProcessEnv) {
  return execFileSync(name, args, { cwd: repoRoot, env, encoding: "utf8", stdio: "pipe", windowsHide: true });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close((error) => error ? reject(error) : address && typeof address !== "string" ? resolve(address.port) : reject(new Error("No loopback port available")));
    });
  });
}

async function waitForDatabase() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (spawnSync("docker", ["exec", containerName, "pg_isready", "-U", "postgres", "-d", databaseName], { stdio: "ignore", windowsHide: true }).status === 0) return;
    await delay(1_000);
  }
  throw new Error("Dedicated review-policy browser PostgreSQL fixture did not become ready");
}

async function waitForApp() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (app?.exitCode !== null && app?.exitCode !== undefined) throw new Error(`Dedicated Next server exited with ${app.exitCode}`);
    try {
      const response = await fetch(`${baseUrl}/login`);
      if (response.status < 500) return;
    } catch {
      // The server is still starting.
    }
    await delay(250);
  }
  throw new Error("Dedicated Next server did not become ready");
}

async function stopApp() {
  if (!app || app.exitCode !== null) return;
  app.kill();
  for (let attempt = 0; attempt < 20 && app.exitCode === null; attempt += 1) await delay(250);
  if (app.exitCode === null && app.pid) {
    spawnSync("taskkill", ["/pid", String(app.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
  }
}

async function signIn(page: import("@playwright/test").Page, email: string) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(/\/(?:traffic-lights|members)/);
  const sessionResponse = await page.request.get(`${baseUrl}/api/auth/session`);
  const session = await sessionResponse.json() as { user?: { id?: string } };
  if (!sessionResponse.ok() || !session.user?.id) {
    throw new Error(`Ordinary credential login did not retain a session (HTTP ${sessionResponse.status()})`);
  }
}

test.beforeAll(async () => {
  databasePort = await freePort();
  appPort = await freePort();
  databaseUrl = `postgresql://postgres:${databasePassword}@127.0.0.1:${databasePort}/${databaseName}?schema=public`;
  // Keep the browser cookie origin identical to the host emitted by the credential callback.
  baseUrl = `http://localhost:${appPort}`;

  if (command("docker", ["ps", "-a", "--format", "{{.Names}}"]).split(/\r?\n/).includes(containerName)) {
    throw new Error(`Refusing to reuse browser fixture ${containerName}`);
  }
  containerId = command("docker", [
    "run", "--detach", "--name", containerName,
    "--label", `owner=${owner}`,
    "--label", "scope=synthetic-loopback-browser-fixture",
    "--env", `POSTGRES_PASSWORD=${databasePassword}`,
    "--env", `POSTGRES_DB=${databaseName}`,
    "--publish", `127.0.0.1:${databasePort}:5432`,
    "postgres:16-alpine",
  ]).trim();
  await waitForDatabase();
  command(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], childEnv());
  prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  await prisma.$connect();

  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.chapter.create({
    data: {
      id: chapterId,
      name: "Review Policy Browser Chapter",
      slug: chapterSlug,
      status: "ACTIVE",
      pptSetupCompletedAt: new Date("2026-01-01T00:00:00.000Z"),
      settings: { unrelatedSetting: "retain", permissions: { profileApprovalRoles: ["vp"], retainLegacyValue: true } },
    },
  });
  // Roles is intentionally disabled by the default global plan map. Enable its
  // normal PPT-backed route for this isolated administrator UI acceptance flow.
  await prisma.platformSettings.upsert({
    where: { id: "singleton" },
    create: { id: "singleton", pagePlanMap: { "/roles": "ppt" } },
    update: { pagePlanMap: { "/roles": "ppt" } },
  });
  await prisma.user.create({
    data: {
      id: adminUserId,
      email: adminEmail,
      passwordHash,
      role: "SUPER_ADMIN",
      chapterId,
      firstName: "Fixture",
      lastName: "Admin",
      status: "ACTIVE",
    },
  });
  await prisma.member.create({
    data: {
      id: showrunnerMemberId,
      chapterId,
      firstName: "Fixture",
      lastName: "Showrunner",
      email: showrunnerEmail,
      company: "Fixture Co",
      category: "Fixtures",
      joinDate: new Date("2026-01-01T00:00:00.000Z"),
      status: "ACTIVE",
    },
  });
  await prisma.user.create({
    data: {
      id: showrunnerUserId,
      email: showrunnerEmail,
      passwordHash,
      role: "LT_MEMBER",
      chapterId,
      memberId: showrunnerMemberId,
      firstName: "Fixture",
      lastName: "Showrunner",
      status: "ACTIVE",
      allowedPages: [],
    },
  });
  const showrunnerRole = await prisma.roleDefinition.create({
    data: { chapterId, name: "Showrunner", slug: "showrunner", allowMultiple: false, frequency: "TENURE" },
  });
  await prisma.chapterDesignation.create({
    data: { chapterId, memberId: showrunnerMemberId, roleDefinitionId: showrunnerRole.id, isPrimary: true },
  });
  for (const [memberId, submissionId, firstName] of [
    [firstTargetMemberId, firstSubmissionId, "First"],
    [secondTargetMemberId, secondSubmissionId, "Second"],
  ] as const) {
    const member = await prisma.member.create({
      data: {
        id: memberId,
        chapterId,
        firstName,
        lastName: "Target",
        email: `${memberId}@fixture.test`,
        company: "Fixture Co",
        category: "Fixtures",
        joinDate: new Date("2026-01-01T00:00:00.000Z"),
        status: "ACTIVE",
      },
    });
    const profile = await prisma.memberProfile.create({
      data: { memberId: member.id, displayFirstName: firstName, displayLastName: member.lastName },
    });
    await prisma.profileSubmission.create({
      data: {
        id: submissionId,
        memberId: member.id,
        memberProfileId: profile.id,
        submittedData: { displayFirstName: `${firstName} Updated` },
        status: "PENDING",
        revision: 1,
      },
    });
  }

  app = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "localhost", "--port", String(appPort)],
    { cwd: repoRoot, env: childEnv(), stdio: "ignore", windowsHide: true },
  );
  await waitForApp();
});

test.afterAll(async () => {
  await stopApp();
  await prisma?.$disconnect();
  const inspected = spawnSync("docker", ["inspect", containerName, "--format", "{{json .}}"], { encoding: "utf8", windowsHide: true });
  if (inspected.status === 0) {
    const record = JSON.parse(inspected.stdout) as { Id: string; Config: { Labels?: Record<string, string> } };
    if (record.Id === containerId && record.Config.Labels?.owner === owner && record.Config.Labels?.scope === "synthetic-loopback-browser-fixture") {
      spawnSync("docker", ["rm", "--force", containerName], { windowsHide: true, stdio: "ignore" });
    }
  }
});

test("an ordinary admin saves the canonical policy and an already logged-in Showrunner loses review authority immediately", async ({ browser, page }) => {
  await signIn(page, adminEmail);
  await page.goto(`${baseUrl}/${chapterSlug}/roles`);
  await expect(page.getByRole("heading", { name: "Roles & Logins" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Vice President" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Showrunner" })).not.toBeChecked();

  const enablePolicy = page.waitForResponse((response) =>
    response.request().method() === "PATCH" && response.url().includes(`/api/chapters/${chapterId}/settings`),
  );
  await page.getByRole("checkbox", { name: "Showrunner" }).click();
  expect((await enablePolicy).status()).toBe(200);

  await expect.poll(async () => (await prisma!.chapter.findUniqueOrThrow({ where: { id: chapterId } })).settings).toMatchObject({
    unrelatedSetting: "retain",
    permissions: { profileApprovalRoles: ["vp"], retainLegacyValue: true },
    profileReviewApprovalRoles: ["vp", "showrunner"],
  });

  const showrunnerContext = await browser.newContext();
  const showrunnerPage = await showrunnerContext.newPage();
  await signIn(showrunnerPage, showrunnerEmail);
  const initialApproval = await showrunnerPage.request.put(
    `${baseUrl}/api/chapters/${chapterId}/profile-submissions/${firstSubmissionId}`,
    { data: { action: "approve" } },
  );
  expect(initialApproval.status()).toBe(200);

  const revokePolicy = page.waitForResponse((response) =>
    response.request().method() === "PATCH" && response.url().includes(`/api/chapters/${chapterId}/settings`),
  );
  await page.getByRole("checkbox", { name: "Showrunner" }).click();
  expect((await revokePolicy).status()).toBe(200);

  const revokedApproval = await showrunnerPage.request.put(
    `${baseUrl}/api/chapters/${chapterId}/profile-submissions/${secondSubmissionId}`,
    { data: { action: "approve" } },
  );
  expect(revokedApproval.status()).toBe(403);
  await expect(prisma!.profileSubmission.findUniqueOrThrow({ where: { id: secondSubmissionId } })).resolves.toMatchObject({ status: "PENDING" });
  const audits = await prisma!.chapterPermissionAudit.findMany({ where: { chapterId }, orderBy: { createdAt: "asc" } });
  expect(audits).toHaveLength(2);
  expect(audits.map((audit) => audit.afterJson)).toEqual([
    { profileReviewApprovalRoles: ["vp", "showrunner"] },
    { profileReviewApprovalRoles: ["vp"] },
  ]);
  await showrunnerContext.close();
});
