import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDraftRoleMappingSlides,
  buildReviewedDraftRoleMappingSlides,
} from "../draft-role-mapping-preview";
import {
  operationsHash,
  signSlideLinkPreview,
} from "../role-slide-link-preview";
import type { ChapterActionActor } from "@/lib/authorization/chapter-action";

const member = {
  id: "member-a",
  firstName: "Ada",
  lastName: "Lovelace",
  company: "Analytical Engines",
  category: "Technology",
  profile: {
    memberPhotoUrl: "/uploads/ada.png",
    photoCropX: null,
    photoCropY: null,
    photoCropZoom: null,
    companyLogoUrl: null,
    companyName: "Analytical Engines",
    presentingCategory: "Technology",
    bniCategory: null,
    productServiceVideo: null,
    productPhotos: null,
    displayFirstName: null,
    displayLastName: null,
  },
  subRoleTitle: null,
};

const role = {
  id: "role-a",
  name: "President",
  displayMode: "ROLE_TITLE" as const,
  maxPerSlide: 2,
  maxSlidePages: null,
};

describe("buildDraftRoleMappingSlides", () => {
  it("uses the final designation core with an unpersisted reviewed mapping", () => {
    const slides = buildDraftRoleMappingSlides({
      role,
      members: [member],
      mapping: {
        slideId: "slide_04_president_announcement_1",
        templateKey: "sponsor_card",
        displayOrder: 1,
        displayMode: "COMPANY_INFO",
      },
      slideConfig: {},
    });

    expect(slides).toMatchObject({
      slide_04_president_announcement_1: {
        name: "Ada Lovelace",
        subtitle: "President",
        _template_key: "sponsor_card",
      },
    });
  });

  it("uses the final sponsor-video sequence and its saved per-member override", () => {
    const slides = buildDraftRoleMappingSlides({
      role,
      members: [{
        ...member,
        profile: { ...member.profile, productServiceVideo: "/uploads/profile-video.mp4" },
      }],
      mapping: {
        slideId: "slide_49_silver_sponsor_announce",
        templateKey: "sponsor_video_sequence",
        displayOrder: 1,
        displayMode: "COMPANY_INFO",
      },
      slideConfig: { sponsor_videos: { "member-a": "/uploads/slot-video.mp4" } },
    });

    expect(slides.slide_49_silver_sponsor_announce).toMatchObject({
      __unit: "name",
      name: "Ada Lovelace",
      _template_key: "sponsor_video_sequence",
    });
    expect(slides.slide_49_silver_sponsor_announce__2).toMatchObject({
      __unit: "video",
      _template_key: "sponsor_video_sequence",
    });
  });

  it("preserves the final generator's overflow-page keys for a proposed multi-person mapping", () => {
    const slides = buildDraftRoleMappingSlides({
      role,
      members: [member, { ...member, id: "member-b", firstName: "Grace", lastName: "Hopper" }, { ...member, id: "member-c", firstName: "Katherine", lastName: "Johnson" }],
      mapping: {
        slideId: "slide_11_leadership_team",
        templateKey: "multi_person",
        displayOrder: 1,
        displayMode: "COMPANY_INFO",
      },
      slideConfig: {},
    });

    expect(slides.slide_11_leadership_team).toMatchObject({
      _template_key: "multi_person",
      people: [{ name: "Ada Lovelace" }, { name: "Grace Hopper" }],
    });
    expect(slides.slide_11_leadership_team__2).toMatchObject({
      _template_key: "multi_person",
      people: [{ name: "Katherine Johnson" }],
    });
  });
});

const reviewSecret = "draft-role-preview-test-secret";
const originalAuthSecret = process.env.AUTH_SECRET;
const roleId = "11111111-1111-4111-8111-111111111111";
const updatedAt = new Date("2026-10-03T00:00:00.000Z");
const actor: ChapterActionActor = {
  userId: "user-a",
  role: "CHAPTER_ADMIN",
  chapterId: "chapter-a",
  memberId: null,
  capabilities: ["ppt.edit", "roles.manage"],
  permissionRevision: "live-revision",
};
const operation = {
  roleId,
  expectedMappingRevision: 2,
  mode: "add-if-unmapped" as const,
  mappings: [{
    slideId: "slide_04_president_announcement_1",
    templateKey: "sponsor_card",
    displayOrder: 0,
    displayMode: "COMPANY_INFO" as const,
  }],
};

