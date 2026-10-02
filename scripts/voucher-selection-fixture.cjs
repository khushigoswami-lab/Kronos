#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- This executable is intentionally CommonJS for direct Node invocation. */

/*
 * Disposable loopback fixture for tests/voucher-selection.spec.ts.
 *
 * PowerShell:
 *   $env:BNI_VOUCHER_DB_PASSWORD = '<unique local database password>'
 *   $env:BNI_VOUCHER_TEST_PASSWORD = '<synthetic-admin password>'
 *   node .\scripts\voucher-selection-fixture.cjs setup
 *   node .\scripts\voucher-selection-fixture.cjs start
 *   node .\scripts\voucher-selection-fixture.cjs test
 *   node .\scripts\voucher-selection-fixture.cjs teardown
 *
 * `start` stays in the foreground. Run `test` from another terminal. The
 * helper only creates/removes the labelled Docker resources below; it never
 * contacts a shared database, mail provider, or auth/OTP bypass.
 */

const { createServer } = require("node:net");
const { spawn, spawnSync } = require("node:child_process");
const path = require("node:path");
const bcrypt = require("bcrypt");
const { PrismaClient } = require("@prisma/client");

const root = path.resolve(__dirname, "..");
const containerName = "gogreen-voucher-selection-fixture-db";
const volumeName = "gogreen-voucher-selection-fixture-db-data";
const fixtureLabel = "com.gogreen.fixture";
const fixtureValue = "voucher-selection";
const image = "postgres:16-alpine";
const host = "127.0.0.1";
const dbPort = 55436;
const appPort = 3056;
const dbName = "bni_voucher_selection";
const dbUser = "bni_voucher_selection";
const syntheticEmail = process.env.BNI_VOUCHER_TEST_EMAIL || "bni-voucher-selection@example.test";

const inheritedSystemEnvironment = [
  "ALLUSERSPROFILE",
  "APPDATA",
  "COMPUTERNAME",
  "COMSPEC",
  "CommonProgramFiles",
  "CommonProgramFiles(x86)",
  "CommonProgramW6432",
  "HOMEDRIVE",
  "HOMEPATH",
  "LOCALAPPDATA",
  "NUMBER_OF_PROCESSORS",
  "OS",
  "PATH",
  "Path",
  "PATHEXT",
  "PROCESSOR_ARCHITECTURE",
  "PROCESSOR_IDENTIFIER",
  "PROCESSOR_LEVEL",
  "PROCESSOR_REVISION",
  "ProgramData",
  "ProgramFiles",
  "ProgramFiles(x86)",
  "ProgramW6432",
  "PSModulePath",
  "PUBLIC",
  "SystemDrive",
  "SystemRoot",
  "TEMP",
  "TMP",
  "USERDOMAIN",
  "USERNAME",
  "USERPROFILE",
  "WINDIR",
];

function fail(message) {
  throw new Error(`[voucher-selection-fixture] ${message}`);
}

function requiredEnvironment(name) {
  const value = process.env[name];
  if (!value) fail(`${name} is required.`);
  return value;
}

function databaseUrl() {
  const password = requiredEnvironment("BNI_VOUCHER_DB_PASSWORD");
  return `postgresql://${dbUser}:${encodeURIComponent(password)}@${host}:${dbPort}/${dbName}?schema=public`;
}

function childEnvironment(extra = {}) {
  const environment = { NEXT_TELEMETRY_DISABLED: "1" };
  for (const key of inheritedSystemEnvironment) {
    if (process.env[key] !== undefined) environment[key] = process.env[key];
  }
  return { ...environment, ...extra, NEXT_TELEMETRY_DISABLED: "1" };
}

function resolveFixtureBaseUrl(value = process.env.BNI_VOUCHER_BASE_URL || `http://localhost:${appPort}`) {
  let candidate;
  try {
    candidate = new URL(value);
  } catch {
    fail(`BNI_VOUCHER_BASE_URL must use the loopback fixture origin http://localhost:${appPort}.`);
  }

  const expectedOrigin = `http://localhost:${appPort}`;
  if (
    candidate.origin !== expectedOrigin ||
    candidate.username ||
    candidate.password ||
    candidate.pathname !== "/" ||
    candidate.search ||
    candidate.hash
  ) {
    fail(`BNI_VOUCHER_BASE_URL must use the loopback fixture origin ${expectedOrigin}.`);
  }
  return expectedOrigin;
}

