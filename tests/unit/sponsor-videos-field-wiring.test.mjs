// Pins the slide-manager wiring for the new "sponsor_videos" field type:
//   - PythonFieldDef.type union includes "sponsor_videos"
//   - The 3 silver sponsor slides in meeting_config.py expose the field
//   - useSlideSchemas type union includes "sponsor_videos"
//
// Run with: node --test tests/unit/sponsor-videos-field-wiring.test.mjs

import ts from "typescript";
import { SLIDE_SPEC_MAP } from "../../src/lib/ppt-slides.ts";
import * as designationCore from "../../src/lib/ppt/generators/designation-core.mjs";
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

test("auto-generate uses the shared merge and its actual payload excludes sponsor inputs while retaining generated people", () => {
  const route = readFileSync(join(REPO, "src/app/api/ppt/auto-generate/route.ts"), "utf8");
  assert.match(
    route, /\bapplyGeneratedSlideDefinitionConfig\s*\(\s*slides\s*,/,
    "auto-generate must use the shared config merge; definitions may be filtered to selected roots",
  );
  const source = readFileSync(join(REPO, "src/lib/ppt/build-chapter-generated-slides.ts"), "utf8");
  const exports = {};
  const forbiddenIo = new Proxy({}, { get() { throw Error("config merge attempted I/O"); } });
  new Function("require", "exports", ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)((name) => {
    if (name === "@/lib/ppt-slides") return { SLIDE_SPEC_MAP };
    if (name === "./generators/designation-core.mjs") return designationCore;
    if (name === "@/lib/central-stats") {
      const isStatsSlideKey = (key) => /^slide_(28_global|29_india)_stats(?:(?:__\d+)|(?:__clone_\d+))*$/.test(key);
      return {
        CANONICAL_GLOBAL_STATS: [],
        CANONICAL_INDIA_STATS: [],
        isStatsSlideKey,
        hasStatsCards: (slideKey, config) => isStatsSlideKey(slideKey) && config !== null && typeof config === "object" && !Array.isArray(config) && Object.hasOwn(config, "_cards"),
        resolveEffectiveStatsSlideConfig: (_k, cfg) => cfg ?? {},
      };
    }
    if (["@/lib/prisma", "@/lib/ppt", "@/lib/ppt/seating-members"].includes(name)) return forbiddenIo;
    throw Error("Unexpected config dependency");
  }, exports);
  const key = "slide_07_silver_sponsors";
  assert.equal(SLIDE_SPEC_MAP.get(key).type, "DESIGNATION");
  const slides = {
    [key]: { members: [{ name: "First real sponsor" }], video_path: "/resolved/first.mp4" },
    [key + "__2"]: { members: [{ name: "Second real sponsor" }], video_path: "/resolved/second.mp4" },
  };
  const config = { sponsor_videos: { first: "/private/input.mp4" }, members: [{ name: "Stale saved sponsor" }], title: "Sponsors", accent: "#123456" };
  const before = structuredClone(config);
  exports.applyGeneratedSlideDefinitionConfig(slides, [{ slideKey: key, config }]);
  assert.deepEqual(slides, {
    [key]: { members: [{ name: "First real sponsor" }], video_path: "/resolved/first.mp4", title: "Sponsors", accent: "#123456" },
    [key + "__2"]: { members: [{ name: "Second real sponsor" }], video_path: "/resolved/second.mp4", title: "Sponsors", accent: "#123456" },
  });
  assert.deepEqual(config, before, "saved config must remain unchanged");
});
