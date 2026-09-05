// Pins the slide-manager wiring for the new "sponsor_videos" field type:
//   - PythonFieldDef.type union includes "sponsor_videos"
//   - The 3 silver sponsor slides in meeting_config.py expose the field
//   - useSlideSchemas type union includes "sponsor_videos"
//
// Run with: node --test tests/unit/sponsor-videos-field-wiring.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = join(__dirname, "..", "..");

test("PythonFieldDef.type union (slide-schemas.ts) includes 'sponsor_videos'", () => {
  const src = readFileSync(join(REPO, "src/lib/ppt/slide-schemas.ts"), "utf-8");
  assert.match(
    src,
    /\|\s*"sponsor_videos"/,
    "PythonFieldDef.type must accept sponsor_videos so the slide-manager schema renders the field",
  );
});

test("useSlideSchemas hook type union includes 'sponsor_videos'", () => {
  const src = readFileSync(join(REPO, "src/hooks/useSlideSchemas.ts"), "utf-8");
  assert.match(src, /\|\s*"sponsor_videos"/);
});

test("DynamicField dispatcher (fields/index.tsx) routes 'sponsor_videos' to SponsorVideosField", () => {
  const src = readFileSync(
    join(REPO, "src/app/(dashboard)/[chapterSlug]/slide-manager/fields/index.tsx"),
    "utf-8",
  );
  assert.match(src, /case "sponsor_videos"/);
  assert.match(src, /<SponsorVideosField/);
});

test("meeting_config.py exposes sponsor_videos field on all 3 silver sponsor slides", () => {
  const src = readFileSync(
    join(REPO, "ppt-service/meeting_config.py"),
    "utf-8",
  );
  // Each silver sponsor slide entry must contain a sponsor_videos field.
  for (const slideId of [
    "slide_07_silver_sponsors",
    "slide_49_silver_sponsor_announce",
    "slide_49b_silver_sponsor_video",
  ]) {
    const idx = src.indexOf(slideId);
    assert.ok(idx >= 0, `${slideId} must exist in meeting_config.py`);
    // Find the closing `},` of this slide's entry — sponsor_videos must
    // appear before that. Conservative: scan the next 1500 chars.
    const window = src.slice(idx, idx + 1500);
    assert.match(
      window, /"sponsor_videos"/,
      `${slideId} must declare a sponsor_videos field so slide-manager shows the per-sponsor uploads`,
    );
  }
});

test("auto-generate route strips sponsor_videos from the config-merge for DESIGNATION slides", () => {
  const src = readFileSync(
    join(REPO, "src/app/api/ppt/auto-generate/route.ts"),
    "utf-8",
  );
  assert.match(
    src, /GENERATOR_CONSUMED_CONFIG_KEYS/,
    "auto-generate must filter generator-consumed config keys (sponsor_videos) before merging into the python payload",
  );
  assert.match(src, /"sponsor_videos"/);
});
