import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { shouldRemoveOwnedDockerContainer } from "./support/owned-docker-fixture";

test.setTimeout(240_000);

const repoRoot = process.cwd();
const schemaPath = process.env.J_PRIVATE_PPT_SCHEMA_PATH?.trim() || path.join(repoRoot, "prisma", "schema.prisma");
const schemaRevision = process.env.J_PRIVATE_PPT_SCHEMA_REVISION?.trim();
const containerName = `mr-j-private-ppt-browser-${process.pid}`;
const fixtureOwnerLabel = `mr-j-private-ppt-browser-${process.pid}`;
const fixtureOwnerLabelKey = "com.gogreen.fixture.owner";
const databaseName = "mr_j_private_ppt_browser";
const databasePassword = "mr-j-private-ppt-browser-only";
const password = "PrivatePptBrowserOnly!2026";
const alphaChapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const betaChapterId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const alphaAdminEmail = "alpha-admin.private-ppt@example.test";
const betaAdminEmail = "beta-admin.private-ppt@example.test";
// Use ordinary image dimensions because the real renderer's FFmpeg path
// correctly rejects a 1×1 source as a practical video input.
const fixtureImage = readFileSync(path.join(repoRoot, "public", "images", "bni-logo.png"));

let databasePort = 0;
let appPort = 0;
let rendererPort = 0;
let databaseUrl = "";
let baseUrl = "";
let rendererUrl = "";
let fixtureRoot: string | undefined;
let uploadsDir = "";
let rendererRoot = "";
let prisma: PrismaClient | undefined;
let app: ChildProcess | undefined;
let renderer: ChildProcess | undefined;
let ownedContainerId: string | undefined;
let rendererLog = "";

function captureRendererLog(chunk: Buffer | string) {
  rendererLog = `${rendererLog}${chunk.toString()}`.slice(-12_000);
}

function rendererDiagnostics() {
  const logPath = path.join(rendererRoot, "bni_ppt.log");
  const fileLog = existsSync(logPath) ? readFileSync(logPath, "utf8") : "";
  return `${rendererLog}\n${fileLog}`.slice(-12_000);
}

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
    UPLOAD_DIR: uploadsDir,
    PPT_SERVICE_URL: rendererUrl,
    NEXTAUTH_SECRET: "mr-j-local-browser-secret-that-is-not-a-production-secret",
    AUTH_SECRET: "mr-j-local-browser-secret-that-is-not-a-production-secret",
    NEXTAUTH_URL: baseUrl,
    AUTH_URL: baseUrl,
    NEXTAUTH_TRUST_HOST: "true",
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    EMAIL_SERVER: "",
    EMAIL_FROM: "",
    RESEND_API_KEY: "",
  };
}

function rendererEnv(): NodeJS.ProcessEnv {
  const root = fixtureRoot;
  if (!root) throw new Error("Fixture root is not ready");
  return {
    ...safeChildEnv(),
    PPT_TEST_PORT: String(rendererPort),
    PPT_JOB_ROOT: path.join(root, "jobs"),
    PPT_JOB_WORK_ROOT: path.join(root, "job-work"),
    PPT_JOB_DOWNLOAD_ROOT: path.join(root, "job-downloads"),
    PPT_JOB_ALLOWED_ATTACHMENT_ROOTS: uploadsDir,
    PPT_JOB_QUEUE_LIMIT: "3",
    PPT_JOB_RETENTION_SECONDS: "300",
    PPT_JOB_MAX_READY: "3",
    PPT_JOB_MAX_BYTES: String(100 * 1024 * 1024),
    PPT_JOB_MIN_FREE_BYTES: "0",
    PPT_JOB_CLEANUP_INTERVAL_SECONDS: "1",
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
  throw new Error("Isolated B12 PostgreSQL fixture did not become ready");
}

async function waitForRenderer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (renderer?.exitCode !== null && renderer?.exitCode !== undefined) {
      throw new Error(`Isolated PPT renderer exited with ${renderer.exitCode}`);
    }
    try {
      const response = await fetch(`${rendererUrl}/health`);
      const body = await response.json() as { pptJobs?: { workerAlive?: boolean } };
      if (response.ok && body.pptJobs?.workerAlive === true) return;
    } catch {
      // The isolated renderer is still starting.
    }
    await delay(300);
  }
  throw new Error("Isolated PPT renderer did not become ready");
}

