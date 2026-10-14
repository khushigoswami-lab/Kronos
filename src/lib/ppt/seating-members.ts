import { prisma } from "@/lib/prisma";
import { fullName, type MemberForSlide } from "./types";

const SEATING_MEMBER_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  company: true,
  category: true,
  status: true,
  createdAt: true,
  waitingForBni: true,
  removedByAdminAt: true,
  bniTotalMonths: true,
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

export type MemberCardRosterSource = "MANUAL_SELECTION" | "SEATING" | "ACTIVE_MEMBERS";

export type MemberCardRosterRequest = {
  weeklyMembers?: string[];
};

export type MemberCardRosterPlan = {
  members: MemberForSlide[];
  memberIds: string[];
  plannedCount: number;
  source: MemberCardRosterSource;
  zeroReason: string | null;
};

/**
 * Resolve the exact roster used by Weekly Presentation and Referrals &
 * Testimonials. Keeping this pure allows generation and planning to share the
 * same seating behavior instead of separately approximating the count.
 */
export function resolveMemberCardRoster(
  activeMembers: MemberForSlide[],
  request: MemberCardRosterRequest = {},
  seatingMembers?: MemberForSlide[],
): MemberCardRosterPlan {
  let members: MemberForSlide[];
  let source: MemberCardRosterSource;

  if (request.weeklyMembers && request.weeklyMembers.length > 0) {
    const membersByNorm = new Map<string, MemberForSlide[]>();
    for (const member of activeMembers) {
      const normalized = normalizeName(fullName(member));
      const candidates = membersByNorm.get(normalized) ?? [];
      candidates.push(member);
      membersByNorm.set(normalized, candidates);
    }
    const ordered: MemberForSlide[] = [];
    const matched = new Set<string>();
    for (const name of request.weeklyMembers) {
      const candidates = membersByNorm.get(normalizeName(name)) ?? [];
      // A request name can only reorder a uniquely identified active member.
      // Leave ambiguous names in their active-member order rather than choosing
      // an arbitrary identity.
      const member = candidates.length === 1 ? candidates[0] : undefined;
      if (member?.id && !matched.has(member.id)) {
        ordered.push(member);
        matched.add(member.id);
      }
    }
    for (const member of activeMembers) {
      if (member.id && !matched.has(member.id)) ordered.push(member);
    }
    members = ordered;
    source = "MANUAL_SELECTION";
  } else if (seatingMembers !== undefined) {
    // W5-A: Seated active members first in seat order; unseated active members
    // appended in stable order (createdAt, then id); inactive members dropped.
    members = mergeSeatingWithActive(seatingMembers, activeMembers);
    source = "SEATING";
  } else {
    members = activeMembers;
    source = "ACTIVE_MEMBERS";
  }

  return {
    members,
    memberIds: members.map((member) => member.id).filter((id): id is string => Boolean(id)),
    plannedCount: members.length,
    source,
    zeroReason: members.length === 0
      ? source === "SEATING"
        ? "No unambiguous seated members are available for Weekly Presentation and Referrals & Testimonials."
        : "No active members or seated members are available for Weekly Presentation and Referrals & Testimonials."
      : null,
  };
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

  if (!seating || !hasMemberSeats(seating)) return null;

  // Keep the stored assignments and other inactive-member behavior. Filter only
  // admin removals from presentation; [] deliberately prevents fallback to a
  // draft, legacy upload, or full roster when every seated member is removed.
  return seating.assignments
    .filter((a) => a.member && !a.member.removedByAdminAt)
    .map((a) => a.member as MemberForSlide);
}

/**
 * Fallback: load from the legacy SeatingArrangement table (uploaded Excel).
 * Name-matches rows against active chapter members. Returns null only when
 * the table is empty; unmatched or ambiguous rows return an explicit empty
 * roster so callers fail closed instead of guessing a member identity.
 */
export async function loadLegacySeatingMembers(
  chapterId: string
): Promise<MemberForSlide[] | null> {
  return (await loadLegacySeatingSelection(chapterId))?.members ?? null;
}

