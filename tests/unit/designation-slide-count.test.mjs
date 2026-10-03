// Unit tests for computeDesignationSlideCount() — the pure function that,
// given a mapping's templateKey + member/video counts, returns how many
// rendered slides that mapping will produce. Used by slide-numbering and
// slide-health to allocate correct positions.

import { test } from "node:test";
import assert from "node:assert/strict";

import { computeDesignationSlideCount } from "../../src/lib/ppt/designation-slide-count.mjs";
import { buildDesignationSlidesCore } from "../../src/lib/ppt/generators/designation-core.mjs";

// ── multi_person (existing split by maxPerSlide) ────────────────────────────

test("multi_person: 10 members max 8 → 2 slides", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "multi_person", memberCount: 10, maxPerSlide: 8 }),
    2
  );
});

test("multi_person: 15 members max 5 → 3 slides", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "multi_person", memberCount: 15, maxPerSlide: 5 }),
    3
  );
});

test("multi_person: 0 members → 0", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "multi_person", memberCount: 0, maxPerSlide: 8 }),
    0
  );
});

test("multi_person: 1 member → 1", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "multi_person", memberCount: 1, maxPerSlide: 8 }),
    1
  );
});

// ── champions_auto: at most 2 pages ─────────────────────────────────────────

test("champions_auto: 6 members max 6 → 1 slide", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "champions_auto", memberCount: 6, maxPerSlide: 6 }),
    1
  );
});

test("champions_auto: 8 members max 4 → 2 slides", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "champions_auto", memberCount: 8, maxPerSlide: 4 }),
    2
  );
});

test("champions_auto: 20 members max 6 → 4 slides with no silent page cap", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "champions_auto", memberCount: 20, maxPerSlide: 6 }),
    4
  );
});

test("champions_auto: maxSlidePages is advisory and does not remove the fourth page", () => {
  assert.equal(
    computeDesignationSlideCount({
      templateKey: "champions_auto",
      memberCount: 20,
      maxPerSlide: 6,
      maxSlidePages: 3,
    }),
    4
  );
});

test("champions_auto: capacity clamps below one and above six", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "champions_auto", memberCount: 7, maxPerSlide: 0 }),
    7,
  );
  assert.equal(
    computeDesignationSlideCount({ templateKey: "champions_auto", memberCount: 7, maxPerSlide: 99 }),
    2,
  );
});

test("champions_auto designation fallback emits every member despite an advisory page cap", () => {
  const slides = {};
  const members = Array.from({ length: 7 }, (_, index) => ({
    id: `member-${index + 1}`,
    firstName: "Champion",
    lastName: String(index + 1),
  }));

  buildDesignationSlidesCore(
    slides,
    [{
      role: {
        name: "Champions",
        maxPerSlide: 6,
        maxSlidePages: 1,
        slideMappings: [{ slideId: "slide_37_champions", templateKey: "champions_auto" }],
      },
      members,
    }],
    {
      buildSlideData: (_templateKey, pageMembers) => ({ members: pageMembers }),
      resolveUploadPath: (value) => value,
      lookupCatalogTemplateKey: () => undefined,
    },
  );

  assert.deepEqual(Object.keys(slides), ["slide_37_champions", "slide_37_champions__2"]);
  assert.deepEqual(slides.slide_37_champions.members.map((member) => member.id), members.slice(0, 6).map((member) => member.id));
  assert.deepEqual(slides.slide_37_champions__2.members.map((member) => member.id), members.slice(6).map((member) => member.id));
});

test("multi_person: maxSlidePages=2 caps 15/5 from 3 → 2", () => {
  assert.equal(
    computeDesignationSlideCount({
      templateKey: "multi_person",
      memberCount: 15,
      maxPerSlide: 5,
      maxSlidePages: 2,
    }),
    2
  );
});

// ── single-member templates: 1 slide PER designation ────────────────────────

test("single_person: 3 designations → 3 slides", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "single_person", memberCount: 3, maxPerSlide: 8 }),
    3
  );
});

test("presenter_card: 4 designations → 4 slides", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "presenter_card", memberCount: 4, maxPerSlide: 8 }),
    4
  );
});

test("side_by_side: 2 designations → 2 slides", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "side_by_side", memberCount: 2, maxPerSlide: 8 }),
    2
  );
});

test("single_person: 0 designations → 0 slides", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "single_person", memberCount: 0, maxPerSlide: 8 }),
    0
  );
});

test("single_person: 1 designation → 1 slide", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "single_person", memberCount: 1, maxPerSlide: 8 }),
    1
  );
});

// ── sponsor_video_sequence: N + videoCount ──────────────────────────────────

test("sponsor_video_sequence: 6 sponsors 4 with videos → 10 slides", () => {
  assert.equal(
    computeDesignationSlideCount({
      templateKey: "sponsor_video_sequence",
      memberCount: 6,
      videoCount: 4,
      maxPerSlide: 8,
    }),
    10
  );
});

test("sponsor_video_sequence: 3 sponsors 0 with videos → 3 slides", () => {
  assert.equal(
    computeDesignationSlideCount({
      templateKey: "sponsor_video_sequence",
      memberCount: 3,
      videoCount: 0,
      maxPerSlide: 8,
    }),
    3
  );
});

test("sponsor_video_sequence: 0 sponsors → 0 slides", () => {
  assert.equal(
    computeDesignationSlideCount({
      templateKey: "sponsor_video_sequence",
      memberCount: 0,
      videoCount: 0,
      maxPerSlide: 8,
    }),
    0
  );
});

test("sponsor_video_sequence: videoCount missing treated as 0", () => {
  assert.equal(
    computeDesignationSlideCount({
      templateKey: "sponsor_video_sequence",
      memberCount: 5,
      maxPerSlide: 8,
    }),
    5
  );
});

// ── Unknown template falls back to memberCount>0 ? 1 : 0 ─────────────────────
// (kept conservative: we don't want numbering to crash on a new template we
// haven't taught this function about yet)

test("unknown template with >0 members → 1 slide", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "unknown_future", memberCount: 3, maxPerSlide: 8 }),
    1
  );
});

test("unknown template with 0 members → 0 slides", () => {
  assert.equal(
    computeDesignationSlideCount({ templateKey: "unknown_future", memberCount: 0, maxPerSlide: 8 }),
    0
  );
});