async function waitForApp() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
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

async function stopProcess(process: ChildProcess | undefined) {
  if (!process || process.exitCode !== null) return;
  process.kill();
  for (let attempt = 0; attempt < 20 && process.exitCode === null; attempt += 1) {
    await delay(250);
  }
  if (process.exitCode === null && process.pid) {
    spawnSync("taskkill", ["/pid", String(process.pid), "/t", "/f"], {
      windowsHide: true,
      stdio: "ignore",
    });
  }
}

function createIsolatedRenderer() {
  const root = fixtureRoot;
  if (!root) throw new Error("Fixture root is not ready");
  rendererRoot = path.join(root, "ppt-service");
  cpSync(path.join(repoRoot, "ppt-service"), rendererRoot, {
    recursive: true,
    filter: (source) => {
      const normalized = source.replace(/\\/g, "/");
      return !normalized.includes("/__pycache__/") &&
        !normalized.endsWith("/bni_ppt.log") &&
        !normalized.includes("/static/downloads/") &&
        !normalized.includes("/static/uploads/");
    },
  });
  const driverPath = path.join(rendererRoot, "fixture_server.py");
  writeFileSync(driverPath, [
    "import os",
    "import waitress",
    "_serve = waitress.serve",
    "def fixture_serve(flask_app, **kwargs):",
    "    kwargs['host'] = '127.0.0.1'",
    "    kwargs['port'] = int(os.environ['PPT_TEST_PORT'])",
    "    return _serve(flask_app, **kwargs)",
    "waitress.serve = fixture_serve",
    "import app",
    "app.run_service()",
    "",
  ].join("\n"), "utf8");
  renderer = spawn("py", ["-3", driverPath], {
    cwd: rendererRoot,
    env: rendererEnv(),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  renderer.stdout?.on("data", captureRendererLog);
  renderer.stderr?.on("data", captureRendererLog);
}

async function signIn(page: Page, email: string) {
  await page.goto(`${baseUrl}/login`);
  await page.getByLabel("Email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: "Sign In" }).click();
  await page.waitForURL(/\/(?:traffic-lights|members)$/, { timeout: 15_000 });
}

function removeOwnedFixtureRoot() {
  if (!fixtureRoot) return;
  const expectedPrefix = path.join(os.tmpdir(), "mr-j-private-ppt-");
  if (fixtureRoot.startsWith(expectedPrefix) && existsSync(fixtureRoot)) {
    rmSync(fixtureRoot, { recursive: true, force: true });
  }
}

test.beforeAll(async () => {
  expect(existsSync(schemaPath)).toBe(true);
  databasePort = await getFreePort();
  appPort = await getFreePort();
  rendererPort = await getFreePort();
  databaseUrl = `postgresql://postgres:${databasePassword}@127.0.0.1:${databasePort}/${databaseName}?schema=public`;
  // The application canonicalizes credential callbacks to localhost. Keep the
  // browser origin aligned so the authenticated session cookie is not split
  // between localhost and 127.0.0.1.
  baseUrl = `http://localhost:${appPort}`;
  rendererUrl = `http://127.0.0.1:${rendererPort}`;
  fixtureRoot = mkdtempSync(path.join(os.tmpdir(), "mr-j-private-ppt-"));
  uploadsDir = path.join(fixtureRoot, "uploads");
  mkdirSync(uploadsDir, { recursive: true });
  // The root integration schema is an explicit external fixture dependency.
  // Snapshot it before setup so db push cannot observe an in-progress root
  // integration edit while the generated client is connecting.
  const schemaSnapshotPath = path.join(fixtureRoot, "schema.prisma");
  const schemaBytes = schemaRevision
    ? command("git", ["-C", path.resolve(schemaPath, "..", ".."), "show", `${schemaRevision}:prisma/schema.prisma`])
    : readFileSync(schemaPath);
  writeFileSync(schemaSnapshotPath, schemaBytes);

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

  const dbPushOutput = command(process.execPath, [
    "node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--schema", schemaSnapshotPath,
  ], safeChildEnv());
  prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  await prisma.$connect();
  const chapterColumns = await prisma.$queryRaw<Array<{ column_name: string }>>`
    SELECT column_name FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Chapter'
  `;
  if (!chapterColumns.some((column) => column.column_name === "profilePreservationRequired")) {
    throw new Error(`Fixture schema/client mismatch after db push (${JSON.stringify(chapterColumns)}): ${dbPushOutput}`);
  }

  const bcrypt = await import("bcrypt");
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.chapter.createMany({
    data: [
      {
        id: alphaChapterId,
        name: "BNI Alpha",
        slug: "alpha",
        status: "ACTIVE",
        // This fixture exercises an already configured chapter. It does not
        // bypass onboarding; incomplete chapters remain covered by the gate.
        pptSetupCompletedAt: new Date("2026-10-01T00:00:00.000Z"),
      },
      {
        id: betaChapterId,
        name: "BNI Beta",
        slug: "beta",
        status: "ACTIVE",
        pptSetupCompletedAt: new Date("2026-10-01T00:00:00.000Z"),
      },
    ],
  });
  await prisma.user.createMany({
    data: [
      {
        id: "alpha-admin-private-ppt", email: alphaAdminEmail, passwordHash, role: "CHAPTER_ADMIN",
        chapterId: alphaChapterId, firstName: "Alpha", lastName: "Admin", status: "ACTIVE",
      },
      {
        id: "beta-admin-private-ppt", email: betaAdminEmail, passwordHash, role: "CHAPTER_ADMIN",
        chapterId: betaChapterId, firstName: "Beta", lastName: "Admin", status: "ACTIVE",
      },
    ],
  });

  createIsolatedRenderer();
  await waitForRenderer();
  app = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(appPort)],
    { cwd: repoRoot, env: safeChildEnv(), stdio: "ignore", windowsHide: true },
  );
  await waitForApp();
});

test.afterAll(async () => {
  await stopProcess(app);
  await stopProcess(renderer);
  await prisma?.$disconnect();
  if (ownedContainerId) {
    const ownership = spawnSync(
      "docker",
      ["inspect", "--format", `{{ index .Config.Labels \"${fixtureOwnerLabelKey}\" }}`, ownedContainerId],
      { windowsHide: true, encoding: "utf8" },
    );
    const actualOwnerLabel = ownership.status === 0 ? ownership.stdout.trim() : undefined;
    if (shouldRemoveOwnedDockerContainer(ownedContainerId, actualOwnerLabel, fixtureOwnerLabel)) {
      spawnSync("docker", ["rm", "--force", ownedContainerId], { windowsHide: true, stdio: "ignore" });
    }
  }
  removeOwnedFixtureRoot();
});

test("ordinary chapter administrators retain private drafts and create an isolated asset/countdown/deck", async ({ browser, page }) => {
  const externalRequests: string[] = [];
  const chapterContextRequests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== baseUrl) {
      externalRequests.push(request.url());
    } else if (url.pathname === "/api/ppt/auto-generate") {
      chapterContextRequests.push(request.url());
    }
  });

  await signIn(page, alphaAdminEmail);
  await page.goto(`${baseUrl}/alpha/ppt-builder`);
  await expect(page.getByRole("heading", { name: "PPT Builder" })).toBeVisible();
  await expect.poll(() => chapterContextRequests.some((url) => {
    const parsed = new URL(url);
    return parsed.searchParams.get("chapterId") === alphaChapterId;
  })).toBe(true);
  await page.getByRole("button", { name: "Manual Builder" }).click();
  const welcomeSlide = page.getByRole("button", { name: /Welcome Slide/ });
  await expect(welcomeSlide).toBeVisible();
  await welcomeSlide.click();
  await page.getByPlaceholder("Meeting date").fill("2026-10-03");
  await page.getByRole("button", { name: "Save Cards" }).click();

  await expect.poll(async () => {
    const draft = await page.request.get(`${baseUrl}/api/chapters/${alphaChapterId}/ppt-draft`);
    const json = await draft.json() as { revision?: number };
    return json.revision;
  }).toBe(1);

  const upload = await page.request.post(
    `${baseUrl}/api/uploads/layout-asset?chapterId=${alphaChapterId}`,
    {
      multipart: {
        file: { name: "alpha-source.png", mimeType: "image/png", buffer: fixtureImage },
      },
    },
  );
  expect(upload.status()).toBe(201);
  const source = await upload.json() as { asset: { id: string; url: string } };
  expect(source.asset.url).toContain(`/api/chapters/${alphaChapterId}/ppt-assets/`);
  const privateRead = await page.request.get(`${baseUrl}${source.asset.url}`);
  expect(privateRead.status()).toBe(200);
  expect(Buffer.compare(Buffer.from(await privateRead.body()), fixtureImage)).toBe(0);

  const countdown = await page.request.post(
    `${baseUrl}/api/chapters/${alphaChapterId}/countdown-video`,
    {
      data: {
        assetId: source.asset.id,
        duration: 5,
        timerStyle: "countdown",
        timerPosition: "bottom-right",
        timerSize: "small",
        timerBar: true,
        timerShape: "rectangle",
      },
    },
  );
  if (countdown.status() !== 201) {
    throw new Error(`Countdown renderer returned ${countdown.status()}: ${await countdown.text()}\n${rendererDiagnostics()}`);
  }
  const rendered = await countdown.json() as { asset: { id: string; url: string; mimeType: string } };
  expect(rendered.asset.mimeType).toBe("video/mp4");
  const renderedRead = await page.request.get(`${baseUrl}${rendered.asset.url}`);
  expect(renderedRead.status()).toBe(200);
  expect((await renderedRead.body()).byteLength).toBeGreaterThan(0);

  const savedDraftResponse = await page.request.get(`${baseUrl}/api/chapters/${alphaChapterId}/ppt-draft`);
  expect(savedDraftResponse.status()).toBe(200);
  const savedDraft = await savedDraftResponse.json() as {
    revision: number;
    payload: { slides: Record<string, Record<string, unknown>>; enabled: Record<string, boolean> };
  };
  const payload = {
    slides: {
      ...savedDraft.payload.slides,
      slide_46_weekly_presentation: {
        _cards: [{
          name: "Alpha Presenter",
          business_type: "Fixture Testing",
          company: "Alpha Fixtures",
          video_path: rendered.asset.url,
          timer: "5",
        }],
      },
    },
    enabled: {
      ...savedDraft.payload.enabled,
      slide_01_welcome: true,
      slide_46_weekly_presentation: true,
    },
  };
  const persistMediaDraft = await page.request.put(`${baseUrl}/api/chapters/${alphaChapterId}/ppt-draft`, {
    data: { revision: savedDraft.revision, payload },
  });
  expect(persistMediaDraft.status()).toBe(200);
  const persisted = await persistMediaDraft.json() as { revision: number };
  expect(persisted.revision).toBe(2);

  const admissionResponse = await page.request.post(`${baseUrl}/api/ppt/generate-bundle`, {
    data: { chapterId: alphaChapterId, ...payload },
  });
  expect(admissionResponse.status()).toBe(202);
  const admission = await admissionResponse.json() as { jobId: string; statusUrl: string; downloadUrl: string };
  let terminal: { status: string; slidesCount: number | null; error: unknown } | undefined;
  await expect.poll(async () => {
    const status = await page.request.get(`${baseUrl}${admission.statusUrl}`);
    terminal = await status.json() as { status: string; slidesCount: number | null; error: unknown };
    return terminal.status;
  }, { timeout: 150_000, intervals: [500, 1_000, 2_000] }).toBe("READY");
  expect(terminal?.slidesCount).toBe(2);

  const download = await page.request.get(`${baseUrl}${admission.downloadUrl}`);
  expect(download.status()).toBe(200);
  const downloadedDeck = Buffer.from(await download.body());
  expect(downloadedDeck.byteLength).toBeGreaterThan(1_000);
  const deckPath = path.join(fixtureRoot!, "alpha-private-deck.zip");
  writeFileSync(deckPath, downloadedDeck);
  const inspection = JSON.parse(command("py", ["-3", "-c", [
    "import io,json,sys,zipfile",
    "bundle=zipfile.ZipFile(sys.argv[1])",
    "main=bundle.read('main.pptx')",
    "deck=zipfile.ZipFile(io.BytesIO(main))",
    "names=deck.namelist()",
    "print(json.dumps({'bundle':bundle.namelist(),'slides':sum(n.startswith('ppt/slides/slide') and n.endswith('.xml') for n in names),'mp4':sum(n.startswith('ppt/media/') and n.endswith('.mp4') for n in names)}))",
  ].join(";"), deckPath], safeChildEnv()));
  expect(inspection.bundle).toEqual(["main.pptx"]);
  expect(inspection.slides).toBe(2);
  expect(inspection.mp4).toBeGreaterThanOrEqual(1);

  const betaContext = await browser.newContext();
  const betaPage = await betaContext.newPage();
  await signIn(betaPage, betaAdminEmail);
  const alphaFromBeta = await betaPage.request.get(`${baseUrl}/api/chapters/${alphaChapterId}/ppt-draft`);
  expect(alphaFromBeta.status()).toBe(403);
  const betaDraft = await betaPage.request.put(`${baseUrl}/api/chapters/${betaChapterId}/ppt-draft`, {
    data: { revision: 0, payload: { slides: { slide_01_welcome: { _cards: [{ date: "beta-only" }] } }, enabled: { slide_01_welcome: true } } },
  });
  expect(betaDraft.status()).toBe(200);
  await betaContext.close();

  const alphaAfterBeta = await page.request.get(`${baseUrl}/api/chapters/${alphaChapterId}/ppt-draft`);
  expect(alphaAfterBeta.status()).toBe(200);
  const alphaAfterBetaJson = await alphaAfterBeta.json() as { revision: number; payload: { slides: Record<string, unknown> } };
  expect(alphaAfterBetaJson.revision).toBe(2);
  expect(alphaAfterBetaJson.payload.slides.slide_46_weekly_presentation).toBeTruthy();
  expect(externalRequests).toEqual([]);
});

test("every retired legacy PPT endpoint is bodyless 410 for an anonymous browser context", async ({ browser }) => {
  const anonymous = await browser.newContext();
  const legacyPaths = [
    "/api/ppt",
    "/api/ppt/members",
    "/api/ppt/stats",
    "/api/ppt/seating-arrangement",
  ];
  const methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
  for (const legacyPath of legacyPaths) {
    for (const method of methods) {
      const response = await anonymous.request.fetch(`${baseUrl}${legacyPath}`, { method });
      expect(response.status(), `${method} ${legacyPath}`).toBe(410);
      expect(await response.text(), `${method} ${legacyPath}`).toBe("");
    }
  }
  await anonymous.close();
});
