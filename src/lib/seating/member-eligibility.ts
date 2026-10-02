import { titleCaseName } from "@/lib/utils";

const TITLE_TOKENS = new Set(["DR", "CA", "CS", "LVH", "LT", "VP", "ST", "BNI", "IT", "HR"]);

export function isNonMemberLabel(name: string): boolean {
  const label = name.trim().replace(/\s+/g, " ").toUpperCase();
  return label === "" || label === "VISITOR" || label === "VACANT CATEGORY";
}

/** Match only spelling-preserving normalization, never approximate names. */
export function normalizeSeatingName(name: string): string {
  const normalized = titleCaseName(name.trim().replace(/[.,]+$/, ""));
  const parts = normalized.split(/\s+/);
  if (parts.length > 1 && TITLE_TOKENS.has(parts[0].replace(/[.,]+$/, "").toUpperCase())) parts.shift();
  return parts.join(" ").toUpperCase();
}

export function isSeatingMember(member: { firstName: string; lastName: string; email?: string | null }): boolean {
  return !isNonMemberLabel(`${member.firstName} ${member.lastName}`)
    && !/(?:@|\.)seating\.placeholder$/i.test(member.email?.trim() ?? "");
}