/** Share legacy identity resolution with diagnostics without changing the roster contract. */
export async function loadLegacySeatingSelection(
  chapterId: string
): Promise<{ members: MemberForSlide[]; unresolved: boolean } | null> {
  const seatingRows = await prisma.seatingArrangement.findMany({
    where: { chapterId },
    orderBy: { seat: "asc" },
    select: { memberName: true },
  });

  if (seatingRows.length === 0) return null;

  // Resolve legacy rows only against active members in the requested chapter.
  const activeMembers = await prisma.member.findMany({
    where: { status: "ACTIVE", chapterId },
    select: SEATING_MEMBER_SELECT,
  });

  // Legacy seating stores names rather than member IDs; resolve only unique
  // normalized-name matches in the requested chapter.
  const membersByNorm = new Map<string, MemberForSlide[]>();
  for (const member of activeMembers) {
    if (member.removedByAdminAt) continue;
    const canonical = `${member.firstName} ${member.lastName}`.trim();
    const normalized = normalizeName(canonical);
    const candidates = membersByNorm.get(normalized) ?? [];
    candidates.push(member as MemberForSlide);
    membersByNorm.set(normalized, candidates);
  }

  const ordered: MemberForSlide[] = [];
  const matched = new Set<string>();

  for (const row of seatingRows) {
    const candidates = membersByNorm.get(normalizeName(row.memberName)) ?? [];
    const member = candidates.length === 1 ? candidates[0] : undefined;
    // An uploaded legacy roster is identity-safe only when every row maps to
    // exactly one active member in this chapter. A partial roster would drop
    // members silently, so fail the entire legacy source closed instead.
    if (!member?.id) return { members: [], unresolved: true };
    if (!matched.has(member.id)) {
      ordered.push(member);
      matched.add(member.id);
    }
  }

  return { members: ordered, unresolved: false };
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
  if (legacy !== null) return legacy;

  // 4. No seating data at all
  return null;
}

/**
 * Load the roster preflight used by Slide Manager. It uses the same pure
 * resolver as the generator so planned positions cannot include unseated
 * members when a seating order is available.
 */
export async function loadMemberCardRosterPreflight(
  chapterId: string,
  request: MemberCardRosterRequest = {},
): Promise<MemberCardRosterPlan> {
  const [activeMembers, seatingMembers] = await Promise.all([
    prisma.member.findMany({
      where: { status: "ACTIVE", chapterId },
      select: SEATING_MEMBER_SELECT,
    }),
    loadPublishedSeatingMembers(chapterId),
  ]);

  return resolveMemberCardRoster(
    (activeMembers ?? []).filter(member => !member.removedByAdminAt) as MemberForSlide[],
    request,
    seatingMembers ?? undefined,
  );
}

/**
 * Returns the count of members that will appear in per-member slides
 * (weekly presentation, R&T). Kept for compatible callers; new code should
 * use loadMemberCardRosterPreflight when it also needs the source or zero
 * reason.
 */
export async function loadSeatingMemberCount(
  chapterId: string,
  request: MemberCardRosterRequest = {},
): Promise<number> {
  return (await loadMemberCardRosterPreflight(chapterId, request)).plannedCount;
}

/** Shared with Seating-page diagnostics; vacant positions do not select a deck source. */
export function hasMemberSeats(order: { assignments: { memberId: string | null }[] }): boolean {
  return order.assignments.some(a => a.memberId !== null);
}

/** Keep exactly the generator's existing status and chapter-active-set rule. */
export function isIncludedSeatingMember(member: { id?: string; status?: string }, activeIds: ReadonlySet<string>): boolean {
  return (!member.status || member.status === "ACTIVE")
    && (!member.id || activeIds.size === 0 || activeIds.has(member.id));
}

/**
 * W5-A: Combine seating order with active chapter members.
 * 1. Seated active members in seat order.
 * 2. Inactive seated members are dropped.
 * 3. Unseated active members appended in stable order: member creation time (createdAt), then id.
 */
export function mergeSeatingWithActive(
  seatingMembers: MemberForSlide[],
  activeMembers: MemberForSlide[]
): MemberForSlide[] {
  if (seatingMembers.length === 0) {
    return [];
  }

  const activeById = new Map<string, MemberForSlide>();
  for (const m of activeMembers) {
    if (m.id) {
      activeById.set(m.id, m);
    }
  }

  const seen = new Set<string>();
  const activeIds = new Set(activeById.keys());
  const seatedActive: MemberForSlide[] = [];

  for (const m of seatingMembers) {
    // Inactive seated member is dropped
    if (!isIncludedSeatingMember(m, activeIds)) {
      continue;
    }
    if (m.id) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        seatedActive.push(activeById.get(m.id) ?? m);
      }
    } else {
      // Mock / un-ID'd member in tests
      seatedActive.push(m);
    }
  }

  // Unseated active members appended in stable order: member creation time, then id
  const unseatedActive = activeMembers.filter((m) => !m.id || !seen.has(m.id));
  unseatedActive.sort((a, b) => {
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (timeA !== timeB) return timeA - timeB;
    return (a.id ?? "").localeCompare(b.id ?? "");
  });

  return [...seatedActive, ...unseatedActive];
}
