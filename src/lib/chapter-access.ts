import { prisma } from "@/lib/prisma";
import { seedDefaultRoles, seedDefaultSlides } from "@/lib/seedRoleDefaults";
import { slugify } from "@/lib/utils";
import type { Prisma, PrismaClient } from "@prisma/client";

type ChapterSlugClient = Prisma.TransactionClient | PrismaClient;

export type ChapterAccessKind = "PRIMARY" | "SUPPORTING";

export type AccessibleChapter = {
  id: string;
  name: string;
  slug: string;
  status: string;
  kind: ChapterAccessKind;
  isActive: boolean;
};

/**
 * True if the user may operate the given chapter.
 * SUPER_ADMIN: always. Others: primary User.chapterId or a UserChapterAccess row.
 */
export async function userCanAccessChapter(
  userId: string,
  role: string | null | undefined,
  chapterId: string,
  homeChapterId?: string | null,
): Promise<boolean> {
  if (role === "SUPER_ADMIN") return true;

  if (homeChapterId && homeChapterId === chapterId) return true;

  const [user, access] = await Promise.all([
    homeChapterId === undefined
      ? prisma.user.findUnique({
          where: { id: userId },
          select: { chapterId: true },
        })
      : Promise.resolve(null),
    prisma.userChapterAccess.findUnique({
      where: { userId_chapterId: { userId, chapterId } },
      select: { id: true },
    }),
  ]);

  if (access) return true;
  if (user?.chapterId === chapterId) return true;
  return false;
}

/** Ensure a PRIMARY access row exists for the user's home chapter. */
export async function ensurePrimaryChapterAccess(
  userId: string,
  chapterId: string,
): Promise<void> {
  await prisma.userChapterAccess.upsert({
    where: { userId_chapterId: { userId, chapterId } },
    create: { userId, chapterId, kind: "PRIMARY" },
    update: { kind: "PRIMARY" },
  });
}

/**
 * Copy BNI Connect credentials from primary → supporting chapter when the
 * supporting chapter has none. Same encrypted blob (shared key); no re-entry.
 */
export async function copyBniCredentialsIfMissing(
  fromChapterId: string,
  toChapterId: string,
  createdByUserId: string,
): Promise<boolean> {
  if (fromChapterId === toChapterId) return false;

  const existing = await prisma.bniCredential.findUnique({
    where: { chapterId: toChapterId },
    select: { id: true },
  });
  if (existing) return false;

  const source = await prisma.bniCredential.findUnique({
    where: { chapterId: fromChapterId },
  });
  if (!source) return false;

  await prisma.bniCredential.create({
    data: {
      chapterId: toChapterId,
      encryptedUsername: source.encryptedUsername,
      encryptedPassword: source.encryptedPassword,
      iv: source.iv,
      bniConnectChapterName: source.bniConnectChapterName,
      isValidated: source.isValidated,
      lastValidatedAt: source.lastValidatedAt,
      validationError: source.validationError,
      validationStatus: source.validationStatus ?? (source.isValidated ? "VALID" : null),
      createdBy: createdByUserId,
    },
  });

  await prisma.bniFetchSchedule.upsert({
    where: { chapterId: toChapterId },
    create: { chapterId: toChapterId, isEnabled: true },
    update: { isEnabled: true },
  });

  // Supporting chapters inherit setup-complete from primary so the onboarding
  // wizard does not ask for the same BNI credentials again.
  const primary = await prisma.chapter.findUnique({
    where: { id: fromChapterId },
    select: { pptSetupCompletedAt: true, preferredDeckType: true, pptLayoutOption: true },
  });
  if (primary?.pptSetupCompletedAt) {
    await prisma.chapter.update({
      where: { id: toChapterId },
      data: {
        pptSetupCompletedAt: primary.pptSetupCompletedAt,
        preferredDeckType: primary.preferredDeckType,
        pptLayoutOption: primary.pptLayoutOption,
      },
    });
  }

  await copyModuleSubscriptionsIfMissing(fromChapterId, toChapterId);

  return true;
}

/**
 * Copy ACTIVE module subscriptions (PPT / Traffic Lights / etc.) so a
 * supporting chapter gets the same nav access as the primary.
 * Backfills any modules the target is missing (full or partial).
 */
export async function copyModuleSubscriptionsIfMissing(
  fromChapterId: string,
  toChapterId: string,
): Promise<boolean> {
  if (fromChapterId === toChapterId) return false;

  const [existing, source] = await Promise.all([
    prisma.chapterModuleSubscription.findMany({
      where: { chapterId: toChapterId },
      select: { moduleId: true },
    }),
    prisma.chapterModuleSubscription.findMany({
      where: { chapterId: fromChapterId, status: "ACTIVE" },
    }),
  ]);
  if (source.length === 0) return false;

  const have = new Set(existing.map((row) => row.moduleId));
  const missing = source.filter((sub) => !have.has(sub.moduleId));
  if (missing.length === 0) return false;

  for (const sub of missing) {
    await prisma.chapterModuleSubscription.create({
      data: {
        chapterId: toChapterId,
        moduleId: sub.moduleId,
        status: "ACTIVE",
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
      },
    });
  }
  return true;
}

