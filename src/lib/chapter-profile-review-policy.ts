import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveProfileReviewApprovalRoles, type ProfileReviewApprovalRole } from "@/lib/authorization/profile-review-policy";

type SettingsRecord = Record<string, unknown>;

export const PROFILE_REVIEW_PERMISSION_KEY = "profile.review.approve";

function asSettings(value: unknown): SettingsRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as SettingsRecord
    : {};
}

function normalizeRoles(
  profileReviewApprovalRoles: readonly (ProfileReviewApprovalRole | "vice-president")[],
): ProfileReviewApprovalRole[] {
  return [...resolveProfileReviewApprovalRoles({ profileReviewApprovalRoles })];
}

function serializableConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  // Prisma exposes a SERIALIZABLE failure from $queryRaw as P2010 with the
  // PostgreSQL SQLSTATE nested in meta, rather than its transaction P2034.
  return error.code === "P2034" || (error.code === "P2010" && error.meta?.code === "40001");
}

/**
 * Changes only the canonical review-policy key. The row lock and audit write
 * share one serializable transaction, so no concurrent settings patch can
 * discard unrelated JSON or leave an unaudited authority change behind.
 */
export async function updateProfileReviewApprovalPolicy(input: {
  chapterId: string;
  actorUserId: string;
  profileReviewApprovalRoles: readonly (ProfileReviewApprovalRole | "vice-president")[];
  maxAttempts?: number;
}): Promise<SettingsRecord | null> {
  const nextRoles = normalizeRoles(input.profileReviewApprovalRoles);
  const maxAttempts = input.maxAttempts ?? 3;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ settings: unknown }>>(
          Prisma.sql`SELECT "settings" FROM "Chapter" WHERE "id" = ${input.chapterId} FOR UPDATE`,
        );
        const existing = locked[0];
        if (!existing) return null;

        const currentSettings = asSettings(existing.settings);
        const beforeJson = {
          profileReviewApprovalRoles: [...resolveProfileReviewApprovalRoles(currentSettings)],
        };
        const afterJson = { profileReviewApprovalRoles: nextRoles };
        const settings: SettingsRecord = {
          ...currentSettings,
          profileReviewApprovalRoles: nextRoles,
        };

        const updated = await tx.chapter.update({
          where: { id: input.chapterId },
          data: { settings: settings as Prisma.InputJsonValue },
          select: { settings: true },
        });
        await tx.chapterPermissionAudit.create({
          data: {
            chapterId: input.chapterId,
            actorUserId: input.actorUserId,
            permissionKey: PROFILE_REVIEW_PERMISSION_KEY,
            beforeJson: beforeJson as Prisma.InputJsonValue,
            afterJson: afterJson as Prisma.InputJsonValue,
          },
        });
        return asSettings(updated.settings);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (!serializableConflict(error) || attempt === maxAttempts - 1) throw error;
    }
  }

  return null;
}
