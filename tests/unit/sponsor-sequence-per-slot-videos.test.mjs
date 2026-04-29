// Tests for the per-slot sponsor-video override added by Item 2.
//
// Background: C13 in MR !70 wired sponsor_video_sequence to interleave a
// name unit + an optional video unit per sponsor, with the video URL coming
// from MemberProfile.productServiceVideo. The user pointed out that the
// product/service video is the WRONG source for sponsor slot videos —
// sponsor videos should be uploaded per slide, not per member profile.
//
// This MR adds a per-slot video map at SlideDefinition.config.sponsor_videos
// keyed by memberId. The generator now reads:
//   1. SlideDefinition.config.sponsor_videos[member.id] — per-slot upload
//   2. member.profile.productServiceVideo — fallback
//   3. neither — skip the video unit

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDesignationSlidesCore } from "../../src/lib/ppt/generators/designation-core.mjs";

function mkMember(id, first, last, extras = {}) {
  return {
    id,
    firstName: first,
    lastName: last,
    company: extras.company || `${first} Co`,
    category: extras.category || "Generic",
    subRoleTitle: null,
    profile: {
      memberPhotoUrl: extras.photoUrl ?? `/uploads/${first}.jpg`,
      companyName: extras.companyName ?? null,
      presentingCategory: extras.presentingCategory ?? null,
      bniCategory: extras.bniCategory ?? null,
      productServiceVideo: extras.productServiceVideo ?? null,
      displayFirstName: null,
      displayLastName: null,
    },
  };
}

function mockBuildSlideData(template, members, roleName) {
  const m = members[0];
  return {
    __template: template,
    __roleName: roleName,
    name: `${m.firstName} ${m.lastName}`,
  };
}

function mockResolveUploadPath(url) {
  if (!url) return "";
  if (url.startsWith("/uploads/")) return `/abs${url}`;
  return url;
}

function mkGroup({ name, slideId, members }) {
  return {
    role: {
      name,
      maxPerSlide: 8,
      displayMode: "COMPANY_INFO",
      slideMappings: [{ slideId, templateKey: "sponsor_video_sequence" }],
    },
    members,
  };
}

// ────────────────────────────────────────────────────────────────────────

test("per-slot video URL takes priority over MemberProfile.productServiceVideo", () => {
  const slides = {};
  const members = [
    mkMember("alice-id", "Alice", "A", { productServiceVideo: "/uploads/profile-alice.mp4" }),
  ];
  const groups = [mkGroup({ name: "Silver Sponsors 1", slideId: "slide_07", members })];

  // Slot config: per-slot video uploaded for Alice via /slide-manager
  const slideConfig = {
    sponsor_videos: { "alice-id": "/uploads/slot-alice.mp4" },
  };

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
    getSlideConfig: (slideId) => (slideId === "slide_07" ? slideConfig : undefined),
  });

  assert.equal(slides["slide_07"].__unit, "name");
  assert.equal(slides["slide_07__2"].__unit, "video");
  assert.equal(
    slides["slide_07__2"].video_path,
    "/abs/uploads/slot-alice.mp4",
    "per-slot upload must win over the profile video",
  );
});

test("falls back to profile video when no per-slot upload exists for that memberId", () => {
  const slides = {};
  const members = [
    mkMember("alice-id", "Alice", "A", { productServiceVideo: "/uploads/profile-alice.mp4" }),
    mkMember("bob-id",   "Bob",   "B"),
  ];
  const groups = [mkGroup({ name: "Silver Sponsors 1", slideId: "slide_07", members })];

  // Slot config: only Bob has a per-slot upload
  const slideConfig = {
    sponsor_videos: { "bob-id": "/uploads/slot-bob.mp4" },
  };

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
    getSlideConfig: () => slideConfig,
  });

  // Order: alice name, alice video (from profile), bob name, bob video (from slot)
  assert.equal(slides["slide_07"].name, "Alice A");
  assert.equal(slides["slide_07__2"].__unit, "video");
  assert.equal(slides["slide_07__2"].video_path, "/abs/uploads/profile-alice.mp4");
  assert.equal(slides["slide_07__3"].name, "Bob B");
  assert.equal(slides["slide_07__4"].__unit, "video");
  assert.equal(slides["slide_07__4"].video_path, "/abs/uploads/slot-bob.mp4");
});

test("no per-slot upload AND no profile video → no video unit emitted (graceful skip)", () => {
  const slides = {};
  const members = [
    mkMember("alice-id", "Alice", "A"),
    mkMember("bob-id",   "Bob",   "B"),
  ];
  const groups = [mkGroup({ name: "Silver Sponsors 1", slideId: "slide_07", members })];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
    getSlideConfig: () => ({ sponsor_videos: {} }),
  });

  assert.deepEqual(Object.keys(slides).sort(), [
    "slide_07",
    "slide_07__2",
  ]);
  assert.equal(slides["slide_07"].name, "Alice A");
  assert.equal(slides["slide_07__2"].name, "Bob B");
});

test("getSlideConfig undefined / not provided → falls back to profile video (legacy behavior)", () => {
  const slides = {};
  const members = [
    mkMember("alice-id", "Alice", "A", { productServiceVideo: "/uploads/profile-alice.mp4" }),
  ];
  const groups = [mkGroup({ name: "Silver Sponsors 1", slideId: "slide_07", members })];

  // No getSlideConfig in deps — simulates a caller that hasn't been updated.
  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.equal(slides["slide_07__2"].video_path, "/abs/uploads/profile-alice.mp4");
});

test("empty per-slot value (\"\") falls through to profile video", () => {
  const slides = {};
  const members = [
    mkMember("alice-id", "Alice", "A", { productServiceVideo: "/uploads/profile-alice.mp4" }),
  ];
  const groups = [mkGroup({ name: "Silver Sponsors 1", slideId: "slide_07", members })];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
    getSlideConfig: () => ({ sponsor_videos: { "alice-id": "" } }),
  });

  assert.equal(
    slides["slide_07__2"].video_path,
    "/abs/uploads/profile-alice.mp4",
    "empty string in the slot map should be treated as 'no per-slot upload'",
  );
});

test("malformed slideConfig (sponsor_videos is array, not object) → falls through safely", () => {
  const slides = {};
  const members = [
    mkMember("alice-id", "Alice", "A", { productServiceVideo: "/uploads/profile-alice.mp4" }),
  ];
  const groups = [mkGroup({ name: "Silver Sponsors 1", slideId: "slide_07", members })];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
    // sponsor_videos shaped wrong — defensive: treat as missing
    getSlideConfig: () => ({ sponsor_videos: ["/uploads/wrong.mp4"] }),
  });

  assert.equal(slides["slide_07__2"].video_path, "/abs/uploads/profile-alice.mp4");
});