function reviewedProposal(overrides: Record<string, unknown> = {}) {
  const operations = [operation];
  return {
    previewToken: signSlideLinkPreview({
      actorUserId: actor.userId,
      chapterId: "chapter-a",
      permissionRevision: actor.permissionRevision,
      consumedVersionId: "defaults-a",
      activeFallbackVersionId: "defaults-active",
      roles: [{
        roleId,
        mappingRevision: operation.expectedMappingRevision,
        updatedAt: updatedAt.toISOString(),
      }],
      operationHash: operationsHash(operations, []),
      expiresAt: 2_000,
    }, reviewSecret),
    operations,
    confirmedRoleIds: [],
    roleId,
    slideKey: operation.mappings[0].slideId,
    templateKey: operation.mappings[0].templateKey,
    ...overrides,
  };
}

function currentRole(overrides: Record<string, unknown> = {}) {
  return {
    id: roleId,
    chapterId: "chapter-a",
    name: "President",
    slug: "president",
    isActive: true,
    mappingRevision: 2,
    updatedAt,
    displayMode: "COMPANY_INFO",
    maxPerSlide: 2,
    maxSlidePages: null,
    slideMappings: [],
    ...overrides,
  };
}

function database(overrides: Record<string, unknown> = {}) {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    roleDefinition: { findMany: vi.fn().mockResolvedValue([currentRole()]) },
    chapter: {
      findUnique: vi.fn().mockResolvedValue({
        roleDefaultVersionId: "defaults-a",
        settings: {},
      }),
    },
    platformSettings: {
      findUnique: vi.fn().mockResolvedValue({
        activeRoleDefaultVersionId: "defaults-active",
      }),
    },
    slideDefinition: {
      findMany: vi.fn().mockResolvedValue([
        {
          slideKey: operation.mappings[0].slideId,
          slideType: "DESIGNATION",
          isArchived: false,
        },
      ]),
    },
    roleSlideMapping: { findMany: vi.fn().mockResolvedValue([]) },
    chapterDesignation: {
      findMany: vi.fn().mockResolvedValue([
        {
          title: null,
          member: { ...member, chapterId: "chapter-a" },
        },
      ]),
    },
  };
  Object.assign(tx, overrides);
  const db = {
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  return { db, tx };
}

