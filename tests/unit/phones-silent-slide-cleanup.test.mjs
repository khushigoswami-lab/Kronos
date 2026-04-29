// Confirms the slide_02b_phones_silent duplicate removal:
//   - slide_02b_phones_silent is GONE from SLIDE_CATALOG
//   - slide_17c_phones_on_silent (the working variant) still exists
//     with image_slide template
//   - Migration SQL handles the data-carry from 02b → 17c safely
//
// Background: slide_02b used title_only template (won't render images)
// while exposing an image upload field, so admin uploads silently dropped.
// Migration 20260429c migrates and deletes.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MIGRATION_SQL = join(
  __dirname, "..", "..",
  "prisma", "migrations",
  "20260429c_drop_duplicate_phones_silent_slide",
  "migration.sql",
);

test("slide_02b_phones_silent is no longer in SLIDE_CATALOG", () => {
  assert.equal(
    SLIDE_SPEC_MAP.get("slide_02b_phones_silent"), undefined,
    "slide_02b_phones_silent must be removed; the buggy title_only template " +
      "silently drops uploaded images.",
  );
});

test("slide_17c_phones_on_silent (the working variant) still exists with image_slide", () => {
  const spec = SLIDE_SPEC_MAP.get("slide_17c_phones_on_silent");
  assert.ok(spec, "slide_17c_phones_on_silent must remain in SLIDE_CATALOG");
  assert.equal(spec.templateKey, "image_slide");
  assert.equal(spec.type, "DATA_DRIVEN");
});

test("migration deletes slide_02b rows from SlideDefinition", () => {
  const sql = readFileSync(MIGRATION_SQL, "utf-8");
  assert.match(
    sql,
    /DELETE FROM "SlideDefinition" WHERE "slideKey" = 'slide_02b_phones_silent'/,
    "migration must delete slide_02b SlideDefinition rows",
  );
});

test("migration carries image config from slide_02b to slide_17c when 17c is missing", () => {
  const sql = readFileSync(MIGRATION_SQL, "utf-8");
  // Insert path uses src.config->>image
  assert.match(
    sql,
    /INSERT INTO "SlideDefinition"[\s\S]+?'slide_17c_phones_on_silent'[\s\S]+?'image_slide'/,
    "migration must insert slide_17c with image_slide template",
  );
  assert.match(
    sql,
    /src\."config"->>'image'/,
    "migration must carry the image URL from slide_02b's config",
  );
});

test("migration does NOT overwrite an existing slide_17c image", () => {
  const sql = readFileSync(MIGRATION_SQL, "utf-8");
  // The UPDATE branch must include a guard that skips when 17c already
  // has an image (don't clobber a manually-uploaded one).
  assert.match(
    sql,
    /COALESCE\(dst\."config"->>'image', ''\) = ''/,
    "UPDATE must skip when slide_17c already has an image",
  );
});