function run(file, args, { environment = process.env, capture = false } = {}) {
  const result = spawnSync(file, args, {
    cwd: root,
    env: environment,
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });

  if (result.error) fail(`Could not start ${file}: ${result.error.message}`);
  if (result.status !== 0) fail(`${file} ${args[0] || ""} failed with exit code ${result.status}.`);
  return result.stdout || "";
}

function inspect(kind, name) {
  const result = spawnSync("docker", [kind, "inspect", name], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) return null;
  return JSON.parse(result.stdout)[0] || null;
}

function isOwned(resource) {
  return resource?.Config?.Labels?.[fixtureLabel] === fixtureValue || resource?.Labels?.[fixtureLabel] === fixtureValue;
}

function assertNoFixtureResources() {
  const existingContainer = inspect("container", containerName);
  const existingVolume = inspect("volume", volumeName);
  if (existingContainer || existingVolume) {
    const ownership = [existingContainer, existingVolume].every((resource) => !resource || isOwned(resource));
    if (!ownership) fail("A fixture-named Docker resource is not owned by this helper; refusing to touch it.");
    fail("The previous labelled fixture still exists. Run teardown before setup.");
  }
}

function assertOwnedFixture() {
  const container = inspect("container", containerName);
  if (!container || !isOwned(container)) {
    fail("The labelled loopback database container is not running; run setup first.");
  }
  const binding = container.HostConfig?.PortBindings?.["5432/tcp"]?.[0];
  if (container.Config?.Image !== image || binding?.HostIp !== host || binding?.HostPort !== String(dbPort)) {
    fail("The labelled database container is not the expected PostgreSQL 16 loopback fixture.");
  }
  return container;
}

async function assertLoopbackPortAvailable(port) {
  await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", () => reject(new Error(`Loopback port ${port} is already in use.`)));
    server.listen(port, host, () => server.close(resolve));
  });
}

async function waitForPostgres() {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const result = spawnSync("docker", ["exec", containerName, "pg_isready", "-U", dbUser, "-d", dbName], {
      stdio: "ignore",
    });
    if (result.status === 0) return;
    await new Promise((resolve) => setTimeout(resolve, 1_000));
  }
  fail("PostgreSQL did not become ready within 60 seconds.");
}

async function seedSyntheticData(url) {
  const password = requiredEnvironment("BNI_VOUCHER_TEST_PASSWORD");
  const prisma = new PrismaClient({ datasources: { db: { url } } });

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.upsert({
      where: { email: syntheticEmail },
      update: { passwordHash, role: "SUPER_ADMIN", status: "ACTIVE", firstName: "Voucher", lastName: "Selection" },
      create: { email: syntheticEmail, passwordHash, role: "SUPER_ADMIN", status: "ACTIVE", firstName: "Voucher", lastName: "Selection" },
    });
    await prisma.module.upsert({
      where: { key: "traffic-lights" },
      update: { name: "Traffic Lights", status: "ACTIVE", pricePerMemberPerTenure: 7200, displayOrder: 1 },
      create: { key: "traffic-lights", name: "Traffic Lights", status: "ACTIVE", pricePerMemberPerTenure: 7200, displayOrder: 1 },
    });
    await prisma.module.upsert({
      where: { key: "ppt" },
      update: { name: "Presentation Suite", status: "ACTIVE", pricePerMemberPerTenure: 15000, displayOrder: 2 },
      create: { key: "ppt", name: "Presentation Suite", status: "ACTIVE", pricePerMemberPerTenure: 15000, displayOrder: 2 },
    });
    await prisma.chapter.upsert({
      where: { slug: "kronos" },
      update: { name: "Kronos", status: "ACTIVE" },
      create: { name: "Kronos", slug: "kronos", status: "ACTIVE" },
    });
    await prisma.chapter.upsert({
      where: { slug: "test-kronos" },
      update: { name: "Kronos Test", status: "ACTIVE" },
      create: { name: "Kronos Test", slug: "test-kronos", status: "ACTIVE" },
    });
  } finally {
    await prisma.$disconnect();
  }
}

