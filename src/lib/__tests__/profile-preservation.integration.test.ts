// @vitest-environment node
// P12/P13: the additive database bridge must protect rows that old app
// instances mutate directly, including SQL which never calls TypeScript.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const enabled = process.env.RUN_PROFILE_PRESERVATION_INTEGRATION === "1";
const containerName = `bni-profile-preservation-${process.pid}`;
const migrationPath = path.resolve(
  process.cwd(),
  "prisma/migrations/20261003120000_profile_preservation/migration.sql",
);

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

describeIntegration("profile preservation migration bridge", () => {
  beforeAll(async () => {
    expect(existsSync(migrationPath)).toBe(true);
    docker([
      "run", "-d", "--rm", "--name", containerName,
      "-e", "POSTGRES_PASSWORD=postgres",
      "-e", "POSTGRES_DB=profiles",
      "postgres:16-alpine",
    ]);
    await waitForPostgres();
    sql(`
      CREATE TYPE "ProfileSubmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
      CREATE TABLE "Chapter" ("id" TEXT PRIMARY KEY, "settings" JSONB NOT NULL DEFAULT '{}'::jsonb);
      CREATE TABLE "Member" ("id" TEXT PRIMARY KEY, "chapterId" TEXT NOT NULL REFERENCES "Chapter"("id"));
      CREATE TABLE "MemberProfile" ("id" TEXT PRIMARY KEY, "memberId" TEXT UNIQUE NOT NULL REFERENCES "Member"("id"));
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
      CREATE UNIQUE INDEX "ProfileDraft_memberId_key" ON "ProfileDraft" ("memberId");
    `);
    docker(["cp", migrationPath, `${containerName}:/migration.sql`]);
    docker(["exec", containerName, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "profiles", "-f", "/migration.sql"]);
    sql(`
      INSERT INTO "Chapter" ("id", "profilePreservationRequired") VALUES
        ('protected', true), ('ordinary', false);
      INSERT INTO "Member" ("id", "chapterId") VALUES
        ('member-protected', 'protected'), ('member-ordinary', 'ordinary');
      INSERT INTO "MemberProfile" ("id", "memberId") VALUES
        ('profile-protected', 'member-protected'), ('profile-ordinary', 'member-ordinary');
      INSERT INTO "ProfileDraft" ("id", "memberId", "draftData") VALUES
        ('draft-protected', 'member-protected', '{"note":"retain"}'),
        ('draft-ordinary', 'member-ordinary', '{"note":"ordinary"}');
      INSERT INTO "ProfileSubmission" ("id", "memberProfileId", "memberId", "submittedData") VALUES
        ('submission-protected', 'profile-protected', 'member-protected', '{"name":"original"}');
    `);
  }, 30_000);

  afterAll(() => {
    if (enabled) {
      try {
        docker(["rm", "-f", containerName]);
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

  it("retains a submitted head while allowing a distinct explicit next draft", () => {
    sql(`
      INSERT INTO "ProfileDraft" ("id", "memberId", "draftData", "revision", "state")
      VALUES ('draft-submit', 'member-protected', '{"note":"submitted"}', 2, 'EDITING');
      UPDATE "ProfileDraft" SET "state" = 'SUBMITTED', "revision" = 3 WHERE "id" = 'draft-submit';
    `);
    expect(() => sql("UPDATE \"ProfileDraft\" SET \"draftData\" = '{\"late\":true}' WHERE \"id\" = 'draft-submit';")).toThrow();
    sql(`
      INSERT INTO "ProfileDraft" ("id", "memberId", "draftData", "revision", "state")
      VALUES ('draft-next', 'member-protected', '{"note":"next"}', 1, 'EDITING');
    `);
    expect(sql("SELECT count(*) FROM \"ProfileDraft\" WHERE \"memberId\" = 'member-protected';")).toContain("3");
  });

  it("captures raw OLD and NEW legacy SQL rows while keeping a protected profile immutable", () => {
    sql("UPDATE \"ProfileSubmission\" SET \"submittedData\" = '{\"name\":\"changed\"}' WHERE \"id\" = 'submission-protected';");
    expect(
      sql("SELECT count(*) FROM \"ProfileSnapshot\" WHERE \"source\" LIKE 'preservation_bridge_v1:ProfileSubmission:UPDATE:%';"),
    ).toContain("2");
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