describe("buildReviewedDraftRoleMappingSlides", () => {
  it("loads status so a departed reviewed holder cannot reappear in the draft", async () => {
    const { db, tx } = database();
    tx.chapterDesignation.findMany.mockImplementation(async (...args: unknown[]) => {
      const query = args[0] as { include: { member: { select: { status?: boolean } } } };
      return [{ title: null, member: { ...member, chapterId: "chapter-a",
        ...(query.include.member.select.status ? { status: "INACTIVE" } : {}) } }];
    });
    const slides = await buildReviewedDraftRoleMappingSlides({ chapterId: "chapter-a", actor,
      routeSlide: { slideKey: operation.mappings[0].slideId, slideType: "DESIGNATION", isArchived: false, config: {} },
      proposedRoleMapping: reviewedProposal(),
    }, db as never, 1_000);
    expect(Object.keys(slides)).toEqual([]);
  });

  beforeEach(() => {
    process.env.AUTH_SECRET = reviewSecret;
  });

  afterEach(() => {
    if (originalAuthSecret === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = originalAuthSecret;
  });

  it("rejects a raw role/template selector before a transaction or designation read", async () => {
    const { db, tx } = database();

    await expect(
      buildReviewedDraftRoleMappingSlides({
        chapterId: "chapter-a",
        actor,
        routeSlide: {
          slideKey: operation.mappings[0].slideId,
          slideType: "DESIGNATION",
          isArchived: false,
          config: {},
        },
        proposedRoleMapping: {
          roleId,
          slideKey: operation.mappings[0].slideId,
          templateKey: operation.mappings[0].templateKey,
        },
      }, db as never, 1_000),
    ).rejects.toMatchObject({ status: 400 });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.chapterDesignation.findMany).not.toHaveBeenCalled();
  });

  it("uses only the complete signed reviewed operation in a repeatable read", async () => {
    const { db, tx } = database();

    await expect(
      buildReviewedDraftRoleMappingSlides({
        chapterId: "chapter-a",
        actor,
        routeSlide: {
          slideKey: operation.mappings[0].slideId,
          slideType: "DESIGNATION",
          isArchived: false,
          config: {},
        },
        proposedRoleMapping: reviewedProposal(),
      }, db as never, 1_000),
    ).resolves.toMatchObject({
      slide_04_president_announcement_1: {
        name: "Ada Lovelace",
        _template_key: "sponsor_card",
      },
    });

    expect(db.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ isolationLevel: "RepeatableRead" }),
    );
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.chapterDesignation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chapterId: "chapter-a", roleDefinitionId: roleId },
      }),
    );
    expect(tx).not.toHaveProperty("roleSlideMapping.create");
    expect(tx).not.toHaveProperty("roleSlideMapping.update");
    expect(tx).not.toHaveProperty("roleSlideMapping.delete");
  });

  it("rejects a token whose full signed operation was changed", async () => {
    const { db, tx } = database();
    const proposal = reviewedProposal({
      operations: [
        operation,
        {
          roleId: "22222222-2222-4222-8222-222222222222",
          expectedMappingRevision: 0,
          mode: "add-if-unmapped",
          mappings: [{
            slideId: "slide_11_leadership_team",
            templateKey: "multi_person",
            displayOrder: 0,
            displayMode: "COMPANY_INFO",
          }],
        },
      ],
    });

    await expect(
      buildReviewedDraftRoleMappingSlides({
        chapterId: "chapter-a",
        actor,
        routeSlide: {
          slideKey: operation.mappings[0].slideId,
          slideType: "DESIGNATION",
          isArchived: false,
          config: {},
        },
        proposedRoleMapping: proposal,
      }, db as never, 1_000),
    ).rejects.toMatchObject({ status: 409 });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(tx.chapterDesignation.findMany).not.toHaveBeenCalled();
  });

  it("rejects stale signed role metadata before assembling designation data", async () => {
    const { db, tx } = database({
      roleDefinition: {
        findMany: vi.fn().mockResolvedValue([
          currentRole({ updatedAt: new Date("2026-10-03T00:00:01.000Z") }),
        ]),
      },
    });

    await expect(
      buildReviewedDraftRoleMappingSlides({
        chapterId: "chapter-a",
        actor,
        routeSlide: {
          slideKey: operation.mappings[0].slideId,
          slideType: "DESIGNATION",
          isArchived: false,
          config: {},
        },
        proposedRoleMapping: reviewedProposal(),
      }, db as never, 1_000),
    ).rejects.toMatchObject({ status: 409 });
    expect(tx.chapterDesignation.findMany).not.toHaveBeenCalled();
  });

  it("rejects a changed consumed default source before designation data", async () => {
    const { db, tx } = database({
      chapter: {
        findUnique: vi.fn().mockResolvedValue({
          roleDefaultVersionId: "defaults-b",
          settings: {},
        }),
      },
    });

    await expect(
      buildReviewedDraftRoleMappingSlides({
        chapterId: "chapter-a",
        actor,
        routeSlide: {
          slideKey: operation.mappings[0].slideId,
          slideType: "DESIGNATION",
          isArchived: false,
          config: {},
        },
        proposedRoleMapping: reviewedProposal(),
      }, db as never, 1_000),
    ).rejects.toMatchObject({ status: 409 });
    expect(tx.chapterDesignation.findMany).not.toHaveBeenCalled();
  });

  it("rejects a changed active default fallback before designation data", async () => {
    const { db, tx } = database({
      platformSettings: {
        findUnique: vi.fn().mockResolvedValue({
          activeRoleDefaultVersionId: "defaults-other",
        }),
      },
    });

    await expect(
      buildReviewedDraftRoleMappingSlides({
        chapterId: "chapter-a",
        actor,
        routeSlide: {
          slideKey: operation.mappings[0].slideId,
          slideType: "DESIGNATION",
          isArchived: false,
          config: {},
        },
        proposedRoleMapping: reviewedProposal(),
      }, db as never, 1_000),
    ).rejects.toMatchObject({ status: 409 });
    expect(tx.chapterDesignation.findMany).not.toHaveBeenCalled();
  });

  it("fails closed on a historical foreign mapping child before designation data", async () => {
    const { db, tx } = database({
      roleDefinition: {
        findMany: vi.fn().mockResolvedValue([
          currentRole({
            slideMappings: [{
              chapterId: "chapter-b",
              roleDefinitionId: roleId,
            }],
          }),
        ]),
      },
    });

    await expect(
      buildReviewedDraftRoleMappingSlides({
        chapterId: "chapter-a",
        actor,
        routeSlide: {
          slideKey: operation.mappings[0].slideId,
          slideType: "DESIGNATION",
          isArchived: false,
          config: {},
        },
        proposedRoleMapping: reviewedProposal(),
      }, db as never, 1_000),
    ).rejects.toMatchObject({ status: 503 });
    expect(tx.chapterDesignation.findMany).not.toHaveBeenCalled();
  });
});
