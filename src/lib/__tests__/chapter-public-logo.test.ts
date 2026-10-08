import { beforeEach, describe, expect, it, vi } from "vitest";

const { chapterThemeFindUnique, layoutAssetFindFirst } = vi.hoisted(() => ({
  chapterThemeFindUnique: vi.fn(),
  layoutAssetFindFirst: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterTheme: { findUnique: chapterThemeFindUnique },
    layoutAsset: { findFirst: layoutAssetFindFirst },
  },
}));

import {
  isKronosPublicLogoChapter,
  isKronosReferenceChapter,
  KRONOS_PUBLIC_LOGO_PATH,
  resolveChapterPublicLogoUrl,
} from "../chapter-public-logo";

beforeEach(() => {
  vi.clearAllMocks();
  chapterThemeFindUnique.mockResolvedValue(null);
  layoutAssetFindFirst.mockResolvedValue(null);
});

describe("isKronosPublicLogoChapter", () => {
  it("is true for the Kronos chapter slugs (case-insensitive)", () => {
    expect(isKronosPublicLogoChapter("kronos")).toBe(true);
    expect(isKronosPublicLogoChapter("Kronos")).toBe(true);
    expect(isKronosPublicLogoChapter("kronos1")).toBe(true);
    expect(isKronosPublicLogoChapter("test-kronos")).toBe(true);
  });

  it("is false for other chapters and lookalike slugs", () => {
    expect(isKronosPublicLogoChapter("test_kronos")).toBe(false);
    expect(isKronosPublicLogoChapter("titans")).toBe(false);
    expect(isKronosPublicLogoChapter(null)).toBe(false);
  });

  it("ignores isReferenceChapter for legacy helper", () => {
    expect(isKronosReferenceChapter("titans", true)).toBe(false);
    expect(isKronosReferenceChapter("kronos", false)).toBe(true);
  });
});

describe("KRONOS_PUBLIC_LOGO_PATH", () => {
  it("points at the LT20 Kronos mark shared with the profile form", () => {
    expect(KRONOS_PUBLIC_LOGO_PATH).toBe("/images/kronos-lt20.jpeg");
  });
});

describe("resolveChapterPublicLogoUrl", () => {
  it.each(["kronos", "kronos1", "test-kronos"])("returns the LT20 logo for slug %s", async (slug) => {
    expect(await resolveChapterPublicLogoUrl({ id: "c1", slug })).toBe("/images/kronos-lt20.jpeg");
    expect(chapterThemeFindUnique).not.toHaveBeenCalled();
  });

  it("returns the Kronos LT20 logo for a reference chapter", async () => {
    expect(
      await resolveChapterPublicLogoUrl({ id: "c2", slug: "titans", isReferenceChapter: true }),
    ).toBe("/images/kronos-lt20.jpeg");
  });

  it("keeps the configured theme logo for other chapters", async () => {
    chapterThemeFindUnique.mockResolvedValue({ logoAssetId: "a1", logos: null });
    layoutAssetFindFirst.mockResolvedValue({ chapterId: "c3", filename: "titans.png" });
    expect(await resolveChapterPublicLogoUrl({ id: "c3", slug: "titans" })).toBe(
      "/uploads/layouts/c3/titans.png",
    );
  });

  it("returns null for other chapters without a configured logo", async () => {
    expect(await resolveChapterPublicLogoUrl({ id: "c4", slug: "titans" })).toBeNull();
  });
});
