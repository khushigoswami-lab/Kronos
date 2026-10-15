import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { ChapterActionActor } from "@/lib/authorization/chapter-action";
import {
  slideLinkPreviewRequestSchema,
  type MappingOperation,
} from "./role-slide-link-contract";
import {
  RoleSlideLinkError,
  operationsHash,
  verifySlideLinkPreview,
} from "./role-slide-link-preview";
import {
  lockOwnedRoles,
  validateOperations,
} from "./role-slide-mapping-service";
import { isCompatibleDesignationTemplate } from "./designation-template-registry";
import { resolveMaxSlidePages } from "./resolve-max-slide-pages.mjs";
import { SLIDE_SPEC_MAP } from "@/lib/ppt-slides";
import {
  buildSlideData,
  resolveUploadPath,
  type DisplayMode,
  type MemberForSlide,
  type SlideData,
} from "./types";
import { buildDesignationSlidesCore } from "./generators/designation-core.mjs";

/**
 * Builds draft data for one reviewed designation mapping without persisting it.
 * Its only rendering path is the same pure core used by final generation.
 */
export type DraftRoleMappingInput = {
  role: {
    id: string;
    name: string;
    displayMode: DisplayMode;
    maxPerSlide: number;
    maxSlidePages: number | null;
  };
  members: MemberForSlide[];
  mapping: {
    slideId: string;
    templateKey: string;
    displayOrder: number;
    displayMode: DisplayMode;
  };
  slideConfig: unknown;
  chapterChampionsMaxSlidePages?: number;
};

export function buildDraftRoleMappingSlides(
  input: DraftRoleMappingInput,
): Record<string, SlideData> {
  const slides: Record<string, SlideData> = {};
  const role =
    input.mapping.templateKey === "champions_auto"
      ? {
          ...input.role,
          maxSlidePages: resolveMaxSlidePages({
            templateKey: "champions_auto",
            roleMaxSlidePages: input.role.maxSlidePages,
            chapterChampionsMaxSlidePages: input.chapterChampionsMaxSlidePages,
          }),
        }
      : input.role;
  buildDesignationSlidesCore(
    slides as Record<string, unknown>,
    [
      {
        role: {
          ...role,
          slideMappings: [input.mapping],
        },
        members: input.members,
      },
    ],
    {
      buildSlideData: (
        templateKey: string,
        members: unknown[],
        roleName: string,
        displayMode: string,
      ) =>
        buildSlideData(
          templateKey,
          members as MemberForSlide[],
          roleName,
          displayMode as DisplayMode,
        ),
      resolveUploadPath,
      lookupCatalogTemplateKey: (slideId: string) =>
        SLIDE_SPEC_MAP.get(slideId)?.templateKey,
      getSlideConfig: (slideId: string) =>
        slideId === input.mapping.slideId ? input.slideConfig : undefined,
    },
  );
  return slides;
}

const proposalSchema = z
  .object({
    previewToken: z.string().min(1).max(32_768),
    operations: z.unknown(),
    confirmedRoleIds: z.unknown(),
    roleId: z.string().uuid(),
    slideKey: z
      .string()
      .min(1)
      .max(160)
      .regex(/^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/),
    templateKey: z.string().min(1).max(64),
  })
  .strict();

type DraftRoleMappingProposal = z.infer<typeof proposalSchema>;

type TargetSlide = {
  slideKey: string;
  slideType: string;
  isArchived: boolean;
  config: unknown;
};

type TransactionClient = Prisma.TransactionClient;
type DraftPreviewDatabase = Pick<PrismaClient, "$transaction">;

const requestError = (message: string, status = 400) =>
  new RoleSlideLinkError(message, status);

function parseProposal(value: unknown): {
  proposal: DraftRoleMappingProposal;
  operations: MappingOperation[];
  confirmedRoleIds: string[];
} {
  const proposal = proposalSchema.safeParse(value);
  if (!proposal.success) {
    throw requestError("Invalid reviewed role mapping preview", 400);
  }

  const reviewed = slideLinkPreviewRequestSchema.safeParse({
    intent: "manual",
    draftOperations: proposal.data.operations,
    confirmedRoleIds: proposal.data.confirmedRoleIds,
  });
  if (!reviewed.success || !reviewed.data.draftOperations) {
    throw requestError("Invalid reviewed role mapping preview", 400);
  }

  return {
    proposal: proposal.data,
    operations: reviewed.data.draftOperations,
    confirmedRoleIds: reviewed.data.confirmedRoleIds ?? [],
  };
}

function selectProposedMapping(
  routeSlideKey: string,
  proposal: DraftRoleMappingProposal,
  operations: MappingOperation[],
) {
  if (proposal.slideKey !== routeSlideKey) {
    throw requestError("Reviewed role mapping does not match this slide", 400);
  }
  const operation = operations.find((entry) => entry.roleId === proposal.roleId);
  const mapping = operation?.mappings.find(
    (entry) =>
      entry.slideId === routeSlideKey &&
      entry.templateKey === proposal.templateKey,
  );
  if (!operation || !mapping) {
    throw requestError("Reviewed role mapping does not match this slide", 400);
  }
  return { operation, mapping };
}

