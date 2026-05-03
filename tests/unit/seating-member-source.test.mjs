import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..", "..");

const rulesBasedSrc = readFileSync(join(root, "src/lib/ppt/generators/rules-based.ts"), "utf-8");
const routeSrc = readFileSync(join(root, "src/app/api/ppt/auto-generate/route.ts"), "utf-8");
const seatingMembersSrc = readFileSync(join(root, "src/lib/ppt/seating-members.ts"), "utf-8");
const slideNumberingSrc = readFileSync(join(root, "src/lib/ppt/slide-numbering.ts"), "utf-8");

test("rules-based.ts imports loadPublishedSeatingMembers", () => {
  assert.ok(rulesBasedSrc.includes("loadPublishedSeatingMembers"), "rules-based.ts must import loadPublishedSeatingMembers");
});

test("auto-generate/route.ts imports loadPublishedSeatingMembers", () => {
  assert.ok(routeSrc.includes("loadPublishedSeatingMembers"), "route.ts must import loadPublishedSeatingMembers");
});

test("legacy seatingArrangement.findMany removed from rules-based.ts", () => {
  assert.ok(!rulesBasedSrc.includes("seatingArrangement.findMany"), "rules-based.ts must not use legacy seatingArrangement.findMany");
});

test("legacy seatingArrangement.findMany removed from auto-generate route", () => {
  assert.ok(!routeSrc.includes("seatingArrangement.findMany"), "route.ts must not use legacy seatingArrangement.findMany");
});

test("seating-members.ts queries SeatingOrder with PUBLISHED status", () => {
  assert.ok(seatingMembersSrc.includes('"PUBLISHED"'), "seating-members.ts must query for PUBLISHED status");
});

test("seating-members.ts orders by seatNumber", () => {
  assert.ok(seatingMembersSrc.includes("seatNumber"), "seating-members.ts must order by seatNumber");
});

test("seating-members.ts selects photo crop fields from profile", () => {
  assert.ok(seatingMembersSrc.includes("photoCropX"), "SEATING_MEMBER_SELECT must include photoCropX");
  assert.ok(seatingMembersSrc.includes("photoCropY"), "SEATING_MEMBER_SELECT must include photoCropY");
  assert.ok(seatingMembersSrc.includes("photoCropZoom"), "SEATING_MEMBER_SELECT must include photoCropZoom");
});

test("slide-numbering.ts filters empty seats in assignment count", () => {
  assert.ok(
    slideNumberingSrc.includes('memberId: { not: null }'),
    "slide-numbering.ts must filter out empty seats (memberId: { not: null }) when counting seating assignments"
  );
});
