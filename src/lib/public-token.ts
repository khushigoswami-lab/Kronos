import { prisma } from "@/lib/prisma";

export type ResolvedChapter = {
  id: string;
  name: string;
  slug: string;
  status: "ACTIVE" | "INACTIVE";
  meetingDay: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";
  membershipFee: unknown;
  currency: string;
  timezone: string;
  slipCutoffTimeOfDay: string;
  slipCutoffDayOffset: number;
  settings?: any;
  isReferenceChapter: boolean;
  matchedBy: "slug" | "token";
};

// Resolves a chapter from a public URL segment that may be either:
//   - the human-readable Chapter.slug (preferred, e.g. "kronos"), or
//   - the legacy Chapter.publicToken (a random opaque string).
// Returning matchedBy lets the page-level callers redirect legacy
// token URLs to the slug URL so the address bar updates.
export async function resolveChapterByToken(
  input: string,
): Promise<ResolvedChapter | null> {
  if (!input || input.length < 2) return null;

  const normalized = input.toLowerCase();
  const select = {
    id: true,
    name: true,
    slug: true,
    status: true,
    meetingDay: true,
    membershipFee: true,
    currency: true,
    timezone: true,
    slipCutoffTimeOfDay: true,
    slipCutoffDayOffset: true,
    settings: true,
    isReferenceChapter: true,
  } as const;

  // A real slug always wins. An OR across Kronos and its clone lets
  // database row order choose which chapter's members the public page loads.
  const bySlug = await prisma.chapter.findFirst({ where: { slug: normalized }, select });
  if (bySlug) return { ...bySlug, matchedBy: "slug" };

  const byToken = await prisma.chapter.findFirst({ where: { publicToken: input }, select });
  if (byToken) return { ...byToken, matchedBy: "token" };

  // Preserve the historic staging alias, redirecting to its canonical URL.
  if (normalized === "kronos1") {
    const clone = await prisma.chapter.findFirst({ where: { slug: "test-kronos" }, select });
    if (clone) return { ...clone, matchedBy: "token" };
  }

  return null;
}
