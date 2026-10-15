// Unit tests for buildDesignationSlidesCore() — the pure, DB-free core that
// drives designation-slide generation. The sibling `designation.ts` wraps this
// with prisma I/O. Tests pass in plain JS objects + mock helpers and assert
// the resulting `slides` dictionary structure.
//
// Run with: node --test tests/unit/designation-core.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildDesignationSlidesCore,
  SINGLE_MEMBER_TEMPLATES,
  MULTI_MEMBER_TEMPLATES,
  SPONSOR_SEQUENCE_TEMPLATES,
  isEmptyDesignationSlide,
} from "../../src/lib/ppt/generators/designation-core.mjs";

// ── Fixtures ────────────────────────────────────────────────────────────────

/** Build a minimal member shape matching what the generator consumes. */
function mkMember(first, last, extras = {}) {
  return {
    firstName: first,
    lastName: last,
    status: extras.status,
    company: extras.company || `${first} Co`,
    category: extras.category || "Generic",
    subRoleTitle: extras.subRoleTitle ?? null,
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

/**
 * Default mock of `buildSlideData` — records the arguments so tests can assert
 * N members were passed (one per call when we split, N per call when we don't).
 * For presenter_card / single_person / side_by_side it also surfaces
 * name/company/category/photo so sponsor-sequence assertions pass.
 */
function mockBuildSlideData(template, members, roleName, displayMode) {
  const base = {
    __template: template,
    __roleName: roleName,
    __displayMode: displayMode,
    memberCount: members.length,
    memberNames: members.map((m) => `${m.firstName} ${m.lastName}`),
  };
  // Mirror the shape the real presenter_card case produces, so sponsor-sequence
  // tests can assert the name-card fields on the __unit: "name" output.
  if (template === "presenter_card" && members[0]) {
    const m = members[0];
    return {
      ...base,
      name: `${m.firstName} ${m.lastName}`,
      photo: `/abs${m.profile?.memberPhotoUrl ?? ""}`,
      company: m.profile?.companyName || m.company || "",
      category:
        m.profile?.presentingCategory || m.profile?.bniCategory || m.category || "",
    };
  }
  return base;
}

/** Mock `resolveUploadPath` — passthrough that prefixes with /abs/ to verify we called it. */
function mockResolveUploadPath(url) {
  if (!url) return "";
  return `/abs${url}`;
}

/** Build a role group like what designation.ts assembles from prisma rows. */
function mkGroup({ name, maxPerSlide = 8, maxSlidePages = null, displayMode = "COMPANY_INFO", slideMappings, members }) {
  return {
    role: {
      name,
      maxPerSlide,
      maxSlidePages,
      displayMode,
      slideMappings,
    },
    members,
  };
}

// ── Exported sets ───────────────────────────────────────────────────────────

test("SINGLE_MEMBER_TEMPLATES includes single_person, presenter_card, side_by_side", () => {
  assert.ok(SINGLE_MEMBER_TEMPLATES.has("single_person"));
  assert.ok(SINGLE_MEMBER_TEMPLATES.has("presenter_card"));
  assert.ok(SINGLE_MEMBER_TEMPLATES.has("side_by_side"));
  assert.ok(!SINGLE_MEMBER_TEMPLATES.has("multi_person"));
});

test("MULTI_MEMBER_TEMPLATES includes multi_person", () => {
  assert.ok(MULTI_MEMBER_TEMPLATES.has("multi_person"));
  assert.ok(!MULTI_MEMBER_TEMPLATES.has("single_person"));
});

test("SPONSOR_SEQUENCE_TEMPLATES includes sponsor_video_sequence", () => {
  assert.ok(SPONSOR_SEQUENCE_TEMPLATES.has("sponsor_video_sequence"));
});

// ── Single-member template split ────────────────────────────────────────────

test("single_person with 3 designations → 3 slides, one member per slide", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "Leadership Team",
      slideMappings: [{ slideId: "slide_lt", templateKey: "single_person" }],
      members: [mkMember("Alice", "A"), mkMember("Bob", "B"), mkMember("Carol", "C")],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.ok(slides["slide_lt"], "first slide emitted with original key");
  assert.ok(slides["slide_lt__2"], "second slide emitted with __2 suffix");
  assert.ok(slides["slide_lt__3"], "third slide emitted with __3 suffix");
  assert.equal(Object.keys(slides).length, 3);

  // Each slide got ONE member's data (not the chunk)
  assert.equal(slides["slide_lt"].memberCount, 1);
  assert.equal(slides["slide_lt"].memberNames[0], "Alice A");
  assert.equal(slides["slide_lt__2"].memberCount, 1);
  assert.equal(slides["slide_lt__2"].memberNames[0], "Bob B");
  assert.equal(slides["slide_lt__3"].memberCount, 1);
  assert.equal(slides["slide_lt__3"].memberNames[0], "Carol C");
});

test("presenter_card with 2 designations → 2 slides, one member per slide", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "Weekly Presenter",
      slideMappings: [{ slideId: "slide_presenter", templateKey: "presenter_card" }],
      members: [mkMember("Pat", "P"), mkMember("Quinn", "Q")],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(Object.keys(slides).sort(), ["slide_presenter", "slide_presenter__2"]);
  assert.equal(slides["slide_presenter"].memberCount, 1);
  assert.equal(slides["slide_presenter__2"].memberCount, 1);
});

