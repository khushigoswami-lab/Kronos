import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_TIMESTAMP_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

export interface PptDeckNumberingUpdate {
  chapterId: string;
  jobId: string;
  slideKeys: Array<string | null>;
  slidesCount: number;
  generatedAt: string;
}

interface PersistedPptDeckNumbering {
  jobId?: string;
  slideKeys: Array<string | null>;
  slidesCount: number;
  generatedAt: string;
}

function validTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    ISO_TIMESTAMP_RE.test(value) &&
    Number.isFinite(Date.parse(value))
  );
}

function validSlideKeys(value: unknown): value is Array<string | null> {
  return (
    Array.isArray(value) &&
    value.every(
      (slideKey) =>
        slideKey === null ||
        (typeof slideKey === "string" && slideKey.length > 0),
    )
  );
}

function parsePersistedNumbering(
  value: unknown,
): PersistedPptDeckNumbering | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const hasJobId = Object.prototype.hasOwnProperty.call(record, "jobId");
  if (
    (hasJobId &&
      !UUID_RE.test(typeof record.jobId === "string" ? record.jobId : "")) ||
    !validSlideKeys(record.slideKeys) ||
    !Number.isSafeInteger(record.slidesCount) ||
    (record.slidesCount as number) < 0 ||
    record.slidesCount !== record.slideKeys.length ||
    !validTimestamp(record.generatedAt)
  ) {
    return null;
  }
  return {
    ...(hasJobId ? { jobId: record.jobId as string } : {}),
    slideKeys: [...record.slideKeys],
    slidesCount: record.slidesCount as number,
    generatedAt: record.generatedAt,
  };
}

function validateUpdate(
  update: PptDeckNumberingUpdate,
): PersistedPptDeckNumbering {
  if (typeof update.chapterId !== "string" || update.chapterId.length === 0) {
    throw new TypeError("PPT numbering chapterId must be a non-empty string");
  }
  if (!UUID_RE.test(update.jobId)) {
    throw new TypeError("PPT numbering jobId must be a canonical UUID");
  }
  if (!validSlideKeys(update.slideKeys)) {
    throw new TypeError("PPT numbering slideKeys are invalid");
  }
  if (
    !Number.isSafeInteger(update.slidesCount) ||
    update.slidesCount < 0 ||
    update.slidesCount !== update.slideKeys.length
  ) {
    throw new TypeError("PPT numbering slidesCount is invalid");
  }
  if (!validTimestamp(update.generatedAt)) {
    throw new TypeError("PPT numbering generatedAt must be an ISO timestamp");
  }
  return {
    jobId: update.jobId,
    slideKeys: [...update.slideKeys],
    slidesCount: update.slidesCount,
    generatedAt: update.generatedAt,
  };
}

export async function cacheDeckNumberingIfNewer(
  update: PptDeckNumberingUpdate,
): Promise<boolean> {
  const next = validateUpdate(update);

  return prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "Chapter"
      WHERE "id" = ${update.chapterId}
      FOR UPDATE
    `;
    if (lockedRows.length === 0) return false;

    const chapter = await tx.chapter.findUnique({
      where: { id: update.chapterId },
      select: { lastDeckNumbering: true },
    });
    if (!chapter) return false;

    const current = parsePersistedNumbering(chapter.lastDeckNumbering);
    if (
      current &&
      Date.parse(next.generatedAt) <= Date.parse(current.generatedAt)
    ) {
      return false;
    }

    await tx.chapter.update({
      where: { id: update.chapterId },
      data: {
        lastDeckNumbering: next as unknown as Prisma.InputJsonObject,
      },
    });
    return true;
  });
}
