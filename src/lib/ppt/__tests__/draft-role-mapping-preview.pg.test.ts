// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ChapterActionActor } from "../../authorization/chapter-action";
import { buildReviewedDraftRoleMappingSlides } from "../draft-role-mapping-preview";
import { operationsHash, signSlideLinkPreview } from "../role-slide-link-preview";
import type { MappingOperation } from "../role-slide-link-contract";

const databaseUrl = process.env.BNI_DRAFT_ROLE_PREVIEW_TEST_DATABASE_URL;
if (databaseUrl) {
  const parsed = new URL(databaseUrl);
  if (
    parsed.hostname !== "127.0.0.1" ||
    parsed.pathname !== "/bni_b15_draft_preview"
  ) {
    throw new Error("Only the explicit owned B15 PostgreSQL fixture may run these tests");
  }
  if (process.env.DATABASE_URL !== databaseUrl) {
    throw new Error("DATABASE_URL must exactly match the owned B15 fixture");
  }
}

const db = new PrismaClient({
  datasources: {
    db: {
      url: databaseUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused",
    },
  },
});
const now = Date.parse("2026-10-03T12:00:00Z");
const reviewSecret = "b15-draft-preview-fixture-secret";

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function fixture() {
  const chapter = await db.chapter.create({
    data: {
      name: "Owned B15 draft preview",
      slug: `b15-${randomUUID()}`,
      settings: { fixtureOwner: "security_boundary.b15" },
    },
  });
  const user = await db.user.create({
    data: {
      email: `b15-${randomUUID()}@fixture.invalid`,
      passwordHash: "fixture-login-blocked",
      firstName: "Owned",
      lastName: "B15",
      role: "CHAPTER_ADMIN",
      chapterId: chapter.id,
    },
  });
  const role = await db.roleDefinition.create({
    data: {
      chapterId: chapter.id,
      name: "President",
      slug: `president-${randomUUID()}`,
      displayMode: "COMPANY_INFO",
      maxPerSlide: 2,
    },
  });
  const slide = await db.slideDefinition.create({
    data: {
      chapterId: chapter.id,
      slideKey: `b15_designation_${randomUUID().replaceAll("-", "")}`,
      label: "Owned B15 designation",
      section: "FIXTURE",
      slideType: "DESIGNATION",
      templateKey: "sponsor_card",
      isCustom: true,
      config: {},
    },
  });
  const member = await db.member.create({
    data: {
      chapterId: chapter.id,
      firstName: "Ada",
      lastName: "Lovelace",
      email: `ada-${randomUUID()}@fixture.invalid`,
      company: "Analytical Engines",
      category: "Technology",
      joinDate: new Date("2020-01-01T00:00:00.000Z"),
    },
  });
  await db.chapterDesignation.create({
    data: {
      chapterId: chapter.id,
      roleDefinitionId: role.id,
      memberId: member.id,
    },
  });
  const actor: ChapterActionActor = {
    userId: user.id,
    role: "CHAPTER_ADMIN",
    chapterId: chapter.id,
    memberId: null,
    capabilities: ["ppt.edit", "roles.manage"],
    permissionRevision: "fixture-live-revision",
  };
  const operation: MappingOperation = {
    roleId: role.id,
    expectedMappingRevision: role.mappingRevision,
    mode: "add-if-unmapped",
    mappings: [
      {
        slideId: slide.slideKey,
        templateKey: "sponsor_card",
        displayOrder: 0,
        displayMode: "COMPANY_INFO",
      },
    ],
  };
  const previewToken = signSlideLinkPreview(
    {
      actorUserId: actor.userId,
      chapterId: chapter.id,
      permissionRevision: actor.permissionRevision,
      consumedVersionId: null,
      activeFallbackVersionId: null,
      roles: [
        {
          roleId: role.id,
          mappingRevision: role.mappingRevision,
          updatedAt: role.updatedAt.toISOString(),
        },
      ],
      operationHash: operationsHash([operation], []),
      expiresAt: now + 30 * 60_000,
    },
    reviewSecret,
  );
  return { chapter, user, role, slide, member, actor, operation, previewToken };
}

function request(f: Fixture) {
  return {
    chapterId: f.chapter.id,
    actor: f.actor,
    routeSlide: {
      slideKey: f.slide.slideKey,
      slideType: f.slide.slideType,
      isArchived: f.slide.isArchived,
      config: f.slide.config,
    },
    proposedRoleMapping: {
      previewToken: f.previewToken,
      operations: [f.operation],
      confirmedRoleIds: [],
      roleId: f.role.id,
      slideKey: f.slide.slideKey,
      templateKey: "sponsor_card",
    },
  };
}

async function readState(chapterId: string) {
  return {
    mappings: await db.roleSlideMapping.findMany({
      where: { chapterId },
      orderBy: { id: "asc" },
    }),
    roles: await db.roleDefinition.findMany({
      where: { chapterId },
      orderBy: { id: "asc" },
    }),
    receipts: await db.roleSlideLinkBatch.findMany({
      where: { chapterId },
      orderBy: { id: "asc" },
    }),
    jobs: await db.pptGenerationLog.findMany({
      where: { chapterId },
      orderBy: { id: "asc" },
    }),
  };
}

describe.skipIf(!databaseUrl).sequential(
  "B15 reviewed draft mapping preview against owned PostgreSQL15",
  () => {
    beforeAll(() => {
      process.env.AUTH_SECRET = reviewSecret;
    });

    afterAll(async () => {
      await db.$disconnect();
    });

    it("uses current chapter data without creating mappings, receipts, or jobs", async () => {
      const f = await fixture();
      const before = await readState(f.chapter.id);

      await expect(
        buildReviewedDraftRoleMappingSlides(request(f), db, now),
      ).resolves.toMatchObject({
        [f.slide.slideKey]: {
          name: "Ada Lovelace",
          _template_key: "sponsor_card",
        },
      });

      expect(await readState(f.chapter.id)).toEqual(before);
    });

    it("rejects a foreign historical designation member with zero local mutation", async () => {
      const f = await fixture();
      const foreign = await db.chapter.create({
        data: {
          name: "B15 foreign",
          slug: `b15-foreign-${randomUUID()}`,
          settings: { fixtureOwner: "security_boundary.b15" },
        },
      });
      const foreignMember = await db.member.create({
        data: {
          chapterId: foreign.id,
          firstName: "Foreign",
          lastName: "Member",
          email: `foreign-${randomUUID()}@fixture.invalid`,
          company: "Foreign Co",
          category: "Foreign",
          joinDate: new Date("2020-01-01T00:00:00.000Z"),
        },
      });
      await db.chapterDesignation.create({
        data: {
          chapterId: f.chapter.id,
          roleDefinitionId: f.role.id,
          memberId: foreignMember.id,
        },
      });
      const before = await readState(f.chapter.id);

      await expect(
        buildReviewedDraftRoleMappingSlides(request(f), db, now),
      ).rejects.toMatchObject({ status: 503 });
      expect(await readState(f.chapter.id)).toEqual(before);
    });
  },
);
