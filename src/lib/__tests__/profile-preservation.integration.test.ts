// @vitest-environment node
// P12/P13: the additive database bridge must protect rows that old app
// instances mutate directly, including SQL which never calls TypeScript.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

const enabled = process.env.RUN_PROFILE_PRESERVATION_INTEGRATION === "1";
const containerName = `bni-profile-preservation-${process.pid}`;
const migrationPath = path.resolve(
  process.cwd(),
  "prisma/migrations/20261003120000_profile_preservation/migration.sql",
);
let databaseUrl = "";
let createdContainerId: string | undefined;
const fixtureOwner = `bni-profile-preservation-${process.pid}`;

function docker(args: string[], input?: string): string {
  return execFileSync("docker", args, { encoding: "utf8", input }).trim();
}

function sql(statement: string): string {
  return docker(
    ["exec", "-i", containerName, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "profiles"],
    statement,
  );
}

async function waitForPostgres(): Promise<void> {
  let observedInitServer = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      // The official image starts a temporary init server before replacing it
      // with the serving server. The first readiness result is therefore not
      // usable; let that process finish before asking the final server.
      docker(["exec", containerName, "pg_isready", "-U", "postgres", "-d", "profiles"]);
      if (observedInitServer) {
        docker(["exec", containerName, "psql", "-U", "postgres", "-d", "profiles", "-tAc", "SELECT 1"]);
        return;
      }
      observedInitServer = true;
      await new Promise((resolve) => setTimeout(resolve, 2_500));
    } catch {
      // Docker may not have made the container log stream available yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Disposable Postgres did not become ready");
}

const describeIntegration = enabled ? describe : describe.skip;

async function loadActualPublicProfileRoutes() {
  process.env.DATABASE_URL = databaseUrl;
  delete (globalThis as Record<string, unknown>).prisma;
  vi.resetModules();
  vi.doMock("@/lib/public-token", () => ({
    resolveChapterByToken: vi.fn().mockResolvedValue({
      id: "protected", name: "Synthetic", status: "ACTIVE", settings: {},
    }),
  }));
  vi.doMock("@/lib/otp", () => ({
    checkOtp: vi.fn().mockResolvedValue(true),
    verifyOtp: vi.fn().mockResolvedValue(true),
  }));
  vi.doMock("@/lib/email", () => ({
    sendProfileSubmissionConfirmationEmail: vi.fn().mockResolvedValue(undefined),
    sendProfileSubmissionAdminNotificationEmail: vi.fn().mockResolvedValue(undefined),
  }));
  const [submission, draft, prismaModule] = await Promise.all([
    import("@/app/api/public/[token]/members/[memberId]/profile/route"),
    import("@/app/api/public/[token]/members/[memberId]/profile/draft/route"),
    import("@/lib/prisma"),
  ]);
  return { submission, draft, prisma: prismaModule.prisma };
}

