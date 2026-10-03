// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import {
  createProfileConsolidationRepository,
  readCanonicalProfileConsolidationContext,
  readProfileConsolidationContext,
  resolvePublicProfileConsolidation,
} from "../profile-consolidation";

const enabled = process.env.RUN_PROFILE_CONSOLIDATION_PG === "1";
const describeIntegration = enabled ? describe : describe.skip;
const containerName = `bni-profile-consolidation-${process.pid}`;
const fixtureOwner = `bni-profile-consolidation-${process.pid}`;
let databaseUrl = "";
let client: PrismaClient | undefined;

function docker(args: string[], input?: string): string {
  const result = spawnSync("docker", args, { encoding: "utf8", input });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`docker ${args.join(" ")} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function sql(statement: string): string {
  return docker(
    ["exec", "-i", containerName, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "profiles"],
    statement,
  );
}

async function waitForPostgres(): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      docker([
        "exec", containerName, "psql", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "profiles",
        "-c", "SELECT 1",
      ]);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error("Disposable profile-consolidation PostgreSQL did not become ready");
}

describeIntegration("profile consolidation repository with PostgreSQL", () => {
  beforeAll(async () => {
    docker([
      "run", "-d", "--rm", "--name", containerName,
      "--label", `bni.campaign.fixture=${fixtureOwner}`,
      "-p", "127.0.0.1::5432",
      "-e", "POSTGRES_PASSWORD=postgres",
      "-e", "POSTGRES_DB=profiles",
      "postgres:16-alpine",
    ]);
    await waitForPostgres();
    const port = docker(["port", containerName, "5432/tcp"]).match(/:(\d+)\s*$/)?.[1];
    if (!port) throw new Error("Disposable profile-consolidation PostgreSQL has no mapped local port");
    databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/profiles?schema=public`;
    client = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

    sql(`
      CREATE TABLE "User" (
        "id" TEXT PRIMARY KEY,
        "role" TEXT NOT NULL,
        "status" TEXT NOT NULL,
        "activationPending" BOOLEAN NOT NULL
      );
      CREATE TABLE "Chapter" (
        "id" TEXT PRIMARY KEY,
        "slug" TEXT NOT NULL,
        "status" TEXT NOT NULL
      );
      CREATE TABLE "Member" (
        "id" TEXT PRIMARY KEY,
        "chapterId" TEXT NOT NULL REFERENCES "Chapter"("id") ON DELETE RESTRICT,
        "status" TEXT NOT NULL
      );
      CREATE TABLE "MemberProfile" (
        "id" TEXT PRIMARY KEY,
        "memberId" TEXT UNIQUE NOT NULL REFERENCES "Member"("id") ON DELETE RESTRICT
      );
      CREATE TABLE "ProfileDraft" (
        "id" TEXT PRIMARY KEY,
        "memberId" TEXT UNIQUE NOT NULL REFERENCES "Member"("id") ON DELETE RESTRICT,
        "draftData" JSONB NOT NULL,
        "revision" INTEGER NOT NULL,
        "state" TEXT NOT NULL
      );
      CREATE TABLE "ProfileSnapshot" (
        "id" TEXT PRIMARY KEY,
        "chapterId" TEXT NOT NULL REFERENCES "Chapter"("id") ON DELETE RESTRICT,
        "memberId" TEXT NOT NULL REFERENCES "Member"("id") ON DELETE RESTRICT,
        "source" TEXT NOT NULL,
        "snapshotJson" JSONB NOT NULL,
        "triggeredAt" TIMESTAMP(3) NOT NULL,
        "submissionId" TEXT
      );
      ${readFileSync(
        resolve(process.cwd(), "prisma/migrations/20261003143000_profile_consolidation_links/migration.sql"),
        "utf8",
      )}

      INSERT INTO "User" ("id", "role", "status", "activationPending")
      VALUES ('admin', 'SUPER_ADMIN', 'ACTIVE', false);
      INSERT INTO "Chapter" ("id", "slug", "status") VALUES
        ('source', 'source-chapter', 'ACTIVE'),
        ('canonical', 'canonical chapter', 'ACTIVE');
      INSERT INTO "Member" ("id", "chapterId", "status") VALUES
        ('source-member', 'source', 'ACTIVE'),
        ('source-member-2', 'source', 'ACTIVE'),
        ('canonical-member', 'canonical', 'ACTIVE'),
        ('foreign-member', 'canonical', 'ACTIVE');
      INSERT INTO "MemberProfile" ("id", "memberId") VALUES
        ('source-profile', 'source-member'),
        ('canonical-profile', 'canonical-member'),
        ('wrong-source-profile', 'foreign-member');
      INSERT INTO "ProfileDraft" ("id", "memberId", "draftData", "revision", "state") VALUES
        ('source-draft', 'source-member', '{"source":true}', 3, 'EDITING'),
        ('canonical-draft', 'canonical-member', '{"canonical":true}', 2, 'EDITING');
      INSERT INTO "ProfileSnapshot" ("id", "chapterId", "memberId", "source", "snapshotJson", "triggeredAt") VALUES
        ('source-snapshot', 'source', 'source-member', 'preservation_v1:submission.pending', '{"retained":true}', '2026-10-02T00:00:00.000Z');
      INSERT INTO "ProfileConsolidationLink" (
        "id", "sourceChapterId", "canonicalChapterId", "sourceMemberId", "canonicalMemberId",
        "sourceProfileId", "canonicalProfileId", "evidenceManifestSha256", "identityMethod", "createdByUserId", "createdAt"
      ) VALUES (
        'link', 'source', 'canonical', 'source-member', 'canonical-member',
        'source-profile', 'canonical-profile', '${"a".repeat(64)}', 'EXACT_DUAL_UNIQUE', 'admin', '2026-10-03T00:00:00.000Z'
      );
    `);
  }, 30_000);

  afterAll(async () => {
    await client?.$disconnect();
    if (!enabled) return;
    try {
      const owner = docker(["inspect", "--format", '{{index .Config.Labels "bni.campaign.fixture"}}', containerName]);
      if (owner === fixtureOwner) docker(["rm", "-f", containerName]);
    } catch {
      // The disposable container may already be gone after a failed test.
    }
  });

  it("reads only an exact active source-to-canonical link and retains source history plus both drafts", async () => {
    const repository = createProfileConsolidationRepository(client!);
    const source = { sourceChapterId: "source", sourceMemberId: "source-member", sourceProfileId: "source-profile" };

    expect(await resolvePublicProfileConsolidation({ ...source, sourceProfileId: "foreign-profile" }, repository))
      .toEqual({ kind: "NO_ALIAS" });
    expect(await resolvePublicProfileConsolidation(source, repository)).toMatchObject({
      kind: "CANONICAL_PROFILE_ROUTE",
      canonical: { chapterId: "canonical", memberId: "canonical-member", profileId: "canonical-profile" },
      canonicalUrl: "/profile/canonical%20chapter/canonical-member",
    });

    await expect(readProfileConsolidationContext({
      ...source,
      access: { canonicalChapterId: "canonical", canonicalMemberId: "canonical-member", authorized: true },
    }, repository)).resolves.toMatchObject({
      kind: "CONSOLIDATION_CONTEXT",
      draftChoice: "BOTH_RETAINED",
      sourceHistory: [{ id: "source-snapshot", memberId: "source-member", snapshotJson: { retained: true } }],
      sourceDraft: { id: "source-draft", memberId: "source-member" },
      canonicalDraft: { id: "canonical-draft", memberId: "canonical-member" },
    });

    await expect(readCanonicalProfileConsolidationContext({
      canonicalChapterId: "canonical",
      canonicalMemberId: "canonical-member",
      canonicalProfileId: "canonical-profile",
      access: { canonicalChapterId: "canonical", canonicalMemberId: "canonical-member", authorized: true },
    }, repository)).resolves.toMatchObject({
      kind: "CONSOLIDATION_CONTEXT",
      sourceHistory: [{ id: "source-snapshot", memberId: "source-member" }],
    });

    sql("UPDATE \"Member\" SET \"status\" = 'INACTIVE' WHERE \"id\" = 'canonical-member';");
    expect(await resolvePublicProfileConsolidation(source, repository)).toEqual({ kind: "NO_ALIAS" });
  });

  it("keeps a wrong source profile out of the immutable link before the adapter can read it", () => {
    expect(() => sql(`
      INSERT INTO "ProfileConsolidationLink" (
        "id", "sourceChapterId", "canonicalChapterId", "sourceMemberId", "canonicalMemberId",
        "sourceProfileId", "canonicalProfileId", "evidenceManifestSha256", "identityMethod", "createdByUserId", "createdAt"
      ) VALUES (
        'wrong-source-link', 'source', 'canonical', 'source-member-2', 'canonical-member',
        'wrong-source-profile', 'canonical-profile', '${"b".repeat(64)}', 'EXACT_DUAL_UNIQUE', 'admin', '2026-10-03T00:00:00.000Z'
      );
    `)).toThrow(/Profile consolidation profile ownership must match both exact chapter\/member endpoints/);
  });
});
