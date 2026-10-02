import { z } from "zod";

export const seatAssignmentSchema = z.object({
  seatNumber: z.number().int().min(1),
  assignmentType: z.enum(["PERSON_LOCKED", "ROLE_LOCKED", "FREE", "EMPTY"]),
  memberId: z.string().uuid().nullable(),
  roleDefinitionId: z.string().uuid().nullable(),
  isVisitorAnchor: z.boolean().default(false).refine((value) => !value, "Seating contains members only; visitor reservations are not supported."),
}).strict().superRefine((assignment, ctx) => {
  if (assignment.assignmentType === "ROLE_LOCKED") {
    if (!assignment.roleDefinitionId) {
      ctx.addIssue({ code: "custom", path: ["roleDefinitionId"], message: "Choose a role for a role lock." });
    }
  } else if (assignment.roleDefinitionId) {
    ctx.addIssue({ code: "custom", path: ["roleDefinitionId"], message: "Unlock the role before changing the assignment." });
  }
  if ((assignment.assignmentType === "PERSON_LOCKED" || assignment.assignmentType === "FREE") && !assignment.memberId) {
    ctx.addIssue({ code: "custom", path: ["memberId"], message: "Choose a member for this seat." });
  }
  if (assignment.assignmentType === "EMPTY" && assignment.memberId) {
    ctx.addIssue({ code: "custom", path: ["memberId"], message: "An empty position cannot contain a member." });
  }
});

export const seatingOrderUpdateSchema = z.object({
  expectedUpdatedAt: z.string().datetime(),
  monthLabel: z.string().max(40).nullable().optional(),
  assignments: z.array(seatAssignmentSchema),
}).strict().superRefine(({ assignments }, ctx) => {
  const seats = new Set<number>();
  const members = new Set<string>();
  for (const [index, assignment] of assignments.entries()) {
    if (seats.has(assignment.seatNumber)) {
      ctx.addIssue({ code: "custom", path: ["assignments", index, "seatNumber"], message: `Seat ${assignment.seatNumber} appears more than once.` });
    }
    seats.add(assignment.seatNumber);
    if (assignment.memberId) {
      if (members.has(assignment.memberId)) {
        ctx.addIssue({ code: "custom", path: ["assignments", index, "memberId"], message: "A member can occupy only one seat." });
      }
      members.add(assignment.memberId);
    }
  }
});

export type SeatAssignmentInput = z.infer<typeof seatAssignmentSchema>;
export type SeatingOrderUpdateInput = z.infer<typeof seatingOrderUpdateSchema>;