const memberSelect = {
  id: true,
  status: true,
  chapterId: true,
  firstName: true,
  lastName: true,
  company: true,
  category: true,
  profile: {
    select: {
      memberPhotoUrl: true,
      photoCropX: true,
      photoCropY: true,
      photoCropZoom: true,
      companyLogoUrl: true,
      companyName: true,
      presentingCategory: true,
      bniCategory: true,
      productServiceVideo: true,
      productPhotos: true,
      displayFirstName: true,
      displayLastName: true,
    },
  },
} as const;

/**
 * Rebuild one signed, reviewed designation mapping in memory. The P review
 * token proves the complete operation; this consumer never accepts a raw
 * role/template selector and does not mutate mappings, jobs, or receipts.
 */
export async function buildReviewedDraftRoleMappingSlides(
  input: {
    chapterId: string;
    actor: ChapterActionActor;
    routeSlide: TargetSlide;
    proposedRoleMapping: unknown;
  },
  database: DraftPreviewDatabase = prisma,
  now = Date.now(),
): Promise<Record<string, SlideData>> {
  const { proposal, operations, confirmedRoleIds } = parseProposal(
    input.proposedRoleMapping,
  );
  const { operation, mapping } = selectProposedMapping(
    input.routeSlide.slideKey,
    proposal,
    operations,
  );

  const claims = verifySlideLinkPreview(
    proposal.previewToken,
    {
      actorUserId: input.actor.userId,
      chapterId: input.chapterId,
      permissionRevision: input.actor.permissionRevision,
    },
    undefined,
    now,
  );
  if (claims.operationHash !== operationsHash(operations, confirmedRoleIds)) {
    throw requestError("Reviewed mappings changed. Refresh the review.", 409);
  }

  return database.$transaction(
    async (tx: TransactionClient) => {
      const roles = await lockOwnedRoles(
        tx,
        input.chapterId,
        claims.roles.map((role) => role.roleId),
      );
      for (const role of roles) {
        const bound = claims.roles.find((entry) => entry.roleId === role.id);
        if (
          !bound ||
          !role.isActive ||
          role.mappingRevision !== bound.mappingRevision ||
          role.updatedAt.toISOString() !== bound.updatedAt
        ) {
          throw requestError("Role changed since review. Refresh and retry.", 409);
        }
      }

      const [chapter, settings] = await Promise.all([
        tx.chapter.findUnique({
          where: { id: input.chapterId },
          select: { roleDefaultVersionId: true, settings: true },
        }),
        claims.activeFallbackVersionId
          ? tx.platformSettings.findUnique({
              where: { id: "singleton" },
              select: { activeRoleDefaultVersionId: true },
            })
          : Promise.resolve(null),
      ]);
      if (!chapter || chapter.roleDefaultVersionId !== claims.consumedVersionId) {
        throw requestError(
          "Chapter default provenance changed. Refresh the review.",
          409,
        );
      }
      if (
        claims.activeFallbackVersionId &&
        settings?.activeRoleDefaultVersionId !== claims.activeFallbackVersionId
      ) {
        throw requestError("Default suggestions changed. Refresh the review.", 409);
      }

      await validateOperations(tx, input.chapterId, roles, operations);

      const role = roles.find((entry) => entry.id === operation.roleId);
      if (
        !role ||
        input.routeSlide.isArchived ||
        !isCompatibleDesignationTemplate(
          mapping.templateKey,
          input.routeSlide.slideType,
          mapping.displayMode,
          input.routeSlide.slideKey,
        )
      ) {
        throw requestError(
          "Choose a supported template for an active designation slide.",
          400,
        );
      }

      const designations = await tx.chapterDesignation.findMany({
        where: {
          chapterId: input.chapterId,
          roleDefinitionId: role.id,
        },
        include: { member: { select: memberSelect } },
        orderBy: { order: "asc" },
      });
      if (
        designations.some(
          (designation) => designation.member.chapterId !== input.chapterId,
        )
      ) {
        throw requestError(
          "Role assignments require an ownership integrity review.",
          503,
        );
      }

      const chapterSettings =
        chapter.settings &&
        typeof chapter.settings === "object" &&
        !Array.isArray(chapter.settings)
          ? (chapter.settings as { championsMaxSlidePages?: unknown })
          : {};
      const chapterChampionsMaxSlidePages =
        typeof chapterSettings.championsMaxSlidePages === "number"
          ? chapterSettings.championsMaxSlidePages
          : undefined;
      const members = designations.map((designation) => {
        const { chapterId: memberChapterId, ...member } = designation.member;
        void memberChapterId;
        return { ...member, subRoleTitle: designation.title };
      });
      return buildDraftRoleMappingSlides({
        role: {
          id: role.id,
          name: role.name,
          displayMode: role.displayMode as DisplayMode,
          maxPerSlide: role.maxPerSlide,
          maxSlidePages: role.maxSlidePages,
        },
        // Preserve the same Prisma-to-generator cast used by the final
        // chapter generator; JSON productPhotos stays untouched.
        members: members as unknown as MemberForSlide[],
        mapping,
        slideConfig: input.routeSlide.config,
        chapterChampionsMaxSlidePages,
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      timeout: 20_000,
    },
  );
}