async function setup() {
  const url = databaseUrl();
  requiredEnvironment("BNI_VOUCHER_TEST_PASSWORD");
  assertNoFixtureResources();
  await assertLoopbackPortAvailable(dbPort);

  run("docker", ["volume", "create", "--label", `${fixtureLabel}=${fixtureValue}`, volumeName]);
  try {
    run("docker", [
      "run",
      "--detach",
      "--name", containerName,
      "--label", `${fixtureLabel}=${fixtureValue}`,
      "--publish", `${host}:${dbPort}:5432`,
      "--env", `POSTGRES_DB=${dbName}`,
      "--env", `POSTGRES_USER=${dbUser}`,
      "--env", `POSTGRES_PASSWORD=${requiredEnvironment("BNI_VOUCHER_DB_PASSWORD")}`,
      "--volume", `${volumeName}:/var/lib/postgresql/data`,
      image,
    ]);
    await waitForPostgres();
    const prismaEnvironment = childEnvironment({ DATABASE_URL: url });
    run(process.execPath, [path.join(root, "node_modules", "prisma", "build", "index.js"), "generate"], { environment: prismaEnvironment });
    run(process.execPath, [path.join(root, "node_modules", "prisma", "build", "index.js"), "db", "push", "--skip-generate"], { environment: prismaEnvironment });
    await seedSyntheticData(url);
  } catch (error) {
    try {
      teardown();
    } catch {
      // Preserve the original setup failure while attempting to clean only helper-labelled resources.
    }
    throw error;
  }

  console.log(`Fixture ready: ${containerName} at ${host}:${dbPort}; synthetic login ${syntheticEmail}.`);
}

function start() {
  assertOwnedFixture();
  const environment = childEnvironment({
    DATABASE_URL: databaseUrl(),
    NEXTAUTH_URL: `http://localhost:${appPort}`,
    NEXTAUTH_SECRET: process.env.BNI_VOUCHER_AUTH_SECRET || "voucher-selection-loopback-auth-secret",
    AUTH_SECRET: process.env.BNI_VOUCHER_AUTH_SECRET || "voucher-selection-loopback-auth-secret",
  });
  const nextBin = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const child = spawn(process.execPath, [nextBin, "dev", "--hostname", "localhost", "--port", String(appPort)], {
    cwd: root,
    env: environment,
    stdio: "inherit",
  });
  child.on("exit", (code) => process.exitCode = code || 0);
}

async function test() {
  assertOwnedFixture();
  requiredEnvironment("BNI_VOUCHER_TEST_PASSWORD");
  const baseURL = resolveFixtureBaseUrl();
  try {
    const response = await fetch(`${baseURL}/login`);
    if (!response.ok) fail(`Expected ${baseURL}/login to return HTTP 200 before browser tests.`);
  } catch (error) {
    fail(`The local app is not ready at ${baseURL}/login: ${error.message}`);
  }

  const environment = childEnvironment({
    BNI_VOUCHER_BASE_URL: baseURL,
    BNI_VOUCHER_TEST_EMAIL: syntheticEmail,
    BNI_VOUCHER_TEST_PASSWORD: requiredEnvironment("BNI_VOUCHER_TEST_PASSWORD"),
  });
  run(process.execPath, [path.join(root, "node_modules", "@playwright", "test", "cli.js"), "test", "--config", "playwright.voucher-selection.config.ts"], { environment });
}

function teardown() {
  const container = inspect("container", containerName);
  if (container) {
    if (!isOwned(container)) fail("Fixture-named database container is not owned by this helper; refusing teardown.");
    run("docker", ["container", "rm", "--force", containerName]);
  }
  const volume = inspect("volume", volumeName);
  if (volume) {
    if (!isOwned(volume)) fail("Fixture-named database volume is not owned by this helper; refusing teardown.");
    run("docker", ["volume", "rm", volumeName]);
  }
  console.log("Voucher-selection fixture resources removed.");
}

async function main() {
  switch (process.argv[2]) {
    case "setup":
      await setup();
      return;
    case "start":
      start();
      return;
    case "test":
      await test();
      return;
    case "teardown":
      teardown();
      return;
    default:
      console.log("Usage: node scripts/voucher-selection-fixture.cjs <setup|start|test|teardown>");
  }
}

module.exports = { childEnvironment, resolveFixtureBaseUrl };

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
