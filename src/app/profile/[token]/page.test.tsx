import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ProfileTokenPage from "./page";
import ProfileRootPage from "../page";

const mocks = vi.hoisted(() => ({
  resolveChapterByToken: vi.fn(),
  findMany: vi.fn(),
  findCanonical: vi.fn(),
  findTheme: vi.fn(),
  findLayoutAsset: vi.fn(),
}));

vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: mocks.resolveChapterByToken,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findMany: mocks.findMany },
    chapter: { findFirst: mocks.findCanonical },
    chapterTheme: { findUnique: mocks.findTheme },
    layoutAsset: { findFirst: mocks.findLayoutAsset },
  },
}));

vi.mock("./MemberSelector", () => ({
  MemberSelector: ({
    chapterName,
    token,
    chapterLogoUrl,
  }: {
    chapterName: string;
    token: string;
    chapterLogoUrl?: string | null;
  }) => (
    <output
      data-chapter-name={chapterName}
      data-logo-url={chapterLogoUrl}
      data-token={token}
    />
  ),
}));

const KRONOS = {
  id: "chapter-kronos",
  name: "BNI Kronos",
  slug: "kronos",
  isReferenceChapter: false,
  matchedBy: "slug" as const,
};

describe("ProfileTokenPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveChapterByToken.mockResolvedValue(KRONOS);
    mocks.findMany.mockResolvedValue([]);
    mocks.findTheme.mockResolvedValue({ logoAssetId: "kronos1-logo", logos: [] });
    mocks.findLayoutAsset.mockResolvedValue({
      chapterId: "chapter-kronos1",
      filename: "kronos1.png",
    });
  });

  it("renders the canonical Kronos selector with the LT20 mark", async () => {
    render(await ProfileTokenPage({ params: Promise.resolve({ token: "kronos" }) }));

    expect(screen.getByRole("status")).toHaveAttribute("data-chapter-name", "BNI Kronos");
    expect(screen.getByRole("status")).toHaveAttribute("data-token", "kronos");
    expect(screen.getByRole("status")).toHaveAttribute("data-logo-url", "/images/kronos-lt20.jpeg");
  });

  it("keeps a real kronos1 chapter's configured mark", async () => {
    mocks.resolveChapterByToken.mockResolvedValue({
      ...KRONOS,
      id: "chapter-kronos1",
      name: "BNI Kronos One",
      slug: "kronos1",
    });

    render(await ProfileTokenPage({ params: Promise.resolve({ token: "kronos1" }) }));

    expect(screen.getByRole("status")).toHaveAttribute(
      "data-logo-url",
      "/uploads/layouts/chapter-kronos1/kronos1.png",
    );
  });

  it("redirects an opaque chapter token to its canonical chapter URL", async () => {
    mocks.resolveChapterByToken.mockResolvedValue({ ...KRONOS, matchedBy: "token" });

    await expect(
      ProfileTokenPage({ params: Promise.resolve({ token: "opaque-kronos-token" }) }),
    ).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/profile/kronos;307;",
    });

    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});

describe("Kronos landing consolidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findCanonical.mockResolvedValue({ id: "289a3115-e6a5-4836-af88-f85cf1afc58e" });
    mocks.findMany.mockResolvedValue([]);
  });
  it("generic profile opens canonical Kronos", () => {
    expect(() => ProfileRootPage()).toThrow(expect.objectContaining({ digest: "NEXT_REDIRECT;replace;/profile/kronos;307;" }));
  });
  it.each(["test-kronos", "kronos1", "opaque-duplicate-token"])("redirects resolved exact duplicate %s before loading members", async token => {
    mocks.resolveChapterByToken.mockResolvedValue({ ...KRONOS, id: "199125fb-203f-43b3-bdd9-6dec7ff78a3e", slug: "test-kronos", matchedBy: token === "test-kronos" ? "slug" : "token" });
    await expect(ProfileTokenPage({ params: Promise.resolve({ token }) })).rejects.toMatchObject({ digest: "NEXT_REDIRECT;replace;/profile/kronos;307;" });
    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.findCanonical).toHaveBeenCalledWith({ where: { id: "289a3115-e6a5-4836-af88-f85cf1afc58e", slug: "kronos", status: "ACTIVE" }, select: { id: true } });
  });
  it("fails closed when canonical active identity is absent", async () => {
    mocks.resolveChapterByToken.mockResolvedValue({ ...KRONOS, id: "199125fb-203f-43b3-bdd9-6dec7ff78a3e", slug: "test-kronos" });
    mocks.findCanonical.mockResolvedValue(null);
    await expect(ProfileTokenPage({ params: Promise.resolve({ token: "test-kronos" }) })).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
  it("does not redirect another real chapter with a similar slug", async () => {
    mocks.resolveChapterByToken.mockResolvedValue({ ...KRONOS, id: "other-real-chapter", slug: "test-kronos", name: "Real Chapter" });
    render(await ProfileTokenPage({ params: Promise.resolve({ token: "test-kronos" }) }));
    expect(screen.getByRole("status")).toHaveAttribute("data-chapter-name", "Real Chapter");
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId: "other-real-chapter", status: "ACTIVE" } }));
    expect(mocks.findCanonical).not.toHaveBeenCalled();
  });
});