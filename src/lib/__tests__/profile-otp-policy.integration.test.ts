// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const enabled = process.env.RUN_PROFILE_OTP_POLICY_INTEGRATION === "1";
const containerName = `bni-profile-otp-policy-${process.pid}`;
const fixtureOwner = `bni-profile-otp-policy-${process.pid}`;
const grantMigration = path.resolve(process.cwd(), "prisma/migrations/20261003132000_add_profile_access_grant/migration.sql");
const policyMigration = path.resolve(process.cwd(), "prisma/migrations/20261003132100_existing_profile_otp_off/migration.sql");
let databaseUrl = "";
let createdContainerId: string | undefined;

function docker(args: string[], input?: string): string {
  return execFileSync("docker", args, { encoding: "utf8", input }).trim();
}
function sql(statement: string): string {
  return docker(["exec", "-i", containerName, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "profiles"], statement);
}
async function waitForPostgres(): Promise<void> {
  let observedInitServer = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      docker(["exec", containerName, "pg_isready", "-U", "postgres", "-d", "profiles"]);
      if (observedInitServer) {
        docker(["exec", containerName, "psql", "-U", "postgres", "-d", "profiles", "-tAc", "SELECT 1"]);
        return;
      }
      observedInitServer = true;
      await new Promise((resolve) => setTimeout(resolve, 2_500));
    } catch {
      // Container startup has not reached the serving PostgreSQL process.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Disposable Postgres did not become ready");
}

const describeIntegration = enabled ? describe : describe.skip;

describeIntegration("profile OTP policy and retained grant contract", () => {
  beforeAll(async () => {
    expect(existsSync(grantMigration)).toBe(true);
    expect(existsSync(policyMigration)).toBe(true);
    createdContainerId = docker([
      "run", "-d", "--rm", "--name", containerName,
      "--label", `bni.campaign.fixture=${fixtureOwner}`,
      "-p", "127.0.0.1::5432",
      "-e", "POSTGRES_PASSWORD=postgres", "-e", "POSTGRES_DB=profiles",
      "postgres:16-alpine",
    ]);
    await waitForPostgres();
    const port = docker(["port", containerName, "5432/tcp"]).match(/:(\d+)\s*$/)?.[1];
    if (!port) throw new Error("Disposable Postgres has no mapped local port");
    databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/profiles?schema=public`;

    sql(`
      CREATE TABLE "Chapter" ("id" TEXT PRIMARY KEY, "settings" JSONB NOT NULL DEFAULT '{}'::jsonb);
      CREATE TABLE "Member" ("id" TEXT PRIMARY KEY, "chapterId" TEXT NOT NULL REFERENCES "Chapter"("id"));
      CREATE TABLE "ProfileOtp" (
        "id" TEXT PRIMARY KEY, "memberId" TEXT NOT NULL REFERENCES "Member"("id"),
        "codeHash" TEXT NOT NULL, "email" TEXT NOT NULL, "verified" BOOLEAN NOT NULL DEFAULT false,
        "expiresAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO "Chapter" ("id", "settings") VALUES
        ('missing', '{}'::jsonb),
        ('on', '{"requireProfileOtp":true}'::jsonb),
        ('off', '{"requireProfileOtp":false}'::jsonb),
        ('grant-chapter', '{"requireProfileOtp":true}'::jsonb);
      INSERT INTO "Member" ("id", "chapterId") VALUES ('grant-member', 'grant-chapter');
    `);
    docker(["cp", grantMigration, `${containerName}:/grant.sql`]);
    docker(["cp", policyMigration, `${containerName}:/policy.sql`]);
    docker(["exec", containerName, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "profiles", "-f", "/grant.sql"]);
    docker(["exec", containerName, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "profiles", "-f", "/policy.sql"]);
  }, 30_000);

  afterAll(() => {
    if (!enabled || !createdContainerId) return;
    try {
      const owner = docker(["inspect", "--format", '{{index .Config.Labels "bni.campaign.fixture"}}', createdContainerId]);
      if (owner === fixtureOwner) docker(["rm", "-f", createdContainerId]);
    } catch {
      // Docker --rm may already have cleaned an interrupted disposable fixture.
    }
  });

  it("backfills only missing chapter policy values to OFF", () => {
    expect(sql(`SELECT "id" || ':' || COALESCE("settings"->>'requireProfileOtp', 'missing') FROM "Chapter" ORDER BY "id";`))
      .toContain("missing:false");
    expect(sql(`SELECT "id" || ':' || COALESCE("settings"->>'requireProfileOtp', 'missing') FROM "Chapter" ORDER BY "id";`))
      .toContain("on:true");
    expect(sql(`SELECT "id" || ':' || COALESCE("settings"->>'requireProfileOtp', 'missing') FROM "Chapter" ORDER BY "id";`))
      .toContain("off:false");
  });

  it("atomically issues one retained grant, consumes it once, and replays only its exact receipt", async () => {
    process.env.DATABASE_URL = databaseUrl;
    delete (globalThis as Record<string, unknown>).prisma;
    vi.resetModules();
    const [{ prisma }, service, { hashOtp }] = await Promise.all([
      import("@/lib/prisma"),
      import("@/lib/profile-access-grant-service"),
      import("@/lib/otp"),
    ]);
    const recipient = "member@example.test";
    const now = new Date();
    try {
      await prisma.profileOtp.create({
        data: {
          id: "otp-grant-1", memberId: "grant-member", email: recipient,
          codeHash: hashOtp("123456"), expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
        },
      });
      const issue = (grantId: string, nonce: string) => prisma.$transaction((tx) => service.issueProfileAccessGrant(tx, {
        chapterId: "grant-chapter", memberId: "grant-member", recipient, otpCode: "123456", grantId, nonce, now,
      }));
      const [first, second] = await Promise.all([
        issue("grant-1", "nonce-abcdefghijklmnopqrstuvwxyz-1"),
        issue("grant-2", "nonce-abcdefghijklmnopqrstuvwxyz-2"),
      ]);
      expect([first, second].filter((result) => result.ok)).toHaveLength(1);
      expect(await prisma.profileAccessGrant.count()).toBe(1);
      expect((await prisma.profileOtp.findUnique({ where: { id: "otp-grant-1" } }))?.verified).toBe(true);

      const issued = first.ok ? first : second;
      const nonce = first.ok ? "nonce-abcdefghijklmnopqrstuvwxyz-1" : "nonce-abcdefghijklmnopqrstuvwxyz-2";
      expect(issued.ok).toBe(true);
      if (!issued.ok) throw new Error("Expected one issued grant");
      const write = { ok: true as const, created: true, replayed: false, submission: { id: "submission-1", revision: 1 } };
      const consume = (requestId: string, payloadHash: string) => prisma.$transaction((tx) => service.consumeProfileAccessGrantForSubmission(tx, {
        grantId: issued.grantId, nonce, chapterId: "grant-chapter", memberId: "grant-member", recipient,
        requestId, payloadHash, submit: async () => write,
      }));
      await expect(consume("request-1", "payload-1")).resolves.toEqual({ ok: true, write });
      await expect(consume("request-1", "payload-1")).resolves.toEqual({ ok: true, write });
      await expect(consume("request-1", "payload-changed")).resolves.toEqual({ ok: false, reason: "CONFLICT" });
      await expect(prisma.profileOtp.delete({ where: { id: "otp-grant-1" } })).rejects.toMatchObject({ code: "P2003" });
    } finally {
      await prisma.$disconnect();
      delete (globalThis as Record<string, unknown>).prisma;
      delete process.env.DATABASE_URL;
    }
  }, 30_000);
});
