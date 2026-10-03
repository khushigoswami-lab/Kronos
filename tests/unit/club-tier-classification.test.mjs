import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CLUB_TIERS,
  classifyClubTier,
  countClubTierValues,
  parseLifetimeSponsorships,
} from "../../src/lib/ppt/rules/club-tiers.ts";

test("17, 18, 23, and 24 select exactly Double, Triple, Triple, and Four", () => {
  assert.equal(classifyClubTier(17)?.key, "doubleDiamond");
  assert.equal(classifyClubTier(18)?.key, "tripleDiamond");
  assert.equal(classifyClubTier(23)?.key, "tripleDiamond");
  assert.equal(classifyClubTier(24)?.key, "fourDiamonds");
});

test("all club boundaries are exclusive, including supported Gold 6-7", () => {
  assert.equal(classifyClubTier(3), null);
  assert.equal(classifyClubTier(4)?.key, "silver");
  assert.equal(classifyClubTier(5)?.key, "silver");
  assert.equal(classifyClubTier(6)?.key, "gold");
  assert.equal(classifyClubTier(7)?.key, "gold");
  assert.equal(classifyClubTier(8)?.key, "vilfredo");
  assert.equal(classifyClubTier(11)?.key, "vilfredo");
  assert.equal(classifyClubTier(12)?.key, "doubleDiamond");
});

test("missing, blank, and non-numeric values do not qualify", () => {
  assert.equal(classifyClubTier(undefined), null);
  assert.equal(classifyClubTier(null), null);
  assert.equal(classifyClubTier(""), null);
  assert.equal(classifyClubTier("not-a-number"), null);
  assert.equal(classifyClubTier(Number.POSITIVE_INFINITY), null);
});

test("lifetime parser accepts finite numeric values and rejects unusable values", () => {
  assert.equal(parseLifetimeSponsorships(18), 18);
  assert.equal(parseLifetimeSponsorships("24"), 24);
  assert.equal(parseLifetimeSponsorships(undefined), null);
  assert.equal(parseLifetimeSponsorships(null), null);
  assert.equal(parseLifetimeSponsorships(""), null);
  assert.equal(parseLifetimeSponsorships("   "), null);
  assert.equal(parseLifetimeSponsorships("not-a-number"), null);
});

test("render-count helper uses the same exclusive partitions", () => {
  assert.deepEqual(
    countClubTierValues([4, 5, 6, 7, 8, 11, 12, 17, 18, 23, 24]),
    {
      silverClubMembers: 2,
      goldClubMembers: 2,
      vilfredoClubMembers: 2,
      doubleDiamondClubMembers: 2,
      tripleDiamondClub: 2,
      fourDiamondsClub: 1,
    },
  );
});

test("new tiers carry exact keys and rendered titles", () => {
  const byKey = new Map(CLUB_TIERS.map((tier) => [tier.key, tier]));
  assert.equal(byKey.get("tripleDiamond")?.slideKey, "slide_20a_triple_diamond_club");
  assert.equal(byKey.get("tripleDiamond")?.renderTitle, "Triple Diamond Club");
  assert.equal(byKey.get("fourDiamonds")?.slideKey, "slide_20b_four_diamonds_club");
  assert.equal(byKey.get("fourDiamonds")?.renderTitle, "Four Diamonds Club");
});


test("each qualifying member contributes once, including Gold, with no cumulative higher-tier counts", () => {
  const values = [null, "", "bad", 3, 4, 5, 6, 7, 8, 11, 12, 17, 18, 23, 24, 100];
  const counts = countClubTierValues(values);
  assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), 12);
  for (const tier of CLUB_TIERS) {
    assert.equal(counts[tier.countKey], 2);
    assert.equal(countClubTierValues([tier.min])[tier.countKey], 1);
    assert.equal(Object.values(countClubTierValues([tier.min])).reduce((a, b) => a + b, 0), 1);
  }
  assert.equal(CLUB_TIERS.find(tier => tier.key === "gold").slideKey, "slide_18b_gold_club");
});
