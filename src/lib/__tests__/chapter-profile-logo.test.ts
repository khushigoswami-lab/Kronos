import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapterTheme: { findUnique: vi.fn(async () => ({ logoAssetId: "titans-logo", logos: [] })) },
    layoutAsset: { findFirst: vi.fn(async ({ where }: { where: { chapterId: string } }) => ({ chapterId: where.chapterId, filename: "own-logo.png" })) },
  },
}));

import { resolveChapterProfileLogoUrl } from "../chapter-public-logo";

describe("profile chapter branding", () => {
  it.each(["kronos", "test-kronos"])("uses the supplied LT20 mark for %s", async (slug) => {
    expect(await resolveChapterProfileLogoUrl({ id: "kronos-id", slug })).toBe("/images/kronos-lt20.jpeg");
  });

  it("preserves another chapter's own logo", async () => {
    expect(await resolveChapterProfileLogoUrl({ id: "titans-id", slug: "titans" })).toBe("/uploads/layouts/titans-id/own-logo.png");
  });

  it("preserves a real kronos1 chapter's configured logo", async () => {
    expect(await resolveChapterProfileLogoUrl({ id: "standalone-kronos1", slug: "kronos1" })).toBe("/uploads/layouts/standalone-kronos1/own-logo.png");
  });
});