describeIntegration("profile preservation migration bridge", () => {
  beforeAll(async () => {
    expect(existsSync(migrationPath)).toBe(true);
    createdContainerId = docker([
      "run", "-d", "--rm", "--name", containerName,
      "--label", `bni.campaign.fixture=${fixtureOwner}`,
      "-p", "127.0.0.1::5432",
      "-e", "POSTGRES_PASSWORD=postgres",
      "-e", "POSTGRES_DB=profiles",
      "postgres:16-alpine",
    ]);
    await waitForPostgres();
    const port = docker(["port", containerName, "5432/tcp"]).match(/:(\d+)\s*$/)?.[1];
    if (!port) throw new Error("Disposable Postgres has no mapped local port");
    databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/profiles?schema=public`;
    sql(`
      CREATE TYPE "ProfileSubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
      CREATE TYPE "MemberStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'DROPPED');
      CREATE TABLE "Chapter" (
        "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL DEFAULT 'Synthetic',
        "slug" TEXT NOT NULL DEFAULT 'synthetic', "status" TEXT NOT NULL DEFAULT 'ACTIVE',
        "settings" JSONB NOT NULL DEFAULT '{}'::jsonb
      );
      CREATE TABLE "Member" (
        "id" TEXT PRIMARY KEY, "chapterId" TEXT NOT NULL REFERENCES "Chapter"("id"),
        "firstName" TEXT NOT NULL DEFAULT '', "lastName" TEXT NOT NULL DEFAULT '',
        "email" TEXT NOT NULL DEFAULT '', "company" TEXT NOT NULL DEFAULT '', "category" TEXT NOT NULL DEFAULT '',
        "joinDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "status" "MemberStatus" NOT NULL DEFAULT 'ACTIVE', "bniConnectId" TEXT, "phone" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "connectedByMemberId" TEXT, "droppedAt" TIMESTAMP(3)
      );
      CREATE TABLE "MemberProfile" (
        "id" TEXT PRIMARY KEY, "memberId" TEXT UNIQUE NOT NULL REFERENCES "Member"("id"),
        "productServiceVideo" TEXT, "productPhotos" JSONB
      );
      CREATE TABLE "ProfileDraft" (
        "id" TEXT PRIMARY KEY, "memberId" TEXT NOT NULL REFERENCES "Member"("id"),
        "draftData" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE "ProfileSubmission" (
        "id" TEXT PRIMARY KEY, "memberProfileId" TEXT NOT NULL REFERENCES "MemberProfile"("id"),
        "memberId" TEXT REFERENCES "Member"("id"), "submittedData" JSONB NOT NULL,
        "status" "ProfileSubmissionStatus" NOT NULL DEFAULT 'PENDING',
        "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE "ProfileSnapshot" (
        "id" TEXT PRIMARY KEY, "memberId" TEXT NOT NULL, "chapterId" TEXT NOT NULL,
        "snapshotJson" JSONB NOT NULL, "source" TEXT NOT NULL, "triggeredBy" TEXT,
        "triggeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "submissionId" TEXT
      );
      CREATE TABLE "ProfileConsolidationLink" (
        "id" TEXT PRIMARY KEY,
        "sourceChapterId" TEXT NOT NULL, "canonicalChapterId" TEXT NOT NULL,
        "sourceMemberId" TEXT NOT NULL, "canonicalMemberId" TEXT NOT NULL,
        "sourceProfileId" TEXT NOT NULL, "canonicalProfileId" TEXT NOT NULL,
        "evidenceManifestSha256" TEXT NOT NULL, "identityMethod" TEXT NOT NULL,
        "createdByUserId" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX "ProfileDraft_memberId_key" ON "ProfileDraft" ("memberId");
    `);
    docker(["cp", migrationPath, `${containerName}:/migration.sql`]);
    docker(["exec", containerName, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "profiles", "-f", "/migration.sql"]);
    sql(`
      INSERT INTO "Chapter" ("id", "profilePreservationRequired") VALUES
        ('protected', true), ('ordinary', false);
      INSERT INTO "Member" ("id", "chapterId") VALUES
        ('member-protected', 'protected'), ('member-next', 'protected'),
        ('member-old-writer', 'protected'), ('member-ordinary', 'ordinary'),
        ('member-http', 'protected'), ('member-http-replay', 'protected'),
        ('member-http-race', 'protected');
      INSERT INTO "MemberProfile" ("id", "memberId") VALUES
        ('profile-protected', 'member-protected'), ('profile-next', 'member-next'),
        ('profile-old-writer', 'member-old-writer'), ('profile-ordinary', 'member-ordinary'),
        ('profile-http', 'member-http');
      UPDATE "MemberProfile"
      SET "productServiceVideo" = '/uploads/approved.mp4', "productPhotos" = '["/uploads/approved.jpg"]'::jsonb
      WHERE "id" = 'profile-http';
      INSERT INTO "ProfileDraft" ("id", "memberId", "draftData") VALUES
        ('draft-protected', 'member-protected', '{"note":"retain"}'),
        ('draft-next', 'member-next', '{"note":"submitted"}'),
        ('draft-old-writer', 'member-old-writer', '{"note":"old"}'),
        ('draft-http', 'member-http', '{"note":"open"}'),
        ('draft-http-replay', 'member-http-replay', '{"note":"replay"}'),
        ('draft-http-race', 'member-http-race', '{"note":"race"}'),
        ('draft-ordinary', 'member-ordinary', '{"note":"ordinary"}');
      INSERT INTO "ProfileSubmission" ("id", "memberProfileId", "memberId", "submittedData") VALUES
        ('submission-protected', 'profile-protected', 'member-protected', '{"name":"original"}'),
        ('submission-approved-http', 'profile-http', 'member-http', '{"companyName":"Approved Company","productPhotos":["/uploads/approved.jpg"],"videoUrl":"/uploads/approved.mp4"}');
      UPDATE "ProfileSubmission" SET "status" = 'APPROVED' WHERE "id" = 'submission-approved-http';
    `);
  }, 30_000);

  afterAll(() => {
    if (enabled && createdContainerId) {
      try {
        const owner = docker(["inspect", "--format", '{{index .Config.Labels "bni.campaign.fixture"}}', createdContainerId]);
        if (owner === fixtureOwner) docker(["rm", "-f", createdContainerId]);
      } catch {
        // The container may already have been removed by Docker after a test failure.
      }
    }
  });

  it("seals a protected legacy ProfileDraft DELETE instead of removing the retained head", () => {
    sql('DELETE FROM "ProfileDraft" WHERE "id" = \'draft-protected\';');
    expect(
      sql('SELECT "state" || \':\' || "revision" FROM "ProfileDraft" WHERE "id" = \'draft-protected\';'),
    ).toContain("DISCARDED:1");
    expect(
      sql("SELECT count(*) FROM \"ProfileSnapshot\" WHERE \"source\" = 'preservation_bridge_v1:ProfileDraft:DELETE:old';"),
    ).toContain("1");
    expect(() => sql("UPDATE \"ProfileDraft\" SET \"draftData\" = '{\"late\":true}' WHERE \"id\" = 'draft-protected';")).toThrow();
    expect(
      sql("SELECT \"draftData\"::text FROM \"ProfileDraft\" WHERE \"id\" = 'draft-protected';"),
    ).toContain('"note": "retain"');
  });

  it("retains a submitted head while allowing an explicitly guarded monotonic next edit", () => {
    sql(`
      UPDATE "ProfileDraft" SET "state" = 'SUBMITTED', "revision" = 3 WHERE "id" = 'draft-next';
    `);
    expect(() => sql("UPDATE \"ProfileDraft\" SET \"draftData\" = '{\"late\":true}' WHERE \"id\" = 'draft-next';")).toThrow();
    sql(`
      BEGIN;
      SELECT set_config('profile_preservation.reopen_draft_id', 'draft-next', true);
      UPDATE "ProfileDraft"
      SET "state" = 'EDITING', "revision" = 4, "draftData" = '{"note":"next"}'
      WHERE "id" = 'draft-next';
      COMMIT;
    `);
    expect(sql("SELECT \"id\" || ':' || \"state\" || ':' || \"revision\" FROM \"ProfileDraft\" WHERE \"memberId\" = 'member-next';"))
      .toContain("draft-next:EDITING:4");
    expect(sql("SELECT \"draftData\"::text FROM \"ProfileDraft\" WHERE \"id\" = 'draft-next';"))
      .toContain('"note": "next"');
  });

  it("keeps the old Prisma unique relation and ON CONFLICT writer compatible", () => {
    const legacyUpsert = `
      INSERT INTO "ProfileDraft" ("id", "memberId", "draftData")
      VALUES ('ignored-by-conflict', 'member-old-writer', '{"note":"old-client-write"}')
      ON CONFLICT ("memberId") DO UPDATE
      SET "draftData" = EXCLUDED."draftData", "updatedAt" = CURRENT_TIMESTAMP
      RETURNING "id", "memberId", "revision", "state";
    `;
    expect(sql(legacyUpsert)).toMatch(/draft-old-writer\s+\|\s+member-old-writer\s+\|\s+1\s+\|\s+EDITING/);
    expect(sql(`
      SELECT count(*) || ':' || min("id") || ':' || max("state"::text)
      FROM "ProfileDraft" WHERE "memberId" = 'member-old-writer';
    `)).toContain("1:draft-old-writer:EDITING");
    expect(() => sql(`
      UPDATE "ProfileDraft" SET "state" = 'SUBMITTED', "revision" = 2 WHERE "id" = 'draft-old-writer';
      ${legacyUpsert}
    `)).toThrow();
    expect(sql("SELECT \"draftData\"::text FROM \"ProfileDraft\" WHERE \"id\" = 'draft-old-writer';"))
      .toContain('"note": "old-client-write"');
  });

  it("runs submit then delayed legacy autosave through actual route handlers and Prisma/Postgres", async () => {
    const { submission, draft, prisma } = await loadActualPublicProfileRoutes();
    try {
      const submit = await submission.POST(new NextRequest("http://localhost/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          otpCode: "123456", requestId: "http-submit-1", draftId: "draft-http", expectedDraftRevision: 0,
          displayFirstName: "Sasha", displayLastName: "Patel", companyName: "Example", presentingCategory: "Software",
        }),
      }), { params: Promise.resolve({ token: "synthetic", memberId: "member-http" }) });
      expect(submit.status).toBe(200);

      const delayed = await draft.PUT(new NextRequest("http://localhost/draft", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ otpCode: "123456", draftData: { late: true } }),
      }), { params: Promise.resolve({ token: "synthetic", memberId: "member-http" }) });
      expect(delayed.status).toBe(409);
      expect(await delayed.json()).toMatchObject({ recoverable: true, currentRevision: 1 });

      const sealedHead = await prisma.profileDraft.findUnique({
        where: { memberId: "member-http" },
        select: { id: true, state: true, revision: true, draftData: true },
      });
      expect(sealedHead).toEqual({ id: "draft-http", state: "SUBMITTED", revision: 1, draftData: { note: "open" } });
      const archived = await prisma.profileSnapshot.findFirst({
        where: { memberId: "member-http", source: "preservation_v1:draft.legacy_conflict" },
        select: { snapshotJson: true },
      });
      expect(archived?.snapshotJson).toMatchObject({
        payload: { state: "CONFLICT", receivedDraftData: { late: true }, headState: "SUBMITTED" },
      });

      const nextEdit = await draft.PUT(new NextRequest("http://localhost/draft", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          otpCode: "123456", requestId: "http-new-edit-1", draftId: "draft-http", expectedRevision: 1,
          startNewDraft: true, draftData: { note: "next edit" },
        }),
      }), { params: Promise.resolve({ token: "synthetic", memberId: "member-http" }) });
      expect(nextEdit.status).toBe(200);
      expect(await prisma.profileDraft.findUnique({
        where: { memberId: "member-http" }, select: { id: true, state: true, revision: true, draftData: true },
      })).toEqual({ id: "draft-http", state: "EDITING", revision: 2, draftData: { note: "next edit" } });
      expect(await prisma.profileSnapshot.count({
        where: { memberId: "member-http", source: "preservation_v1:draft.new" },
      })).toBe(1);

      const resubmitted = await submission.POST(new NextRequest("http://localhost/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          otpCode: "123456", requestId: "http-resubmit-1", draftId: "draft-http", expectedDraftRevision: 2,
          displayFirstName: "Sasha", displayLastName: "Patel", companyName: "Updated Example", presentingCategory: "Software",
        }),
      }), { params: Promise.resolve({ token: "synthetic", memberId: "member-http" }) });
      expect(resubmitted.status).toBe(200);
      expect(await prisma.profileSubmission.findUnique({
        where: { id: "submission-approved-http" },
        select: { status: true, revision: true, submittedData: true },
      })).toEqual({
        status: "APPROVED",
        revision: 0,
        submittedData: {
          companyName: "Approved Company",
          productPhotos: ["/uploads/approved.jpg"],
          videoUrl: "/uploads/approved.mp4",
        },
      });
      expect(await prisma.profileSubmission.findFirst({
        where: { memberId: "member-http", status: "PENDING" },
        select: { revision: true, submittedData: true },
      })).toMatchObject({
        revision: 2,
        submittedData: { companyName: "Updated Example" },
      });
      expect(await prisma.memberProfile.findUnique({
        where: { id: "profile-http" },
        select: { productServiceVideo: true, productPhotos: true },
      })).toEqual({
        productServiceVideo: "/uploads/approved.mp4",
        productPhotos: ["/uploads/approved.jpg"],
      });
      expect(await prisma.profileSnapshot.count({
        where: { memberId: "member-http", source: "preservation_v1:submission.supersede" },
      })).toBe(1);
    } finally {
      await prisma.$disconnect();
      delete (globalThis as Record<string, unknown>).prisma;
    }
  });

  it("replays a request receipt and serializes a two-tab expected-revision race through actual routes", async () => {
    const { draft, prisma } = await loadActualPublicProfileRoutes();
    const routeParams = (memberId: string) => ({ params: Promise.resolve({ token: "synthetic", memberId }) });
    const autosave = (body: unknown) => new NextRequest("http://localhost/draft", {
      method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    try {
      const first = await draft.PUT(autosave({
        otpCode: "123456", requestId: "replay-1", draftId: "draft-http-replay", expectedRevision: 0,
        draftData: { note: "first" },
      }), routeParams("member-http-replay"));
      expect(first.status).toBe(200);
      const retry = await draft.PUT(autosave({
        otpCode: "123456", requestId: "replay-1", draftId: "draft-http-replay", expectedRevision: 0,
        draftData: { note: "first" },
      }), routeParams("member-http-replay"));
      expect(await retry.json()).toMatchObject({ data: { replayed: true, revision: 1 } });
      const conflictingReuse = await draft.PUT(autosave({
        otpCode: "123456", requestId: "replay-1", draftId: "draft-http-replay", expectedRevision: 1,
        draftData: { note: "different" },
      }), routeParams("member-http-replay"));
      expect(conflictingReuse.status).toBe(409);

      const [tabOne, tabTwo] = await Promise.all([
        draft.PUT(autosave({
          otpCode: "123456", requestId: "tab-one", draftId: "draft-http-race", expectedRevision: 0,
          draftData: { note: "tab one" },
        }), routeParams("member-http-race")),
        draft.PUT(autosave({
          otpCode: "123456", requestId: "tab-two", draftId: "draft-http-race", expectedRevision: 0,
          draftData: { note: "tab two" },
        }), routeParams("member-http-race")),
      ]);
      expect([tabOne.status, tabTwo.status].sort()).toEqual([200, 409]);
      expect(await prisma.profileDraft.findUnique({
        where: { memberId: "member-http-race" }, select: { revision: true, draftData: true },
      })).toMatchObject({ revision: 1 });
      expect(await prisma.profileSnapshot.count({
        where: { memberId: "member-http-replay", source: "preservation_v1:draft.autosave" },
      })).toBe(1);
    } finally {
      await prisma.$disconnect();
      delete (globalThis as Record<string, unknown>).prisma;
    }
  });

  it("captures raw OLD and NEW legacy SQL rows while keeping a protected profile immutable", () => {
    const bridgeRowsBefore = Number(sql(
      "SELECT count(*) FROM \"ProfileSnapshot\" WHERE \"source\" LIKE 'preservation_bridge_v1:ProfileSubmission:UPDATE:%';",
    ).match(/\d+/)?.[0]);
    sql("UPDATE \"ProfileSubmission\" SET \"submittedData\" = '{\"name\":\"changed\"}' WHERE \"id\" = 'submission-protected';");
    const bridgeRowsAfter = Number(sql(
      "SELECT count(*) FROM \"ProfileSnapshot\" WHERE \"source\" LIKE 'preservation_bridge_v1:ProfileSubmission:UPDATE:%';",
    ).match(/\d+/)?.[0]);
    expect(bridgeRowsAfter).toBe(bridgeRowsBefore + 2);
    expect(() => sql("DELETE FROM \"MemberProfile\" WHERE \"id\" = 'profile-protected';")).toThrow();
    expect(sql("SELECT count(*) FROM \"MemberProfile\" WHERE \"id\" = 'profile-protected';")).toContain("1");
  });

  it("blocks destructive protected-parent operations and immutable snapshot updates", () => {
    expect(() => sql("DELETE FROM \"Member\" WHERE \"id\" = 'member-protected';")).toThrow();
    expect(() => sql("UPDATE \"Chapter\" SET \"profilePreservationRequired\" = false WHERE \"id\" = 'protected';")).toThrow();
    expect(() => sql("UPDATE \"ProfileSnapshot\" SET \"source\" = 'changed' WHERE \"chapterId\" = 'protected';")).toThrow();
    expect(() => sql("DELETE FROM \"ProfileSnapshot\" WHERE \"chapterId\" = 'protected';")).toThrow();
    expect(() => sql("DELETE FROM \"ProfileSubmission\" WHERE \"id\" = 'submission-protected';")).toThrow();
    expect(() => sql("DELETE FROM \"Chapter\" WHERE \"id\" = 'protected';")).toThrow();
  });

  it("keeps the reviewed deletion behavior for an ordinary chapter", () => {
    sql("DELETE FROM \"ProfileDraft\" WHERE \"id\" = 'draft-ordinary';");
    expect(sql("SELECT count(*) FROM \"ProfileDraft\" WHERE \"id\" = 'draft-ordinary';")).toContain("0");
  });
});
