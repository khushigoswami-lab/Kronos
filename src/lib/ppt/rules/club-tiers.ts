export type ClubTierKey =
  | "fourDiamonds"
  | "tripleDiamond"
  | "doubleDiamond"
  | "vilfredo"
  | "gold"
  | "silver";

export type ClubCountKey =
  | "silverClubMembers"
  | "goldClubMembers"
  | "vilfredoClubMembers"
  | "doubleDiamondClubMembers"
  | "tripleDiamondClub"
  | "fourDiamondsClub";

export type ClubTier = {
  key: ClubTierKey;
  min: number;
  label: string;
  renderTitle: string;
  slideKey: string | null;
  countKey: ClubCountKey | null;
};

export const CLUB_TIERS: readonly ClubTier[] = Object.freeze([
  {
    key: "fourDiamonds",
    min: 24,
    label: "Four Diamonds Club",
    renderTitle: "Four Diamonds Club",
    slideKey: "slide_20b_four_diamonds_club",
    countKey: "fourDiamondsClub",
  },
  {
    key: "tripleDiamond",
    min: 18,
    label: "Triple Diamond Club",
    renderTitle: "Triple Diamond Club",
    slideKey: "slide_20a_triple_diamond_club",
    countKey: "tripleDiamondClub",
  },
  {
    key: "doubleDiamond",
    min: 12,
    label: "Double Diamond Club",
    renderTitle: "Double Diamond Club Members",
    slideKey: "slide_20_double_diamond_club",
    countKey: "doubleDiamondClubMembers",
  },
  {
    key: "vilfredo",
    min: 8,
    label: "Vilfredo Club",
    renderTitle: "Vilfredo Club Members",
    slideKey: "slide_19_vilfredo_club",
    countKey: "vilfredoClubMembers",
  },
  {
    key: "gold",
    min: 6,
    label: "Gold Club",
    renderTitle: "Gold Club Members",
    slideKey: "slide_18b_gold_club",
    countKey: "goldClubMembers",
  },
  {
    key: "silver",
    min: 4,
    label: "Silver Club",
    renderTitle: "Silver Club Members",
    slideKey: "slide_18_silver_club",
    countKey: "silverClubMembers",
  },
]);

export function classifyClubTier(value: unknown): ClubTier | null {
  const count = parseLifetimeSponsorships(value);
  if (count === null) return null;
  return CLUB_TIERS.find((tier) => count >= tier.min) ?? null;
}

export function parseLifetimeSponsorships(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" && value.trim().length === 0) return null;
  const count = Number(value);
  return Number.isFinite(count) ? count : null;
}

export function countClubTierValues(
  values: readonly unknown[],
): Record<ClubCountKey, number> {
  const counts: Record<ClubCountKey, number> = {
    silverClubMembers: 0,
    goldClubMembers: 0,
    vilfredoClubMembers: 0,
    doubleDiamondClubMembers: 0,
    tripleDiamondClub: 0,
    fourDiamondsClub: 0,
  };

  for (const value of values) {
    const countKey = classifyClubTier(value)?.countKey;
    if (countKey) counts[countKey] += 1;
  }

  return counts;
}
