import { prisma } from "@/lib/prisma";
import type { MemberForSlide } from "./types";

const SEATING_MEMBER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  company: true,
  category: true,
  profile: {
    select: {
      memberPhotoUrl: true,
      companyLogoUrl: true,
      companyName: true,
      presentingCategory: true,
      bniCategory: true,
      productServiceVideo: true,
      productPhotos: true,
      displayFirstName: true,
      displayLastName: true,
      photoCropX: true,
      photoCropY: true,
      photoCropZoom: true,
    },
  },
} as const;

/** Normalize a name for matching: dots→spaces, collapse whitespace, lowercase */
function normalizeName(name: string): string {
  return name.trim().replace(/\./g, " ").replace(/\s+/g, " ").toLowerCase();
}

/**
 * Load members from a SeatingOrder (PUBLISHED or DRAFT) with assignments.
 * Returns null if no matching order or no assignments found.
 */
async function loadSeatingOrderMembers(
  chapterId: string,
  status: "PUBLISHED" | "DRAFT"
): Promise<MemberForSlide[] | null> {
  const orderBy =
    status === "PUBLISHED"
      ? ({ publishedAt: "desc" } as const)
      : ({ createdAt: "desc" } as const);

  const seating = await prisma.seatingOrder.findFirst({
    where: { chapterId, status },
    orderBy,
    include: {
      assignments: {
        where: { memberId: { not: null } },
        orderBy: { seatNumber: "asc" },
        include: {
          member: { select: SEATING_MEMBER_SELECT },
        },
      },
    },
  });

  if (!seating || seating.assignments.length === 0) return null;

  // `where: { memberId: { not: null } }` in the query guarantees member is non-null here.
  return seating.assignments.map((a) => a.member as MemberForSlide);
}

/**
 * Fallback: load from the legacy SeatingArrangement table (uploaded Excel).
 * Name-matches rows against active chapter members. Returns null if the
 * table is empty or no names resolve.
 */
async function loadLegacySeatingMembers(
  chapterId: string
): Promise<MemberForSlide[] | null> {
  const seatingRows = await prisma.seatingArrangement.findMany({
    where: { chapterId },
    orderBy: { seat: "asc" },
    select: { memberName: true },
  });

  if (seatingRows.length === 0) return null;

  // Load all active members with full profile data for slide rendering
  const activeMembers = await prisma.member.findMany({
    where: { status: "ACTIVE" },
    select: SEATING_MEMBER_SELECT,
  });

  // Build a normalized-name → member lookup
  const memberByNorm = new Map<string, MemberForSlide>();
  for (const m of activeMembers) {
    const canonical = `${m.firstName} ${m.lastName}`.trim();
    memberByNorm.set(normalizeName(canonical), m as MemberForSlide);
  }

  const ordered: MemberForSlide[] = [];
  const matched = new Set<string>();

  for (const row of seatingRows) {
    const member = memberByNorm.get(normalizeName(row.memberName));
    if (member && member.id && !matched.has(member.id)) {
      ordered.push(member);
      matched.add(member.id);
    }
  }

  if (ordered.length === 0) return null;
  return ordered;
}

/**
 * Returns seated members in seat order using a fallback chain:
 *   1. Published SeatingOrder (the standard path)
 *   2. Draft SeatingOrder (user has arranged but not yet published)
 *   3. Legacy SeatingArrangement table (uploaded Excel via /ppt-builder)
 *   4. null — caller falls back to alphabetical active members
 *
 * New members that appear in the deck before BNI syncs them to ACTIVE are
 * included via the SeatingOrder path (steps 1-2). The legacy path (step 3)
 * only resolves names against ACTIVE members.
 */
export async function loadPublishedSeatingMembers(
  chapterId: string
): Promise<MemberForSlide[] | null> {
  // 1. Published SeatingOrder
  const published = await loadSeatingOrderMembers(chapterId, "PUBLISHED");
  if (published) return published;

  // 2. Draft SeatingOrder
  const draft = await loadSeatingOrderMembers(chapterId, "DRAFT");
  if (draft) return draft;

  // 3. Legacy SeatingArrangement (uploaded Excel)
  const legacy = await loadLegacySeatingMembers(chapterId);
  if (legacy) return legacy;

  // 4. No seating data at all
  return null;
}

/**
 * Returns the count of members that will appear in per-member slides
 * (weekly presentation, R&T) by mirroring the mergeSeatingWithActive
 * logic: seated members + active members not in the seating list.
 * Used by slide-numbering to estimate rendered slide positions.
 */
export async function loadSeatingMemberCount(
  chapterId: string
): Promise<number> {
  const seatingMembers = await loadPublishedSeatingMembers(chapterId);

  if (seatingMembers) {
    const seatingMemberIds = seatingMembers
      .map((m) => m.id)
      .filter((id): id is string => Boolean(id));
    const extraActiveCount = await prisma.member.count({
      where: { status: "ACTIVE", id: { notIn: seatingMemberIds } },
    });
    return seatingMemberIds.length + extraActiveCount;
  }

  // No seating at all — count all active members
  const activeCount = await prisma.member.count({
    where: { status: "ACTIVE" },
  });
  return activeCount;
}

export function mergeSeatingWithActive(
  seatingMembers: MemberForSlide[],
  activeMembers: MemberForSlide[]
): MemberForSlide[] {
  const seen = new Set(seatingMembers.map((m) => m.id));
  const extras = activeMembers.filter((m) => !seen.has(m.id));
  return [...seatingMembers, ...extras];
}
