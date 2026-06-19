export type SeatAssignmentType = "PERSON_LOCKED" | "ROLE_LOCKED" | "FREE" | "EMPTY";
export type SeatingOrderStatus = "DRAFT" | "PUBLISHED";

export type ResolvedAssignment = {
  seatNumber: number;
  assignmentType: SeatAssignmentType;
  member: { id: string; firstName: string; lastName: string } | null;
  role: { id: string; name: string; slug: string } | null;
  isVisitorAnchor: boolean;
};

export type SeatingLayout = {
  ltSeats: number;
  innerPerSide: number;
  middlePerSide: number;
  outerPerSide: number;
};

export type SeatingOrder = {
  id: string;
  chapterId: string;
  status: SeatingOrderStatus;
  monthLabel: string | null;
  publishedAt: string | null;
  assignments: ResolvedAssignment[];
};

export type SeatingLayoutDefaults = {
  ltSeats: number;
  innerPerSide: number;
  middlePerSide: number;
  outerPerSide: number;
  memberCount: number;
  columnCount: number;
  showrunnerMemberId: string | null;
  showrunnerMember: { id: string; firstName: string; lastName: string } | null;
  showrunner2MemberId: string | null;
  showrunner2Member: { id: string; firstName: string; lastName: string } | null;
  showrunner3MemberId: string | null;
  showrunner3Member: { id: string; firstName: string; lastName: string } | null;
};

// Pure function: seat number → grid position
export type GridColumn = "middleLeft" | "outerLeft" | "innerLeft" | "head" | "innerRight" | "outerRight" | "middleRight";

export type GridPosition = {
  column: GridColumn;
  row: number;
};
