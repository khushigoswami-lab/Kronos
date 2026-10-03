import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcrypt";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

test.setTimeout(240_000);

const repoRoot = process.cwd();
const fixtureLabel = `gogreen.ppt-layout-preview=${process.pid}`;
const databaseName = "ppt_layout_preview";
const databasePassword = "ppt-layout-preview-only";
const superAdminId = "ppt-layout-preview-super-admin";
const superAdminEmail = "ppt-layout-preview-admin@example.test";
const superAdminPassword = "PptLayoutPreviewOnly!2026";
const chapterA = "ppt-layout-preview-chapter-a";
const chapterB = "ppt-layout-preview-chapter-b";
const layoutA = "ppt-layout-preview-layout-a";
const slideKey = "slide_42_new_induction_title";

function exportedSlideText(archivePath: string): string[] {
  const script = [
    "import json, sys, zipfile",
    "from pathlib import Path",
    "from pptx import Presentation",
    "archive = Path(sys.argv[1])",
    "with zipfile.ZipFile(archive) as z:",
    "    pptx_path = archive.with_suffix('.pptx')",
    "    pptx_path.write_bytes(z.read('main.pptx'))",
    "presentation = Presentation(pptx_path)",
    "print(json.dumps([shape.text for slide in presentation.slides for shape in slide.shapes if hasattr(shape, 'text') and shape.text.strip()]))",
  ].join("\n");
  return JSON.parse(command("python", ["-c", script, archivePath])) as string[];
}

let databasePort = 0;
let appPort = 0;
let pptPort = 0;
let databaseUrl = "";
let baseUrl = "";
let pptUrl = "";
let databaseContainerId: string | undefined;
let pptContainerId: string | undefined;
let prisma: PrismaClient | undefined;
let app: ChildProcess | undefined;

function command(name: string, args: string[], env?: NodeJS.ProcessEnv): string {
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
    PPT_SERVICE_URL: pptUrl,
    NEXTAUTH_SECRET: "ppt-layout-preview-local-only-secret",
    AUTH_SECRET: "ppt-layout-preview-local-only-secret",
    NEXTAUTH_URL: baseUrl,
    AUTH_URL: baseUrl,
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    EMAIL_SERVER: "",
    EMAIL_FROM: "",
    RESEND_API_KEY: "",
  };
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") return reject(new Error("No loopback port"));
      server.close((error) => error ? reject(error) : resolve(address.port));
    });
  });
}

async function waitFor(url: string, label: string, attempts = 80): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (app?.exitCode !== null && app?.exitCode !== undefined) {
      throw new Error(`Fixture Next server exited with ${app.exitCode}`);
    }
    try {
      const response = await fetch(url);
      if (response.status < 500) return;
    } catch {
      // Still starting.
    }
    await delay(250);
  }
  throw new Error(`${label} did not become ready`);
}

