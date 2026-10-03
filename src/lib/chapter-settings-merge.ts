import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type SettingsRecord = Record<string, unknown>;

type SettingsTx = {
  chapter: {
    findUnique(args: any): Promise<{ settings: unknown } | null>;
    update(args: any): Promise<{ settings: unknown }>;
  };
};

function asSettings(value: unknown): SettingsRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as SettingsRecord
    : {};
}

/** Keep independent settings-tab choices from replacing each other wholesale. */
export function mergeChapterSettings(currentValue: unknown, patch: SettingsRecord): SettingsRecord {
  const current = asSettings(currentValue);
  const merged: SettingsRecord = { ...current, ...patch };
  if (patch.settingsTabVisibility !== undefined) {
    merged.settingsTabVisibility = {
      ...asSettings(current.settingsTabVisibility),
      ...asSettings(patch.settingsTabVisibility),
    };
  }
  return merged;
}

export async function mergeChapterSettingsInTransaction(
  tx: SettingsTx,
  chapterId: string,
  patch: SettingsRecord,
): Promise<SettingsRecord | null> {
  const existing = await tx.chapter.findUnique({
    where: { id: chapterId },
    select: { settings: true },
  });
  if (!existing) return null;
  const settings = mergeChapterSettings(existing.settings, patch);
  const updated = await tx.chapter.update({
    where: { id: chapterId },
    data: { settings: settings as Prisma.InputJsonValue },
    select: { settings: true },
  });
  return asSettings(updated.settings);
}

function serializableConflict(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
}

/**
 * A whole JSON column needs transaction-level serialization. Retry the one
 * expected PostgreSQL serialization conflict instead of letting parallel PPT,
 * traffic, and OTP PATCHes silently lose a key.
 */
export async function mergeChapterSettingsWithRetry(
  chapterId: string,
  patch: SettingsRecord,
  maxAttempts = 3,
): Promise<SettingsRecord | null> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await prisma.$transaction(
        (tx) => mergeChapterSettingsInTransaction(tx, chapterId, patch),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (!serializableConflict(error) || attempt === maxAttempts - 1) throw error;
    }
  }
  return null;
}