test("side_by_side with 4 designations → 4 slides, one per slide", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "Side by Side",
      slideMappings: [{ slideId: "slide_sbs", templateKey: "side_by_side" }],
      members: [
        mkMember("A", "1"),
        mkMember("B", "2"),
        mkMember("C", "3"),
        mkMember("D", "4"),
      ],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(
    Object.keys(slides).sort(),
    ["slide_sbs", "slide_sbs__2", "slide_sbs__3", "slide_sbs__4"].sort()
  );
  for (const k of Object.keys(slides)) {
    assert.equal(slides[k].memberCount, 1, `${k} should have 1 member`);
  }
});

test("single_person with exactly 1 designation → 1 slide with that member, no __2 suffix", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "President",
      slideMappings: [{ slideId: "slide_pres", templateKey: "single_person" }],
      members: [mkMember("Pat", "P")],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(Object.keys(slides), ["slide_pres"]);
  assert.equal(slides["slide_pres"].memberCount, 1);
});

test("single_person with 0 designations → 0 slides emitted for that mapping", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "Empty Role",
      slideMappings: [{ slideId: "slide_empty", templateKey: "single_person" }],
      members: [],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(Object.keys(slides), []);
  assert.equal(isEmptyDesignationSlide(slides, "slide_empty"), true);
});

// ── multi_person existing behavior preserved ────────────────────────────────

