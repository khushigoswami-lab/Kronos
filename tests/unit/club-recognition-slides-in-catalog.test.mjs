// Pins the existence + shape of the 3 Club Recognition slides in
// SLIDE_CATALOG. The 2026-04-28 prod incident was caused by these slides
// being absent from the SlideDefinition table — the migration
// 20260429b_seed_club_recognition_slides codifies the seed.
//
// This test only asserts the catalog wiring (which the migration depends
// on); the migration itself is verified by reading the SQL file.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

const CLUB_SLIDES = [
  "slide_18_silver_club",
  "slide_19_vilfredo_club",
  "slide_20_double_diamond_club",
];

for (const slideKey of CLUB_SLIDES) {
  test(`${slideKey} exists in SLIDE_CATALOG as RULES_BASED + multi_person`, () => {
    const spec = SLIDE_SPEC_MAP.get(slideKey);
    assert.ok(spec, `${slideKey} must exist in SLIDE_CATALOG`);
    assert.equal(spec.type, "RULES_BASED");
    assert.equal(spec.templateKey, "multi_person");
    assert.equal(spec.section, "Clubs & Recognition");
  });
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATION_SQL = join(
  __dirname, "..", "..",
  "prisma", "migrations",
  "20260429b_seed_club_recognition_slides", "migration.sql",
);

test("migration 20260429b_seed_club_recognition_slides inserts all 3 club slides for every chapter", () => {
  const sql = readFileSync(MIGRATION_SQL, "utf-8");
  for (const slideKey of CLUB_SLIDES) {
    assert.match(
      sql, new RegExp(slideKey),
      `migration must INSERT ${slideKey}`,
    );
  }
  assert.match(
    sql, /ON CONFLICT \("chapterId", "slideKey"\) DO NOTHING/,
    "migration must be idempotent (ON CONFLICT DO NOTHING)",
  );
  assert.match(
    sql, /'RULES_BASED'::"SlideType"/,
    "club slides must be inserted with slideType=RULES_BASED",
  );
  assert.match(
    sql, /'multi_person'/,
    "club slides must use templateKey=multi_person",
  );
});
