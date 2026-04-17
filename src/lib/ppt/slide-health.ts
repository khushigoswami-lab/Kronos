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

export { computeSlideStatus } from "./slide-health.mjs";
