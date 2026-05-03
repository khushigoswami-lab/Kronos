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

// Returns seated members in seat order for any status — new members appear in the
// deck before BNI syncs them to ACTIVE. null = no published seating (caller falls back).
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

  // `where: { memberId: { not: null } }` in the query guarantees member is non-null here.
  return seating.assignments.map((a) => a.member as MemberForSlide);
}

export function mergeSeatingWithActive(
  seatingMembers: MemberForSlide[],
  activeMembers: MemberForSlide[]
): MemberForSlide[] {
  const seen = new Set(seatingMembers.map((m) => m.id));
  const extras = activeMembers.filter((m) => !seen.has(m.id));
  return [...seatingMembers, ...extras];
}