/** Soft-delete archive slug so the original slug can be reused on recreate. */
export function archivedSlugForSoftDelete(
  slug: string,
  nowMs: number = Date.now(),
): string {
  return `${slug}-deleted-${nowMs.toString(36)}`;
}

/**
 * Pick a chapter slug for create/signup. ACTIVE slug owners get a suffix;
 * INACTIVE tombstones are archived so the clean slug is reused (website retest).
 */
export async function reserveChapterSlugForCreate(
  client: ChapterSlugClient,
  chapterName: string,
): Promise<string> {
  const slug = slugify(chapterName);
  // These URLs identify retained merge sources. Signup must neither capture
  // an unowned alias nor rename its inactive owner to make room for a new one.
  if (slug === "kronos1" || slug === "test-kronos") {
    return `${slug}-${Date.now().toString(36)}`;
  }
  const existing = await client.chapter.findUnique({ where: { slug } });
  if (!existing) return slug;

  if (existing.status === "ACTIVE") {
    return `${slug}-${Date.now().toString(36)}`;
  }

  await client.chapter.update({
    where: { id: existing.id },
    data: { slug: archivedSlugForSoftDelete(existing.slug) },
  });
  return slug;
}

/**
 * Repair a supporting chapter that was linked before creds/modules/roles
 * copy existed — safe to call on every list/switch.
 */
export async function healSupportingChapterFromPrimary(
  userId: string,
  primaryChapterId: string | null | undefined,
  supportingChapterId: string,
): Promise<{ copiedCreds: boolean; copiedModules: boolean; seededRoles: boolean }> {
  const result = { copiedCreds: false, copiedModules: false, seededRoles: false };
  if (!primaryChapterId || primaryChapterId === supportingChapterId) {
    return result;
  }

  result.copiedCreds = await copyBniCredentialsIfMissing(
    primaryChapterId,
    supportingChapterId,
    userId,
  );
  result.copiedModules = await copyModuleSubscriptionsIfMissing(
    primaryChapterId,
    supportingChapterId,
  );

  const roleCount = await prisma.roleDefinition.count({
    where: { chapterId: supportingChapterId },
  });
  if (roleCount === 0) {
    await seedDefaultRoles(prisma, supportingChapterId);
    await seedDefaultSlides(prisma, supportingChapterId);
    result.seededRoles = true;
  }

  return result;
}

/** Heal every SUPPORTING link for a user from their primary chapter. */
export async function healAllSupportingChaptersForUser(
  userId: string,
  primaryChapterId: string | null | undefined,
): Promise<void> {
  if (!primaryChapterId) return;

  const rows = await prisma.userChapterAccess.findMany({
    where: { userId, kind: "SUPPORTING" },
    select: { chapterId: true },
  });

  for (const row of rows) {
    await healSupportingChapterFromPrimary(
      userId,
      primaryChapterId,
      row.chapterId,
    );
  }
}

/** List chapters the user can switch into (primary + supporting). */export async function listAccessibleChapters(
  userId: string,
  activeChapterId: string | null,
): Promise<AccessibleChapter[]> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { chapterId: true },
  });

  const rows = await prisma.userChapterAccess.findMany({
    where: { userId },
    include: {
      chapter: {
        select: { id: true, name: true, slug: true, status: true },
      },
    },
    orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
  });

  const byId = new Map<string, AccessibleChapter>();

  for (const row of rows) {
    if (row.chapter.status !== "ACTIVE") continue;
    byId.set(row.chapterId, {
      id: row.chapter.id,
      name: row.chapter.name,
      slug: row.chapter.slug,
      status: row.chapter.status,
      kind: row.kind,
      isActive: row.chapterId === activeChapterId,
    });
  }

  // Backfill primary from User.chapterId if access row was never created
  if (user?.chapterId && !byId.has(user.chapterId)) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: user.chapterId },
      select: { id: true, name: true, slug: true, status: true },
    });
    if (chapter && chapter.status === "ACTIVE") {
      byId.set(chapter.id, {
        id: chapter.id,
        name: chapter.name,
        slug: chapter.slug,
        status: chapter.status,
        kind: "PRIMARY",
        isActive: chapter.id === activeChapterId,
      });
      await ensurePrimaryChapterAccess(userId, chapter.id);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "PRIMARY" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}
