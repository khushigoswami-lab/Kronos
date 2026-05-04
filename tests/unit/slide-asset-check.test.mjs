// Unit tests for slideHasMissingRequiredAsset() — the pure helper that
// identifies DATA_DRIVEN slides whose template needs an uploaded asset
// (image or video) before they can render meaningfully.
//
// Why this exists (M12 / C25, C26):
//   - slide_17c_phones_on_silent uses templateKey=image_slide and is
//     enabled by default. If admin enables the slide via /slide-manager
//     but never uploads an image, the Python build_image_slide function
//     (full_slide=true branch) emits a slide with 0 shapes — a totally
//     blank slide with nothing on it. Same goes for the silver-sponsor
//     A-F video slides (templateKey=video) when admin hasn't uploaded
//     a video to those rows.
//
// Fix shape: the auto-generate route uses this helper to flip such slides
// to disabled in the `enabled` dict shipped to the Python service, so the
// rendered deck doesn't contain blank/black filler. Slide-numbering can
// also consult this to compute count=0 → range {0,0} → "—" in the UI.
//
// Run with: node --test tests/unit/slide-asset-check.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import { slideHasMissingRequiredAsset } from "../../src/lib/ppt/slide-asset-check.mjs";

test("image_slide with non-empty image → has asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset("slide_17c_phones_on_silent", "image_slide", {
      image: "/uploads/slide-content/abc/def.jpg",
      full_slide: "true",
    }),
    false
  );
});

test("image_slide with empty image string → missing asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset("slide_17c_phones_on_silent", "image_slide", {
      image: "",
      full_slide: "true",
    }),
    true
  );
});

test("image_slide with no image key at all → missing asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset("slide_17c_phones_on_silent", "image_slide", {
      title: "",
      full_slide: "true",
    }),
    true
  );
});

test("image_slide with whitespace-only image → missing asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset("slide_17c_phones_on_silent", "image_slide", {
      image: "   ",
    }),
    true
  );
});

test("image_slide accepts `photo` as fallback field name (parity with Python)", () => {
  // build_image_slide reads either image OR photo (see templates_misc.py)
  assert.equal(
    slideHasMissingRequiredAsset("slide_misc_card", "image_slide", {
      photo: "/uploads/slide-content/abc/def.jpg",
    }),
    false
  );
});

test("image_slide with null/empty config → missing asset", () => {
  assert.equal(slideHasMissingRequiredAsset("slide_misc", "image_slide", null), true);
  assert.equal(slideHasMissingRequiredAsset("slide_misc", "image_slide", {}), true);
  assert.equal(slideHasMissingRequiredAsset("slide_misc", "image_slide", undefined), true);
});

test("video template with non-empty video_path → has asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset("slide_05b_title_sponsor_video", "video", {
      video_path: "/uploads/slide-content/abc/def.mp4",
    }),
    false
  );
});

test("video template with empty config → missing asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset("slide_07a_silver_sponsor_a_video", "video", {}),
    true
  );
});

test("video template with empty video_path string → missing asset", () => {
  assert.equal(
    slideHasMissingRequiredAsset("slide_07a_silver_sponsor_a_video", "video", {
      video_path: "",
    }),
    true
  );
});

test("national anthem video slide is exempt — has a baked-in title and known fallback", () => {
  // slide_02_national_anthem uses templateKey=video but always has a title
  // that the inset variant of build_video_slide renders meaningfully even
  // without a video. Treat the absence of a video as OK: skipping this would
  // surprise users who have always seen the title-bar form. Limit the skip
  // logic to sponsor video slides only.
  assert.equal(
    slideHasMissingRequiredAsset("slide_02_national_anthem", "video", {}),
    false
  );
});

test("non-image_slide / non-video templates always pass", () => {
  // multi_person, single_person, presenter_card etc. handle missing data
  // by rendering placeholder rows ("No Photo") that are still meaningful.
  assert.equal(slideHasMissingRequiredAsset("slide_18", "multi_person", {}), false);
  assert.equal(slideHasMissingRequiredAsset("slide_07a", "presenter_card", {}), false);
  assert.equal(slideHasMissingRequiredAsset("slide_01_welcome", "welcome", {}), false);
});

test("unknown template key → does not flag (default to render)", () => {
  // Defensive: don't accidentally hide slides for templates we haven't
  // taught this helper about.
  assert.equal(
    slideHasMissingRequiredAsset("slide_99_custom", "some_new_template", {}),
    false
  );
});
