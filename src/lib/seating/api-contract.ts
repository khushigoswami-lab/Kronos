import type { Prisma } from "@prisma/client";
import type { ResolvedAssignment, SeatingOrder } from "@/types/seating";
import type { SeatAssignmentInput } from "@/lib/validations/seating";

export const resolvedOrderInclude = {
  assignments: {
    orderBy: { seatNumber: "asc" },
    include: {
      member: { select: { id: true, firstName: true, lastName: true, status: true } },
      roleDefinition: { select: { id: true, name: true, slug: true } },
    },
  },
} satisfies Prisma.SeatingOrderInclude;

type ResolvedOrder = Prisma.SeatingOrderGetPayload<{ include: typeof resolvedOrderInclude }>;

export function mapSeatingOrder(order: ResolvedOrder): SeatingOrder {
  return {
    id: order.id,
    chapterId: order.chapterId,
    status: order.status,
    monthLabel: order.monthLabel,
    publishedAt: order.publishedAt?.toISOString() ?? null,
    updatedAt: order.updatedAt.toISOString(),
    assignments: order.assignments.map((assignment) => ({
      seatNumber: assignment.seatNumber,
      assignmentType: assignment.assignmentType,
      member: assignment.member ?? null,
      role: assignment.roleDefinition ?? null,
      isVisitorAnchor: false,
    })),
  };
}

/** Empty physical positions are rendered by the chart, not persisted as people. */
export function serializeAssignments(assignments: ResolvedAssignment[]): SeatAssignmentInput[] {
  return assignments
    .filter((assignment) => assignment.member !== null || assignment.assignmentType === "ROLE_LOCKED")
    .map((assignment) => ({
      seatNumber: assignment.seatNumber,
      assignmentType: assignment.assignmentType,
      memberId: assignment.member?.id ?? null,
      roleDefinitionId: assignment.assignmentType === "ROLE_LOCKED" ? assignment.role?.id ?? null : null,
      isVisitorAnchor: false,
    }));
}
