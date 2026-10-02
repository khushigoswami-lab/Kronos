import type { SeatingLayout } from "@/types/seating";
import { arePhysicallyAdjacent, buildColumnOrder } from "./seat-layout";

export type AssignmentType = "PERSON_LOCKED" | "ROLE_LOCKED" | "FREE" | "EMPTY";

export type Assignment = {
  seatNumber: number;
  assignmentType: AssignmentType;
  memberId: string | null;
  roleDefinitionId: string | null;
  isVisitorAnchor: boolean;
};

export type RandomizeInput = {
  assignments: Assignment[];
  /** Member IDs of active members in the chapter */
  activeMembers: string[];
  avoidancePairs: Array<{ memberAId: string; memberBId: string }>;
  layout?: SeatingLayout;
};

export type RandomizeResult = {
  assignments: Assignment[];
};

const DEFAULT_LAYOUT: SeatingLayout = {
  ltSeats: 3,
  innerPerSide: 26,
  middlePerSide: 0,
  outerPerSide: 27,
};

// ---------------------------------------------------------------------------
// Fisher-Yates in-place shuffle
// ---------------------------------------------------------------------------
function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------------------------------------------------------------------------
// Check whether two seat numbers are physically adjacent
// ---------------------------------------------------------------------------
function areAdjacent(seatA: number, seatB: number, layout: SeatingLayout): boolean {
  return arePhysicallyAdjacent(seatA, seatB, layout);
}

