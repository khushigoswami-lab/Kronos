import { filterConsecutiveGreenMembers as _filter } from "./consecutive-green-members.mjs";

export interface GreenRow<M> {
  memberId: string;
  totalScore: number;
  member: M;
}

export interface GreenResult<M> {
  memberId: string;
  member: M;
  maxScore: number;
}

export function filterConsecutiveGreenMembers<M>(
  rows: GreenRow<M>[],
  requiredCount: number
): GreenResult<M>[] {
  return _filter(rows, requiredCount) as GreenResult<M>[];
}
