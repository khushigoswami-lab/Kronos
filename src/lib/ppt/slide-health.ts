import { computeSlideStatus as _computeSlideStatus } from "./slide-health.mjs";
import type { RulesBasedCounts } from "./rules-based-counts";

export type SlideHealthStatus =
  | "OK" | "UNMAPPED" | "EMPTY_ROLE" | "NO_DATA" | "CONFLICT" | "INVALID_MAPPING";

export type SlideHealthRow = {
  slideId: string;
  label: string;
  type: "DESIGNATION" | "RULES_BASED" | "DATA_DRIVEN" | "STATIC";
  section: string;
  status: SlideHealthStatus;
  linkedRole?: { id: string; name: string; memberCount: number };
  issue?: string;
};

export interface SlideStatusInput {
  slideId: string;
  type: SlideHealthRow["type"];
  mappings?: Array<{ roleId: string; roleName: string; memberCount: number }>;
  rulesBasedCounts?: Partial<RulesBasedCounts>;
  isCustom?: boolean;
}

export type SlideStatusResult = Pick<SlideHealthRow, "status" | "linkedRole" | "issue">;

export function computeSlideStatus(input: SlideStatusInput): SlideStatusResult {
  return _computeSlideStatus(input) as SlideStatusResult;
}
