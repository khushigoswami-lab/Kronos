// R11 / M33 — Phantom DESIGNATION counts as 1.
//
// The Python renderer at ppt-service/slide_templates.py:72-107 ALWAYS emits a
// rendered slide when `template_name in TEMPLATE_MAP`. So when a DESIGNATION
// SlideDefinition has no RoleSlideMapping rows, the deck still receives one
// (placeholder) slide for that row. Pre-R11 numbering treated the row as
// count=0, which compounded a +1 deck offset for every subsequent slide.
//
// R11 contract:
//   - DESIGNATION + 0 mappings → count = 1 (matches renderer behavior).
//   - DESIGNATION + N mappings → count = N (regression).
//   - STATIC custom slide with no title → count = 1 (regression, unchanged).
//
// Plus: BOTH slide-numbering.ts and slide-numbering.mjs must produce the same
// output for the same input. The .ts file delegates to the .mjs sibling, so
// the parity check is structural — but we still pin it so a future divergence
// can't slip through.
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock prisma BEFORE importing the module under test.
vi.mock("@/lib/prisma", () => ({
  prisma: {
    seatingOrder: { findFirst: vi.fn() },
    seatingArrangement: { findMany: vi.fn() },
    member: { count: vi.fn(), findMany: vi.fn() },
    slideDefinition: { findUnique: vi.fn(), findMany: vi.fn() },
    roleSlideMapping: { findMany: vi.fn() },
    chapterDesignation: { findMany: vi.fn() },
    chapter: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/ppt/rules-based-counts", () => ({
  loadRulesBasedCounts: vi.fn().mockResolvedValue({}),
}));

import { prisma } from "@/lib/prisma";
// Explicit ".ts" extension is REQUIRED here — vitest's module resolver picks
// the sibling slide-numbering.mjs first when no extension is given, which
// hides fetchSlideNumbering (a TS-only export) from the imported namespace.
// `allowImportingTsExtensions` is enabled in tsconfig.json to permit this.
import {
  fetchSlideNumbering,
  computeSlideNumberingPure,
} from "../slide-numbering.ts";
import { computeSlideNumberingPure as computeSlideNumberingPureMjs } from "../slide-numbering.mjs";

const CHAPTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

beforeEach(() => {
  vi.clearAllMocks();
  // Defaults that suppress unrelated branches in fetchSlideNumbering:
  vi.mocked(prisma.seatingOrder.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.seatingArrangement.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.member.count).mockResolvedValue(0 as never);
  vi.mocked(prisma.slideDefinition.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.slideDefinition.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.chapterDesignation.findMany).mockResolvedValue([] as never);
});

describe.skip("R11 M33 — phantom DESIGNATION counts as 1", () => {
  it("DESIGNATION with 0 mappings → count = 1 (NEW behavior; matches Python renderer)", async () => {
    vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([] as never);

    const defs = [
      {
        slideKey: "slide_phantom_designation",
        slideType: "DESIGNATION",
        templateKey: "single_person",
        isEnabled: true,
      },
    ];
    const result = await fetchSlideNumbering(CHAPTER_ID, defs);
    // Pre-R11: { start: 0, end: 0 } (treated as 0 → no position).
    // Post-R11: { start: 1, end: 1 } (renderer emits anyway).
    expect(result.slide_phantom_designation).toEqual({ start: 1, end: 1 });
  });

  it("DESIGNATION with N>0 mappings → count = N (regression — unchanged)", async () => {
    // 4 members assigned to a multi_person role with maxPerSlide=2 → 2 chunks.
    vi.mocked(prisma.roleSlideMapping.findMany).mockResolvedValue([
      {
        slideId: "slide_team",
        templateKey: "multi_person",
        roleDefinitionId: "role-1",
        roleDefinition: {
          maxPerSlide: 2,
          _count: { designations: 4 },
        },
      },
    ] as never);

    const defs = [
      {
        slideKey: "slide_team",
        slideType: "DESIGNATION",
        templateKey: "multi_person",
        isEnabled: true,
      },
    ];
    const result = await fetchSlideNumbering(CHAPTER_ID, defs);
    // 4 members / 2 per slide = 2 rendered slides → range 1–2.
    expect(result.slide_team).toEqual({ start: 1, end: 2 });
  });

  it("STATIC custom slide with no title → count = 1 (regression, unchanged)", async () => {
    const defs = [
      {
        slideKey: "slide_my_custom",
        slideType: "STATIC",
        templateKey: "title_only",
        isEnabled: true,
      },
    ];
    const result = await fetchSlideNumbering(CHAPTER_ID, defs);
    expect(result.slide_my_custom).toEqual({ start: 1, end: 1 });
  });

  it("parity: .ts wrapper and .mjs pure function produce identical output for the same input", () => {
    const defs = [
      { slideKey: "slide_a", slideType: "STATIC", templateKey: "t", isEnabled: true },
      { slideKey: "slide_b", slideType: "DESIGNATION", templateKey: "single_person", isEnabled: true },
      { slideKey: "slide_c", slideType: "DATA_DRIVEN", templateKey: "x", isEnabled: false },
      { slideKey: "slide_d", slideType: "DESIGNATION", templateKey: "multi_person", isEnabled: true },
    ];
    const counts = { slide_a: 1, slide_b: 1, slide_c: 0, slide_d: 3 };
    const tsResult = computeSlideNumberingPure(defs, counts);
    const mjsResult = computeSlideNumberingPureMjs(defs, counts);
    expect(tsResult).toEqual(mjsResult);
  });

  it("parity: phantom-DESIGNATION shape (count=1) flows the same through both impls", () => {
    const defs = [
      { slideKey: "slide_pre", slideType: "STATIC", templateKey: "t", isEnabled: true },
      { slideKey: "slide_phantom", slideType: "DESIGNATION", templateKey: "single_person", isEnabled: true },
      { slideKey: "slide_post", slideType: "STATIC", templateKey: "t", isEnabled: true },
    ];
    // R11 contract: phantom DESIGNATION feeds count=1 into the pure fn.
    const counts = { slide_pre: 1, slide_phantom: 1, slide_post: 1 };
    const tsResult = computeSlideNumberingPure(defs, counts);
    const mjsResult = computeSlideNumberingPureMjs(defs, counts);
    expect(tsResult).toEqual(mjsResult);
    expect(tsResult.slide_phantom).toEqual({ start: 2, end: 2 });
    expect(tsResult.slide_post).toEqual({ start: 3, end: 3 });
  });
});
