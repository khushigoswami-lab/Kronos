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

/**
 * Returns members assigned to seats in the latest published SeatingOrder,
 * in ascending seat-number order. Includes members of any status so that
 * newly-added members appear in the weekly deck before BNI syncs them to ACTIVE.
 * Returns null when no published seating exists (caller falls back to ACTIVE members).
 */
export async function loadPublishedSeatingMembers(
  chapterId: string
): Promise<MemberForSlide[] | null> {
  const seating = await prisma.seatingOrder.findFirst({
    where: { chapterId, status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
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

  return seating.assignments
    .filter((a): a is typeof a & { member: NonNullable<typeof a.member> } => a.member !== null)
    .map((a) => a.member as MemberForSlide);
}

/**
 * Merge seating members (primary, in seat order) with active members (for any
 * active member not in the seating, appended at the end). Deduped by member ID.
 * Used by the GET preview handler to build the full ordered member list.
 */
export function mergeSeatingWithActive(
  seatingMembers: MemberForSlide[],
  activeMembers: MemberForSlide[]
): MemberForSlide[] {
  const seen = new Set(seatingMembers.map((m) => m.id));
  const extras = activeMembers.filter((m) => !seen.has(m.id));
  return [...seatingMembers, ...extras];
}