async function stopApp(): Promise<void> {
  if (!app || app.exitCode !== null) return;
  app.kill();
  for (let attempt = 0; attempt < 20 && app.exitCode === null; attempt += 1) await delay(250);
  if (app.exitCode === null && app.pid) {
    spawnSync("taskkill", ["/pid", String(app.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
  }
}

function removeOwnedContainer(id: string | undefined): void {
  if (!id) return;
  const label = spawnSync(
    "docker",
    ["inspect", "--format", '{{ index .Config.Labels "gogreen.ppt-layout-preview" }}', id],
    { encoding: "utf8", windowsHide: true },
  );
  if (label.status === 0 && label.stdout.trim() === String(process.pid)) {
    spawnSync("docker", ["rm", "--force", id], { windowsHide: true, stdio: "ignore" });
  }
}

async function loginAndSelectChapter(page: import("@playwright/test").Page, chapterId: string) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Email").fill(superAdminEmail);
  await page.locator("#password").fill(superAdminPassword);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(/traffic-lights/);
  await page.evaluate(({ userId, selected }) => {
    sessionStorage.setItem(`selectedChapterId:${userId}`, selected);
  }, { userId: superAdminId, selected: chapterId });
}

test.beforeAll(async () => {
  databasePort = await freePort();
  appPort = await freePort();
  pptPort = await freePort();
  databaseUrl = `postgresql://postgres:${databasePassword}@127.0.0.1:${databasePort}/${databaseName}?schema=public`;
  baseUrl = `http://127.0.0.1:${appPort}`;
  pptUrl = `http://127.0.0.1:${pptPort}`;

  const databaseContainerName = `ppt-layout-preview-db-${process.pid}`;
  const pptContainerName = `ppt-layout-preview-ppt-${process.pid}`;
  const existing = command("docker", ["ps", "-a", "--format", "{{.Names}}"]).split(/\r?\n/);
  expect(existing).not.toContain(databaseContainerName);
  expect(existing).not.toContain(pptContainerName);

  databaseContainerId = command("docker", [
    "run", "--detach", "--name", databaseContainerName,
    "--label", fixtureLabel,
    "--env", `POSTGRES_PASSWORD=${databasePassword}`,
    "--env", `POSTGRES_DB=${databaseName}`,
    "--publish", `127.0.0.1:${databasePort}:5432`,
    "postgres:16-alpine",
  ]).trim();
  await waitFor(`http://127.0.0.1:${databasePort}`, "database TCP", 1).catch(async () => {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (spawnSync("docker", ["exec", databaseContainerId!, "pg_isready", "-U", "postgres", "-d", databaseName], { windowsHide: true, stdio: "ignore" }).status === 0) return;
      await delay(1_000);
    }
    throw new Error("Fixture PostgreSQL did not become ready");
  });

  pptContainerId = command("docker", [
    "run", "--detach", "--name", pptContainerName,
    "--label", fixtureLabel,
    "--env", "PPT_JOB_ROOT=/app/data/ppt-jobs",
    "--env", "PPT_JOB_WORK_ROOT=/app/data/ppt-work",
    "--env", "PPT_JOB_DOWNLOAD_ROOT=/app/static/downloads",
    "--env", "PPT_JOB_ALLOWED_ATTACHMENT_ROOTS=/app/static/uploads,/app/public/uploads,/app/uploads",
    "--env", "PPT_JOB_QUEUE_LIMIT=3",
    "--env", "PPT_JOB_RETENTION_SECONDS=86400",
    "--env", "PPT_JOB_MAX_READY=10",
    "--env", "PPT_JOB_MAX_BYTES=5368709120",
    "--env", "PPT_JOB_MIN_FREE_BYTES=0",
    "--env", "PPT_JOB_CLEANUP_INTERVAL_SECONDS=3600",
    "--publish", `127.0.0.1:${pptPort}:5051`,
    "gitlab.letsdoitsmartly.com:5050/tds/kronos/ppt-service:weekly-media-20261001",
  ]).trim();
  command("docker", ["exec", pptContainerId, "mkdir", "-p", "/app/static/uploads", "/app/public/uploads", "/app/uploads"]);
  await waitFor(`${pptUrl}/health`, "fixture PPT service", 120);

  command(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], safeChildEnv());
  prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  await prisma.$connect();

  const passwordHash = await bcrypt.hash(superAdminPassword, 12);
  await prisma.chapter.createMany({
    data: [
      { id: chapterA, name: "Layout Preview Chapter A", slug: "layout-preview-a", meetingDay: "WEDNESDAY" },
      { id: chapterB, name: "Layout Preview Chapter B", slug: "layout-preview-b", meetingDay: "WEDNESDAY" },
    ],
  });
  await prisma.user.create({
    data: {
      id: superAdminId,
      email: superAdminEmail,
      passwordHash,
      role: "SUPER_ADMIN",
      firstName: "Layout",
      lastName: "Preview Admin",
      status: "ACTIVE",
    },
  });
  await prisma.member.createMany({
    data: [
      { id: "ppt-layout-member-a", chapterId: chapterA, firstName: "Asha", lastName: "ChapterA", email: "asha.chapter-a@example.test", company: "A Company", category: "A Category", joinDate: new Date("2026-01-01T00:00:00.000Z") },
      { id: "ppt-layout-member-b", chapterId: chapterB, firstName: "Bala", lastName: "ChapterB", email: "bala.chapter-b@example.test", company: "B Company", category: "B Category", joinDate: new Date("2026-01-01T00:00:00.000Z") },
    ],
  });
  await prisma.slideDefinition.createMany({
    data: [
      { id: "ppt-layout-slide-a", chapterId: chapterA, slideKey, label: "Chapter A title", slideType: "DATA_DRIVEN", section: "Fixture", templateKey: "title_only", displayOrder: 1, config: { title: "Chapter A export marker" } },
      { id: "ppt-layout-slide-b", chapterId: chapterB, slideKey, label: "Chapter B title", slideType: "DATA_DRIVEN", section: "Fixture", templateKey: "title_only", displayOrder: 1, config: { title: "Chapter B export marker" } },
    ],
  });
  await prisma.masterLayout.create({
    data: {
      id: layoutA,
      chapterId: chapterA,
      name: "Default — title_only",
      document: {
        version: 1,
        templateKey: "title_only",
        size: { w: 13.333, h: 7.5, unit: "in" },
        background: { type: "color", value: "#FFFFFF" },
        elements: [],
        slots: [],
      },
      createdBy: superAdminId,
      updatedBy: superAdminId,
    },
  });

  app = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)],
    { cwd: repoRoot, env: safeChildEnv(), stdio: "ignore", windowsHide: true },
  );
  await waitFor(`${baseUrl}/login`, "fixture Next server", 120);
});