// ---------------------------------------------------------------------------
// Find the first avoidance violation in the current assignment list.
// Returns the pair involved, or null if no violation exists.
// ---------------------------------------------------------------------------
function findViolation(
  assignments: Assignment[],
  avoidancePairs: RandomizeInput["avoidancePairs"],
  layout: SeatingLayout,
): { memberAId: string; memberBId: string } | null {
  const memberToSeat = new Map<string, number>();
  for (const a of assignments) {
    if (a.memberId !== null) {
      memberToSeat.set(a.memberId, a.seatNumber);
    }
  }

  for (const pair of avoidancePairs) {
    const seatA = memberToSeat.get(pair.memberAId);
    const seatB = memberToSeat.get(pair.memberBId);
    if (seatA !== undefined && seatB !== undefined && areAdjacent(seatA, seatB, layout)) {
      return pair;
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Core export
// ---------------------------------------------------------------------------
export function randomize(input: RandomizeInput): RandomizeResult {
  const { assignments, activeMembers, avoidancePairs } = input;
  const layout = input.layout ?? DEFAULT_LAYOUT;

  const eligibleIds = new Set<string>();
  for (const id of activeMembers) {
    if (eligibleIds.has(id)) throw new Error(`Duplicate active member ID: ${id}`);
    eligibleIds.add(id);
  }

  const seatNumbers = Object.values(buildColumnOrder(layout)).flat().sort((a, b) => a - b);
  const availablePositions = new Set(seatNumbers);
  const existingSeats = new Set<number>();
  const locks = new Map<number, Assignment>();
  const lockedMemberIds = new Set<string>();
  for (const assignment of assignments) {
    const { seatNumber, assignmentType, memberId, roleDefinitionId } = assignment;
    if (existingSeats.has(seatNumber)) throw new Error(`Duplicate seat ${seatNumber}`);
    existingSeats.add(seatNumber);
    if (!availablePositions.has(seatNumber)) {
      throw new Error(`Seat ${seatNumber} is outside the configured layout`);
    }
    if (assignmentType !== "PERSON_LOCKED" && assignmentType !== "ROLE_LOCKED") continue;
    if (memberId === null || assignment.isVisitorAnchor) {
      throw new Error(`Seat ${seatNumber} has an invalid lock. Unlock or resolve it before shuffling.`);
    }
    if (assignmentType === "PERSON_LOCKED" && roleDefinitionId !== null) {
      throw new Error(`Seat ${seatNumber} has an invalid person lock. Clear its role or unlock it.`);
    }
    if (assignmentType === "ROLE_LOCKED" && roleDefinitionId === null) {
      throw new Error(`Seat ${seatNumber} has no locked role. Resolve the role or unlock the seat.`);
    }
    if (!eligibleIds.has(memberId)) {
      throw new Error(`Seat ${seatNumber} is locked to a member outside the eligible active roster. Unlock it before shuffling.`);
    }
    if (lockedMemberIds.has(memberId)) {
      throw new Error(`Member ${memberId} is locked at multiple seats. Unlock the duplicate seat.`);
    }
    lockedMemberIds.add(memberId);
    locks.set(seatNumber, { ...assignment });
  }

  const lockedViolation = findViolation([...locks.values()], avoidancePairs, layout);
  if (lockedViolation) {
    throw new Error(`Locked members ${lockedViolation.memberAId} and ${lockedViolation.memberBId} are adjacent despite their avoidance rule. Unlock one of their seats before shuffling.`);
  }

  // Use the full configured layout, including missing rows and legacy visitor positions.
  const result: Assignment[] = seatNumbers.map((seatNumber) => locks.get(seatNumber) ?? {
    seatNumber,
    assignmentType: "EMPTY",
    memberId: null,
    roleDefinitionId: null,
    isVisitorAnchor: false,
  });
  const freeSeats = result.filter((a) => !locks.has(a.seatNumber));
  const freePool = activeMembers.filter((id) => !lockedMemberIds.has(id));
  if (freePool.length > freeSeats.length) {
    throw new Error(`Insufficient seating capacity: ${activeMembers.length} active members require seats, but the layout has ${seatNumbers.length} seats (${freePool.length} members need ${freeSeats.length} unlocked seats). Increase the layout capacity before shuffling.`);
  }

  // Shuffle the free pool using Fisher-Yates
  shuffleInPlace(freePool);

  // Also shuffle free seats so members can be distributed across all available seats
  shuffleInPlace(freeSeats);

  // Capacity was checked before allocating, so every eligible member is seated.
  for (let i = 0; i < freeSeats.length; i++) {
    const seat = freeSeats[i];
    if (i < freePool.length) {
      seat.memberId = freePool[i];
      seat.assignmentType = "FREE";
    } else {
      // Fewer members than seats — mark extra seats as EMPTY
      seat.memberId = null;
      seat.assignmentType = "EMPTY";
    }
  }

  // -----------------------------------------------------------------
  // Constraint satisfaction: resolve avoidance violations
  // Retry up to 100 times total.
  // -----------------------------------------------------------------
  const MAX_RETRIES = 100;

  // Empty positions participate in swaps, but are omitted from the persisted result.
  const freeSlotIndices = result
    .map((a, idx) => ({ a, idx }))
    .filter(({ a }) => a.assignmentType !== "PERSON_LOCKED" && a.assignmentType !== "ROLE_LOCKED")
    .map(({ idx }) => idx);

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const violation = findViolation(result, avoidancePairs, layout);
    if (violation === null) break; // No violations — we're done

    if (attempt === MAX_RETRIES - 1) {
      throw new Error(
        "Cannot satisfy seating constraints after 100 retries"
      );
    }

    // Pick one member from the violating pair to move
    const memberToMove =
      Math.random() < 0.5 ? violation.memberAId : violation.memberBId;

    // Find the current slot index for that member
    const currentSlotIdx = freeSlotIndices.find(
      (idx) => result[idx].memberId === memberToMove
    );
    if (currentSlotIdx === undefined) {
      // The chosen partner is locked, so reshuffle the movable members.
      shuffleInPlace(freePool);
      for (let i = 0; i < freeSeats.length; i++) {
        const seat = freeSeats[i];
        seat.memberId = i < freePool.length ? freePool[i] : null;
        seat.assignmentType = i < freePool.length ? "FREE" : "EMPTY";
      }
      continue;
    }

    // Find candidate swap targets: free slots where the member would not
    // be adjacent to either avoidance partner.
    // Collect the seat numbers of all avoidance partners for memberToMove.
    const avoidancePartners = new Set<string>();
    for (const pair of avoidancePairs) {
      if (pair.memberAId === memberToMove) avoidancePartners.add(pair.memberBId);
      if (pair.memberBId === memberToMove) avoidancePartners.add(pair.memberAId);
    }

    const partnerSeats = new Set<number>();
    for (const partnerId of avoidancePartners) {
      for (const a of result) {
        if (a.memberId === partnerId) partnerSeats.add(a.seatNumber);
      }
    }

    // Valid swap candidates: free slots (excluding currentSlotIdx) where
    // the candidate seat is not adjacent to any partner seat
    const candidates = freeSlotIndices.filter((idx) => {
      if (idx === currentSlotIdx) return false;
      const candidateSeat = result[idx].seatNumber;
      for (const pSeat of partnerSeats) {
        if (areAdjacent(candidateSeat, pSeat, layout)) return false;
      }
      return true;
    });

    if (candidates.length === 0) {
      // No valid candidate found this attempt — do a full reshuffle of
      // free slots to escape the local deadlock
      const freeAssignments = freeSlotIndices.map((idx) => result[idx].memberId);
      shuffleInPlace(freeAssignments);
      freeSlotIndices.forEach((idx, i) => {
        result[idx].memberId = freeAssignments[i];
        result[idx].assignmentType =
          freeAssignments[i] !== null ? "FREE" : "EMPTY";
      });
      continue;
    }

    // Pick a random valid candidate and swap
    const swapIdx = candidates[Math.floor(Math.random() * candidates.length)];
    const tempMember = result[swapIdx].memberId;
    result[swapIdx].memberId = result[currentSlotIdx].memberId;
    result[currentSlotIdx].memberId = tempMember;

    // Update assignmentTypes
    result[swapIdx].assignmentType =
      result[swapIdx].memberId !== null ? "FREE" : "EMPTY";
    result[currentSlotIdx].assignmentType =
      result[currentSlotIdx].memberId !== null ? "FREE" : "EMPTY";
  }

  return { assignments: result.filter((assignment) => assignment.memberId !== null) };
}
