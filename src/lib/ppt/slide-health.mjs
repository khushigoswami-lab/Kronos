// Pure status computation for a single slide. No I/O.
// Inputs come from the health endpoint which loads them once per request.

const RULES_BASED_MAP = {
  slide_37_champions: (c) => ({ count: c.champions ?? 0, note: c.champions ? "" : "No monthly scores available" }),
  slide_21_green_smiley: (c) => ({ count: c.greenSmiley ?? 0, note: c.greenSmiley ? "" : "No members green in 3 prior months" }),
  slide_21b_5_consecutive_months: (c) => ({ count: c.fiveConsecutiveGreen ?? 0, note: c.fiveConsecutiveGreen ? "" : "No members green in 5 prior months" }),
  slide_18_club_recognition: (c) => ({ count: c.clubTierMembers ?? 0, note: c.clubTierNote ?? "" }),
};

export function computeSlideStatus(input) {
  const { slideId, type, mappings = [], rulesBasedCounts = {} } = input;

  if (type === "DESIGNATION") {
    if (mappings.length > 1) {
      const names = mappings.map((m) => m.roleName).join(", ");
      return { status: "CONFLICT", issue: `Mapped to multiple roles: ${names}. Fix in Designations page.` };
    }
    if (mappings.length === 0) {
      return { status: "UNMAPPED", issue: "No role linked. Link a role in the Designations page." };
    }
    const m = mappings[0];
    if (m.memberCount === 0) {
      return {
        status: "EMPTY_ROLE",
        issue: `Role '${m.roleName}' has 0 members assigned.`,
        linkedRole: { id: m.roleId, name: m.roleName, memberCount: 0 },
      };
    }
    return {
      status: "OK",
      linkedRole: { id: m.roleId, name: m.roleName, memberCount: m.memberCount },
    };
  }

  if (type === "RULES_BASED") {
    const fn = RULES_BASED_MAP[slideId];
    if (!fn) return { status: "OK" };
    const { count, note } = fn(rulesBasedCounts);
    if (count === 0) return { status: "NO_DATA", issue: note || "Generator would produce no rows" };
    return { status: "OK" };
  }

  // DATA_DRIVEN / STATIC — only flag if accidentally mapped
  if (mappings.length > 0) {
    return {
      status: "INVALID_MAPPING",
      issue: `${type} slide has ${mappings.length} role mapping(s). Only DESIGNATION slides may be linked.`,
    };
  }
  return { status: "OK" };
}