test("multi_person with 10 members maxPerSlide=8 → chunks per distributeEvenly (full chunks to buildSlideData)", () => {
  const slides = {};
  const members = Array.from({ length: 10 }, (_, i) => mkMember(`M${i}`, "x"));
  const groups = [
    mkGroup({
      name: "Big Committee",
      maxPerSlide: 8,
      slideMappings: [{ slideId: "slide_cmt", templateKey: "multi_person" }],
      members,
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  // 10 across max 8 evenly is [5, 5]
  assert.deepEqual(Object.keys(slides).sort(), ["slide_cmt", "slide_cmt__2"].sort());
  assert.equal(slides["slide_cmt"].memberCount, 5);
  assert.equal(slides["slide_cmt__2"].memberCount, 5);
});

test("multi_person with members within maxPerSlide → single slide, all members", () => {
  const slides = {};
  const members = Array.from({ length: 6 }, (_, i) => mkMember(`M${i}`, "x"));
  const groups = [
    mkGroup({
      name: "LT",
      maxPerSlide: 8,
      slideMappings: [{ slideId: "slide_lt", templateKey: "multi_person" }],
      members,
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(Object.keys(slides), ["slide_lt"]);
  assert.equal(slides["slide_lt"].memberCount, 6);
});

test("champions_auto renders every winner beyond an advisory two-page cap", () => {
  const slides = {};
  const members = Array.from({ length: 20 }, (_, i) => mkMember(`C${i}`, "x"));
  const groups = [
    mkGroup({
      name: "Champion of the Month",
      maxPerSlide: 6,
      maxSlidePages: 2,
      slideMappings: [{ slideId: "slide_37_champions", templateKey: "champions_auto" }],
      members,
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(
    Object.keys(slides).sort(),
    ["slide_37_champions", "slide_37_champions__2", "slide_37_champions__3", "slide_37_champions__4"].sort()
  );
  assert.deepEqual(Object.values(slides).map(slide => slide.memberCount), [5, 5, 5, 5]);
  assert.deepEqual(Object.values(slides).flatMap(slide => slide.memberNames), members.map(member => `${member.firstName} ${member.lastName}`));
});

test("champions_auto splits role members evenly (1-8 members)", () => {
  // Test cases: [totalMembers, maxPerSlide, expectedChunkSizes]
  const cases = [
    [1, 6, [1]],
    [2, 6, [2]],
    [3, 6, [3]],
    [4, 6, [2, 2]],
    [4, 2, [2, 2]],
    [5, 6, [5]],
    [6, 6, [6]],
    [7, 6, [4, 3]],
    [8, 6, [4, 4]],
  ];

  for (const [totalMembers, maxPerSlide, expectedChunks] of cases) {
    const slides = {};
    const members = Array.from({ length: totalMembers }, (_, i) => mkMember(`M${i}`, `Last${i}`));
    const groups = [
      mkGroup({
        name: "Test Role",
        maxPerSlide,
        slideMappings: [{ slideId: "slide_test", templateKey: "champions_auto" }],
        members,
      }),
    ];

    buildDesignationSlidesCore(slides, groups, {
      buildSlideData: mockBuildSlideData,
      resolveUploadPath: mockResolveUploadPath,
      lookupCatalogTemplateKey: () => undefined,
    });

    const chunkSizes = Object.values(slides).map(s => s.memberCount);
    assert.deepEqual(
      chunkSizes,
      expectedChunks,
      `Expected ${totalMembers} members with capacity ${maxPerSlide} to split as ${JSON.stringify(expectedChunks)}, got ${JSON.stringify(chunkSizes)}`
    );
  }
});

test("ordinary multi_person keeps four holders together at capacity six", () => {
  const slides = {};
  const members = Array.from({ length: 4 }, (_, i) => mkMember(`M${i}`, `Last${i}`));
  buildDesignationSlidesCore(slides, [mkGroup({
    name: "Role", maxPerSlide: 6,
    slideMappings: [{ slideId: "four_holders", templateKey: "multi_person" }], members,
  })], {
    buildSlideData: mockBuildSlideData, resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });
  assert.deepEqual(Object.values(slides).map(slide => slide.memberCount), [4]);
  assert.deepEqual(Object.values(slides).flatMap(slide => slide.memberNames), members.map(m => `${m.firstName} ${m.lastName}`));
});

test("ordinary multi_person keeps 4/7/8 holders on one page at capacity eight", () => {
  for (const count of [4, 7, 8]) {
    const slides = {};
    const members = Array.from({ length: count }, (_, index) => mkMember(`M${index}`, "Fixture"));
    buildDesignationSlidesCore(slides, [mkGroup({ name: "Committee", maxPerSlide: 8,
      slideMappings: [{ slideId: "committee", templateKey: "multi_person" }], members,
    })], { buildSlideData: mockBuildSlideData, resolveUploadPath: mockResolveUploadPath,
      lookupCatalogTemplateKey: () => undefined });
    assert.deepEqual(Object.values(slides).map(slide => slide.memberCount), [count]);
    assert.equal(slides.committee._designation_layout_count, undefined);
  }
});

test("mapped roles with zero assignment rows are explicitly empty", () => {
  for (const templateKey of ["single_person", "multi_person", "champions_auto", "sponsor_video_sequence"]) {
    const slides = {};
    buildDesignationSlidesCore(slides, [mkGroup({ name: "Unassigned",
      slideMappings: [{ slideId: "empty_role", templateKey }], members: [],
    })], { buildSlideData: mockBuildSlideData, resolveUploadPath: mockResolveUploadPath,
      lookupCatalogTemplateKey: () => undefined });
    assert.equal(isEmptyDesignationSlide(slides, "empty_role"), true, templateKey);
    assert.equal(isEmptyDesignationSlide({ ...slides }, "empty_role__2"), true, templateKey);
    assert.deepEqual(Object.keys(slides), []);
  }
});

test("ordinary role capacity ten with nineteen holders stays within both renderer limits", () => {
  const slides = {};
  const members = Array.from({ length: 19 }, (_, i) => mkMember(`M${i}`, "Fixture"));
  buildDesignationSlidesCore(slides, [mkGroup({ name: "Large team", maxPerSlide: 10,
    slideMappings: [{ slideId: "large_role", templateKey: "multi_person" }], members,
  })], { buildSlideData: mockBuildSlideData, resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined });
  assert.deepEqual(Object.values(slides).map(slide => slide.memberCount), [7, 6, 6]);
  assert.ok(Object.values(slides).every(slide => slide._designation_layout_count <= 8));
  assert.deepEqual(Object.values(slides).flatMap(slide => slide.memberNames),
    members.map(m => `${m.firstName} ${m.lastName}`));
});

test("champions_auto needs three complete pages for eighteen winners", () => {
  const slides = {};
  const members = Array.from({ length: 18 }, (_, i) => mkMember(`C${i}`, "x"));
  const groups = [
    mkGroup({
      name: "Champion of the Month",
      maxPerSlide: 6,
      maxSlidePages: 3,
      slideMappings: [{ slideId: "slide_37_champions", templateKey: "champions_auto" }],
      members,
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.equal(Object.keys(slides).length, 3);
  assert.ok("slide_37_champions__3" in slides);
  assert.ok(!("slide_37_champions__4" in slides));
});

// ── sponsor_video_sequence ──────────────────────────────────────────────────

test("sponsor_video_sequence: 3 sponsors, 2 with videos → 5 slide units (name+video interleaved)", () => {
  const slides = {};
  const members = [
    mkMember("SponA", "x", { productServiceVideo: "/uploads/videoA.mp4", companyName: "A Inc", presentingCategory: "Finance" }),
    mkMember("SponB", "y", { companyName: "B Ltd", presentingCategory: "Legal" }), // no video
    mkMember("SponC", "z", { productServiceVideo: "/uploads/videoC.mp4", companyName: "C GmbH", presentingCategory: "Tech" }),
  ];
  const groups = [
    mkGroup({
      name: "Silver Sponsors",
      slideMappings: [{ slideId: "slide_49_silver_sponsor_announce", templateKey: "sponsor_video_sequence" }],
      members,
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  const keys = Object.keys(slides).sort();
  assert.equal(keys.length, 5, `expected 5 slide units, got ${keys.length}: ${keys.join(",")}`);

  // Order: A-name (slide_49), A-video (__2), B-name (__3), C-name (__4), C-video (__5)
  const a = slides["slide_49_silver_sponsor_announce"];
  assert.equal(a.__unit, "name");
  assert.equal(a.name, "SponA x");
  assert.equal(a.company, "A Inc");
  assert.equal(a.category, "Finance");
  assert.equal(a.photo, "/abs/uploads/SponA.jpg");

  const av = slides["slide_49_silver_sponsor_announce__2"];
  assert.equal(av.__unit, "video");
  assert.equal(av.video_path, "/abs/uploads/videoA.mp4");

  const b = slides["slide_49_silver_sponsor_announce__3"];
  assert.equal(b.__unit, "name");
  assert.equal(b.name, "SponB y");

  const c = slides["slide_49_silver_sponsor_announce__4"];
  assert.equal(c.__unit, "name");
  assert.equal(c.name, "SponC z");

  const cv = slides["slide_49_silver_sponsor_announce__5"];
  assert.equal(cv.__unit, "video");
  assert.equal(cv.video_path, "/abs/uploads/videoC.mp4");
});

test("sponsor_video_sequence: all sponsors have videos → 2N slide units", () => {
  const slides = {};
  const members = [
    mkMember("A", "a", { productServiceVideo: "/uploads/a.mp4", companyName: "Ac", presentingCategory: "Cat" }),
    mkMember("B", "b", { productServiceVideo: "/uploads/b.mp4", companyName: "Bc", presentingCategory: "Cat" }),
  ];
  const groups = [
    mkGroup({
      name: "Silver Sponsors",
      slideMappings: [{ slideId: "slide_49", templateKey: "sponsor_video_sequence" }],
      members,
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.equal(Object.keys(slides).length, 4);
  assert.equal(slides["slide_49"].__unit, "name");
  assert.equal(slides["slide_49__2"].__unit, "video");
  assert.equal(slides["slide_49__3"].__unit, "name");
  assert.equal(slides["slide_49__4"].__unit, "video");
});

test("sponsor_video_sequence with 0 sponsors → 0 slides emitted", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "Silver Sponsors",
      slideMappings: [{ slideId: "slide_49", templateKey: "sponsor_video_sequence" }],
      members: [],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(Object.keys(slides), []);
  assert.equal(isEmptyDesignationSlide(slides, "slide_49"), true);
});

test("sponsor_video_sequence: falsy video fields (empty string) produce no video unit", () => {
  const slides = {};
  const members = [
    mkMember("A", "a", { productServiceVideo: "", companyName: "Ac", presentingCategory: "Cat" }),
    mkMember("B", "b", { productServiceVideo: null, companyName: "Bc", presentingCategory: "Cat" }),
  ];
  const groups = [
    mkGroup({
      name: "Silver Sponsors",
      slideMappings: [{ slideId: "slide_49", templateKey: "sponsor_video_sequence" }],
      members,
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(Object.keys(slides).sort(), ["slide_49", "slide_49__2"].sort());
  assert.equal(slides["slide_49"].__unit, "name");
  assert.equal(slides["slide_49__2"].__unit, "name");
});

// ── autoFilledRoles return ──────────────────────────────────────────────────

test("returns names of roles whose role has at least one slideMapping", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "President",
      slideMappings: [{ slideId: "slide_pres", templateKey: "single_person" }],
      members: [mkMember("Pat", "P")],
    }),
    mkGroup({
      name: "UnmappedRole",
      slideMappings: [],
      members: [mkMember("X", "Y")],
    }),
  ];

  const autoFilled = buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.deepEqual(autoFilled, ["President"]);
});

// ── Missing templateKey: fall back to catalog; if neither, skip ─────────────

test("mapping without templateKey falls back to catalog lookup", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "President",
      slideMappings: [{ slideId: "slide_pres", templateKey: null }],
      members: [mkMember("Pat", "P")],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: (slideId) => (slideId === "slide_pres" ? "single_person" : undefined),
  });

  assert.deepEqual(Object.keys(slides), ["slide_pres"]);
  assert.equal(slides["slide_pres"].__template, "single_person");
});

test("mapping with no templateKey and no catalog entry → skipped silently (no slide emitted)", () => {
  const slides = {};
  const groups = [
    mkGroup({
      name: "Mystery",
      slideMappings: [{ slideId: "slide_unknown", templateKey: null }],
      members: [mkMember("X", "Y")],
    }),
  ];

  // Suppress expected warning noise during this assertion
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    buildDesignationSlidesCore(slides, groups, {
      buildSlideData: mockBuildSlideData,
      resolveUploadPath: mockResolveUploadPath,
      lookupCatalogTemplateKey: () => undefined,
    });
  } finally {
    console.warn = originalWarn;
  }

  assert.deepEqual(slides, {});
});

test("every emitted slide carries _template_key matching the mapping's templateKey", () => {
  const slides = {};
  const groups = [
    // single-member template → 3 slides all tagged single_person
    mkGroup({ name: "r1",
      displayMode: "COMPANY_INFO",
      maxPerSlide: 8,
      slideMappings: [{ slideId: "s_single", templateKey: "single_person" }],
      members: [mkMember("A", "A"), mkMember("B", "B"), mkMember("C", "C")],
    }),
    // multi_person single-chunk → 1 slide tagged multi_person
    mkGroup({ name: "r2", 
      displayMode: "COMPANY_INFO",
      maxPerSlide: 8,
      slideMappings: [{ slideId: "s_multi", templateKey: "multi_person" }],
      members: [mkMember("D", "D"), mkMember("E", "E")],
    }),
    // multi_person overflow → 2 chunks, both tagged multi_person
    mkGroup({ name: "r3", 
      displayMode: "COMPANY_INFO",
      maxPerSlide: 2,
      slideMappings: [{ slideId: "s_multi_overflow", templateKey: "multi_person" }],
      members: [mkMember("F", "F"), mkMember("G", "G"), mkMember("H", "H")],
    }),
    // sponsor_video_sequence → each unit tagged sponsor_video_sequence
    mkGroup({ name: "r4", 
      displayMode: "COMPANY_INFO",
      maxPerSlide: 8,
      slideMappings: [{ slideId: "s_sponsor", templateKey: "sponsor_video_sequence" }],
      members: [mkMember("I", "I", { productServiceVideo: "/uploads/v.mp4" })],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  assert.equal(slides.s_single._template_key, "single_person");
  assert.equal(slides.s_single__2._template_key, "single_person");
  assert.equal(slides.s_single__3._template_key, "single_person");
  assert.equal(slides.s_multi._template_key, "multi_person");
  assert.equal(slides.s_multi_overflow._template_key, "multi_person");
  assert.equal(slides.s_multi_overflow__2._template_key, "multi_person");
  assert.equal(slides.s_sponsor._template_key, "sponsor_video_sequence");
  assert.equal(slides.s_sponsor.__unit, "name");
  assert.equal(slides.s_sponsor__2._template_key, "sponsor_video_sequence");
  assert.equal(slides.s_sponsor__2.__unit, "video");
});

test("K3.2 SC1: an inactive role holder never appears on a role slide or a sponsor slide", () => {
  const slides = {};
  const activeMember = mkMember("Active", "Person", { status: "ACTIVE" });
  const inactiveMember = mkMember("Inactive", "Departed", { status: "INACTIVE" });

  const groups = [
    mkGroup({
      name: "Single Role",
      displayMode: "COMPANY_INFO",
      maxPerSlide: 1,
      slideMappings: [{ slideId: "s_single_active", templateKey: "single_person" }],
      members: [inactiveMember, activeMember],
    }),
    mkGroup({
      name: "Multi Role",
      displayMode: "COMPANY_INFO",
      maxPerSlide: 8,
      slideMappings: [{ slideId: "s_multi_active", templateKey: "multi_person" }],
      members: [activeMember, inactiveMember],
    }),
    mkGroup({
      name: "Sponsor Role",
      displayMode: "COMPANY_INFO",
      maxPerSlide: 8,
      slideMappings: [{ slideId: "s_sponsor_active", templateKey: "sponsor_video_sequence" }],
      members: [inactiveMember, activeMember],
    }),
  ];

  buildDesignationSlidesCore(slides, groups, {
    buildSlideData: mockBuildSlideData,
    resolveUploadPath: mockResolveUploadPath,
    lookupCatalogTemplateKey: () => undefined,
  });

  // Single-member slide: only 1 slide emitted for the 1 active member (no __2)
  assert.ok(slides.s_single_active);
  assert.equal(slides.s_single_active__2, undefined);
  assert.deepEqual(slides.s_single_active.memberNames, ["Active Person"]);

  // Multi-member slide: only active member in memberNames
  assert.ok(slides.s_multi_active);
  assert.deepEqual(slides.s_multi_active.memberNames, ["Active Person"]);

  // Sponsor slide: only active member unit emitted
  assert.ok(slides.s_sponsor_active);
  assert.equal(slides.s_sponsor_active.name, "Active Person");
  assert.equal(slides.s_sponsor_active__2, undefined);
});