test.afterAll(async () => {
  await stopApp();
  await prisma?.$disconnect();
  removeOwnedContainer(pptContainerId);
  removeOwnedContainer(databaseContainerId);
});

test("ordinary Super Admin saves and applies a Chapter A layout, previews both chapters, and exports Chapter A", async ({ page }) => {
  await loginAndSelectChapter(page, chapterA);
  await page.goto(`${baseUrl}/layouts`);
  await expect(page.locator(".konvajs-content")).toBeVisible();

  await page.locator(".editor-canvas-backdrop").click({ position: { x: 5, y: 5 } });
  await page.getByRole("button", { name: /^\+ Text/ }).click();
  const [saveResponse] = await Promise.all([
    page.waitForResponse((response) =>
      response.request().method() === "PATCH" &&
      response.url().endsWith(`/api/master-layout/${layoutA}`) &&
      response.ok(),
    ),
    page.getByTitle("Save changes").click(),
  ]);
  expect(saveResponse.ok()).toBe(true);

  const [applyResponse] = await Promise.all([
    page.waitForResponse((response) => response.request().method() === "PATCH" && response.url().includes(`/api/chapters/${chapterA}/active-layout`)),
    page.getByRole("button", { name: "Apply Layout" }).click(),
  ]);
  expect(applyResponse.ok()).toBe(true);

  const [popup, draftPreviewResponse] = await Promise.all([
    page.waitForEvent("popup"),
    page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes(`/api/ppt/preview-slide/${slideKey}`)),
    page.getByTitle("Preview this unsaved draft").click(),
  ]);
  const draftPreviewBody = await draftPreviewResponse.text();
  expect(draftPreviewResponse.status(), draftPreviewBody).toBe(200);
  await expect.poll(() => popup.url(), { timeout: 120_000 }).toMatch(/^blob:/);

  const previewA = await page.request.get(`${baseUrl}/api/ppt/preview-slide/${slideKey}?chapterId=${chapterA}`);
  const previewB = await page.request.get(`${baseUrl}/api/ppt/preview-slide/${slideKey}?chapterId=${chapterB}`);
  expect(previewA.status(), await previewA.text()).toBe(200);
  expect(previewB.status()).toBe(200);
  expect(previewA.headers()["content-type"]).toContain("image/png");
  expect(previewB.headers()["content-type"]).toContain("image/png");
  expect(Buffer.compare(await previewA.body(), await previewB.body())).not.toBe(0);

  const exportResponse = await page.request.post(`${baseUrl}/api/ppt/auto-generate`, {
    data: { chapterId: chapterA, meetingDate: "2026-10-07" },
  });
  expect(exportResponse.status()).toBe(202);
  const job = await exportResponse.json() as { statusUrl: string; downloadUrl: string };
  let status: { status: string; slideKeys: string[]; error?: unknown } | undefined;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const response = await page.request.get(`${baseUrl}${job.statusUrl}`);
    expect(response.ok()).toBe(true);
    status = await response.json() as { status: string; slideKeys: string[]; error?: unknown };
    if (status.status === "READY") break;
    await delay(500);
  }
  expect(status?.status, JSON.stringify(status?.error)).toBe("READY");
  expect(status?.slideKeys).toContain(slideKey);

  const download = await page.request.get(`${baseUrl}${job.downloadUrl}`);
  expect(download.status()).toBe(200);
  const archive = await download.body();
  expect(archive.subarray(0, 2).toString("utf8")).toBe("PK");
  const outputDirectory = path.join(repoRoot, "test-results");
  await mkdir(outputDirectory, { recursive: true });
  const archivePath = path.join(outputDirectory, "ppt-layout-preview-export.zip");
  await writeFile(archivePath, archive);
  expect(exportedSlideText(archivePath)).toContain("Click to add text");

  const chapter = await prisma!.chapter.findUnique({ where: { id: chapterA }, select: { activeMasterLayoutId: true, pptLayoutOption: true } });
  expect(chapter).toMatchObject({ activeMasterLayoutId: layoutA, pptLayoutOption: "CUSTOM" });
});
