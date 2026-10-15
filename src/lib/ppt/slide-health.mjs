// Pure status computation for a single slide. No I/O.
// Inputs come from the health endpoint which loads them once per request.

export const RULES_BASED_MAP = {
  // C20: Birthday Announcement — proxy count (members with any DOB set).
  // Actual window filter runs at generation time; this gives "data present" signal.
  // Multi-slide: ceil(count/8) rendered positions. Health shows OK if any DOBs exist.
  slide_03a_birthdays: (c) => ({
    count: c.upcomingBirthdayMembers ?? 0,
    note: (c.upcomingBirthdayMembers ?? 0) === 0
      ? "No active members have a date of birth set — slide will not render"
      : "",
  }),
  slide_37_champions: (c) => {
    const total =
      (c.championMostReferrals ?? 0) +
      (c.championMost121s ?? 0) +
      (c.championMostVisitors ?? 0) +
      (c.championMostTyfcb ?? 0);
    return { count: total, note: total ? "" : "No PALMS champion data for previous month" };
  },
  slide_21_green_smiley: (c) => ({ count: c.greenSmiley ?? 0, note: c.greenSmiley ? "" : "No members green in 3 prior months" }),
  slide_21b_5_consecutive_months: (c) => ({ count: c.fiveConsecutiveGreen ?? 0, note: c.fiveConsecutiveGreen ? "" : "No members green in 5 prior months" }),
  slide_18_silver_club: (c) => ({
    count: c.silverClubMembers ?? 0,
    note: (c.silverClubMembers ?? 0) === 0
      ? (c.clubTierNote || "No members in 4-5 lifetime sponsorships range")
      : "",
  }),
  slide_18b_gold_club: (c) => ({
    count: c.goldClubMembers ?? 0,
    note: (c.goldClubMembers ?? 0) === 0
      ? (c.clubTierNote || "No members in 6-7 lifetime sponsorships range")
      : "",
  }),
  slide_19_vilfredo_club: (c) => ({
    count: c.vilfredoClubMembers ?? 0,
    note: (c.vilfredoClubMembers ?? 0) === 0
      ? (c.clubTierNote || "No members in 8-11 lifetime sponsorships range")
      : "",
  }),
  slide_20_double_diamond_club: (c) => ({
    count: c.doubleDiamondClubMembers ?? 0,
    note: (c.doubleDiamondClubMembers ?? 0) === 0
      ? (c.clubTierNote || "No members in 12-17 lifetime sponsorships range")
      : "",
  }),
  slide_20a_triple_diamond_club: (c) => ({
    count: c.tripleDiamondClub ?? 0,
    note: (c.tripleDiamondClub ?? 0) === 0
      ? (c.clubTierNote || "No members in 18-23 lifetime sponsorships range")
      : "",
  }),
  slide_20b_four_diamonds_club: (c) => ({
    count: c.fourDiamondsClub ?? 0,
    note: (c.fourDiamondsClub ?? 0) === 0
      ? (c.clubTierNote || "No members with 24+ lifetime sponsorships")
      : "",
  }),
  slide_58_referral_last_month: (c) => ({
    count: c.palmsReferralsLastMonth ?? 0,
    note: c.palmsReferralsLastMonth ? "" : "No PALMS referrals for previous calendar month",
  }),
  slide_83_121_this_week: (c) => ({
    count: c.oneToOnesThisWeek ?? 0,
    note: c.oneToOnesThisWeek ? "" : "No SLIPS_AUDIT 1-2-1s data",
  }),
  slide_84_referrals_this_week: (c) => ({
    count: c.referralsThisWeek ?? 0,
    note: c.referralsThisWeek ? "" : "No SLIPS_AUDIT referrals data",
  }),
  slide_85_tyfcb_this_week: (c) => ({
    count: c.tyfcbThisWeek ?? 0,
    note: c.tyfcbThisWeek ? "" : "No SLIPS_AUDIT TYFCB data",
  }),
  slide_86_visitors_this_week: (c) => {
    // Slide always emits when any slip data exists (visitors aren't in slip
    // transactions, so the value will usually be 0 — users can edit manually).
    // OK whenever the chapter has SLIPS_AUDIT rows at all (inferred from other
    // metrics having any non-zero total).
    const slipsPresent =
      (c.oneToOnesThisWeek ?? 0) +
      (c.referralsThisWeek ?? 0) +
      (c.tyfcbThisWeek ?? 0) +
      (c.visitorsThisWeek ?? 0);
    return {
      count: slipsPresent,
      note: slipsPresent ? "" : "No SLIPS_AUDIT data — slide will not render",
    };
  },
};

export function computeSlideStatus(input) {
  const { slideId, type, mappings = [], rulesBasedCounts = {}, isCustom = false } = input;

  if (type === "DESIGNATION" || (isCustom && (type === "STATIC" || mappings.length > 0))) {
    if (mappings.length > 1) {
      const names = mappings.map((m) => m.roleName).join(", ");
      return { status: "CONFLICT", issue: `Mapped to multiple roles: ${names}. Fix in Assignments page.` };
    }
    if (mappings.length === 0) {
      return { status: "UNMAPPED", issue: "No role linked. Link a role in the Assignments page." };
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
