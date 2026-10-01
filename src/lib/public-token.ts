import { prisma } from "@/lib/prisma";

export type ResolvedChapter = {
  id: string;
  name: string;
  slug: string;
  meetingDay: "MONDAY" | "TUESDAY" | "WEDNESDAY" | "THURSDAY" | "FRIDAY" | "SATURDAY" | "SUNDAY";
  membershipFee: unknown;
  currency: string;
  timezone: string;
  slipCutoffTimeOfDay: string;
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
  const isKronosAlias = ["kronos", "kronos1", "test-kronos"].includes(normalized);

  const chapter = await prisma.chapter.findFirst({
    where: {
      OR: [
        { slug: input },
        { slug: normalized },
        { publicToken: input },
        ...(isKronosAlias
          ? [
              { slug: "test-kronos" },
              { slug: "kronos" },
              { slug: "kronos1" },
              { isReferenceChapter: true },
            ]
          : []),
      ],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      meetingDay: true,
      membershipFee: true,
      currency: true,
      timezone: true,
      slipCutoffTimeOfDay: true,
      settings: true,
      isReferenceChapter: true,
    },
  });

  if (!chapter) return null;

  const matchedBySlug =
    chapter.slug === input ||
    chapter.slug === normalized ||
    (isKronosAlias && (chapter.slug === "test-kronos" || chapter.isReferenceChapter));

  return { ...chapter, matchedBy: matchedBySlug ? "slug" : "token" };
}
