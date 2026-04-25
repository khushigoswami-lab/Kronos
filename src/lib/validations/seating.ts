import { z } from "zod";

export const seatAssignmentSchema = z.object({
  seatNumber: z.number().int().min(1),
  assignmentType: z.enum(["PERSON_LOCKED", "ROLE_LOCKED", "FREE", "EMPTY"]),
  memberId: z.string().uuid().nullable().optional(),
  roleDefinitionId: z.string().uuid().nullable().optional(),
  isVisitorAnchor: z.boolean().default(false),
});

export const seatingOrderUpdateSchema = z.object({
  monthLabel: z.string().max(40).nullable().optional(),
  assignments: z.array(seatAssignmentSchema),
});

export type SeatAssignmentInput = z.infer<typeof seatAssignmentSchema>;
export type SeatingOrderUpdateInput = z.infer<typeof seatingOrderUpdateSchema>;
