import { installPublicPinFixture, publicPinTestCookies, withTestPublicPin } from "@/test/public-pin-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ProfileTokenPage from "./page";
import ProfileRootPage from "../page";
import { resolvePublicProfileChapterAlias } from "@/lib/profile-chapter-alias";

const mocks = vi.hoisted(() => ({
  resolveChapterByToken: vi.fn(),
  findMany: vi.fn(),
  findCanonical: vi.fn(),
  findTheme: vi.fn(),
  findLayoutAsset: vi.fn(),
  queryRaw: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => publicPinTestCookies() }));
vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: mocks.resolveChapterByToken,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findMany: mocks.findMany },
    chapter: { findFirst: mocks.findCanonical },
    chapterTheme: { findUnique: mocks.findTheme },
    layoutAsset: { findFirst: mocks.findLayoutAsset },
    $queryRaw: mocks.queryRaw,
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

const VALID_ALIAS_LINK = {
  id: "link-test-kronos",
  sourceChapterId: "chapter-source-test",
  canonicalChapterId: "chapter-kronos",
  evidenceManifestSha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  identityMethod: "EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION",
  sourceMemberCount: 10,
  matchedMemberCount: 8,
  unmatchedMemberCount: 2,
  createdByUserId: "user-super-admin",
  createdAt: new Date("2026-10-04T00:00:00Z"),
  canonicalChapterSlug: "kronos",
  canonicalChapterStatus: "ACTIVE",
  chainedTargetLinkId: null,
};

describe("ProfileTokenPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin(KRONOS));
    mocks.findMany.mockResolvedValue([]);
    mocks.findTheme.mockResolvedValue({ logoAssetId: "kronos1-logo", logos: [] });
    mocks.findLayoutAsset.mockResolvedValue({
      chapterId: "chapter-kronos1",
      filename: "kronos1.png",
    });
    mocks.queryRaw.mockResolvedValue([]);
  });

  it("renders the canonical Kronos selector with the LT20 mark", async () => {
    render(await ProfileTokenPage({ params: Promise.resolve({ token: "kronos" }) }));

    expect(screen.getByRole("status")).toHaveAttribute("data-chapter-name", "BNI Kronos");
    expect(screen.getByRole("status")).toHaveAttribute("data-token", "kronos");
    expect(screen.getByRole("status")).toHaveAttribute("data-logo-url", "/images/kronos-lt20.jpeg");
  });

  it("keeps a real kronos1 chapter's configured mark", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "chapter-kronos1",
      name: "BNI Kronos One",
      slug: "kronos1",
    }));

    render(await ProfileTokenPage({ params: Promise.resolve({ token: "kronos1" }) }));

    expect(screen.getByRole("status")).toHaveAttribute(
      "data-logo-url",
      "/uploads/layouts/chapter-kronos1/kronos1.png",
    );
  });

  it("redirects an opaque chapter token to its canonical chapter URL", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({ ...KRONOS, matchedBy: "token" }));

    await expect(
      ProfileTokenPage({ params: Promise.resolve({ token: "opaque-kronos-token" }) }),
    ).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/profile/kronos;307;",
    });

    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("redirects a valid source chapter slug directly to canonical URL with zero source roster/logo reads", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "chapter-source-test",
      name: "BNI Source Test",
      slug: "test-kronos",
      matchedBy: "slug",
    }));
    mocks.queryRaw.mockResolvedValue([VALID_ALIAS_LINK]);

    await expect(
      ProfileTokenPage({ params: Promise.resolve({ token: "test-kronos" }) }),
    ).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/profile/kronos;307;",
    });

    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.findTheme).not.toHaveBeenCalled();
    expect(mocks.findLayoutAsset).not.toHaveBeenCalled();
  });

  it("redirects a valid source opaque token directly to canonical URL with zero source roster/logo reads", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "chapter-source-test",
      name: "BNI Source Test",
      slug: "test-kronos",
      matchedBy: "token",
    }));
    mocks.queryRaw.mockResolvedValue([VALID_ALIAS_LINK]);

    await expect(
      ProfileTokenPage({ params: Promise.resolve({ token: "opaque-source-token" }) }),
    ).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/profile/kronos;307;",
    });

    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.findTheme).not.toHaveBeenCalled();
    expect(mocks.findLayoutAsset).not.toHaveBeenCalled();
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
  it("retains a duplicate chapter selector until an exact linked member/profile route is available", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "199125fb-203f-43b3-bdd9-6dec7ff78a3e",
      slug: "test-kronos",
      matchedBy: "slug",
    }));

    render(await ProfileTokenPage({ params: Promise.resolve({ token: "test-kronos" }) }));

    expect(screen.getByRole("status")).toHaveAttribute("data-token", "test-kronos");
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: "199125fb-203f-43b3-bdd9-6dec7ff78a3e", status: "ACTIVE" },
    }));
    expect(mocks.findCanonical).not.toHaveBeenCalled();
  });
  it("does not redirect another real chapter with a similar slug", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({ ...KRONOS, id: "other-real-chapter", slug: "test-kronos", name: "Real Chapter" }));
    render(await ProfileTokenPage({ params: Promise.resolve({ token: "test-kronos" }) }));
    expect(screen.getByRole("status")).toHaveAttribute("data-chapter-name", "Real Chapter");
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { chapterId: "other-real-chapter", status: "ACTIVE" } }));
    expect(mocks.findCanonical).not.toHaveBeenCalled();
  });
});

describe("resolvePublicProfileChapterAlias boundary tests", () => {
  it("redirects valid authority with parameterized SQL and encoded canonical slug", async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([VALID_ALIAS_LINK]),
    };

    const decision = await resolvePublicProfileChapterAlias("chapter-source-test", mockClient);

    expect(decision).toEqual({
      kind: "CANONICAL_REDIRECT",
      canonicalUrl: "/profile/kronos",
    });
    expect(mockClient.$queryRaw).toHaveBeenCalledTimes(1);
    const sqlArg = mockClient.$queryRaw.mock.calls[0][0];
    expect(sqlArg.values).toContain("chapter-source-test");
  });

  it("encodes special characters in canonical slug", async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([
        { ...VALID_ALIAS_LINK, canonicalChapterSlug: "kronos chapter/east" },
      ]),
    };

    const decision = await resolvePublicProfileChapterAlias("chapter-source-test", mockClient);

    expect(decision).toEqual({
      kind: "CANONICAL_REDIRECT",
      canonicalUrl: "/profile/kronos%20chapter%2Feast",
    });
  });

  it("returns RETAIN_SOURCE when link is absent", async () => {
    const mockClient = { $queryRaw: vi.fn().mockResolvedValue([]) };

    const decision = await resolvePublicProfileChapterAlias("chapter-source-test", mockClient);

    expect(decision).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("returns RETAIN_SOURCE for empty or whitespace sourceChapterId without querying DB", async () => {
    const mockClient = { $queryRaw: vi.fn() };

    expect(await resolvePublicProfileChapterAlias("", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });
    expect(await resolvePublicProfileChapterAlias("   ", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });
    expect(mockClient.$queryRaw).not.toHaveBeenCalled();
  });

  it("returns RETAIN_SOURCE when row sourceChapterId does not match requested sourceChapterId", async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([
        { ...VALID_ALIAS_LINK, sourceChapterId: "mismatched-source-id" },
      ]),
    };

    const decision = await resolvePublicProfileChapterAlias("chapter-source-test", mockClient);
    expect(decision).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("returns RETAIN_SOURCE on self-target (canonicalChapterId === sourceChapterId)", async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([
        { ...VALID_ALIAS_LINK, canonicalChapterId: "chapter-source-test" },
      ]),
    };

    const decision = await resolvePublicProfileChapterAlias("chapter-source-test", mockClient);
    expect(decision).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("returns RETAIN_SOURCE when manifest hash is not 64 lowercase hex", async () => {
    const mockClient = { $queryRaw: vi.fn() };

    mockClient.$queryRaw.mockResolvedValueOnce([{ ...VALID_ALIAS_LINK, evidenceManifestSha256: "not-a-hash" }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });

    // Uppercase hex must fail (contract specifies 64 lower hex)
    mockClient.$queryRaw.mockResolvedValueOnce([{
      ...VALID_ALIAS_LINK,
      evidenceManifestSha256: "0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF0123456789ABCDEF",
    }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });

    // 63 characters must fail
    mockClient.$queryRaw.mockResolvedValueOnce([{
      ...VALID_ALIAS_LINK,
      evidenceManifestSha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcde",
    }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("returns RETAIN_SOURCE when identity method is not EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION", async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([
        { ...VALID_ALIAS_LINK, identityMethod: "OTHER_METHOD" },
      ]),
    };

    const decision = await resolvePublicProfileChapterAlias("chapter-source-test", mockClient);
    expect(decision).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("returns RETAIN_SOURCE when provenance member counts are invalid", async () => {
    const mockClient = { $queryRaw: vi.fn() };

    // Negative count
    mockClient.$queryRaw.mockResolvedValueOnce([{ ...VALID_ALIAS_LINK, sourceMemberCount: -1 }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });

    // Non-integer count
    mockClient.$queryRaw.mockResolvedValueOnce([{ ...VALID_ALIAS_LINK, sourceMemberCount: 10.5 }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });

    // Count mismatch: sourceMemberCount !== matched + unmatched
    mockClient.$queryRaw.mockResolvedValueOnce([
      { ...VALID_ALIAS_LINK, sourceMemberCount: 10, matchedMemberCount: 5, unmatchedMemberCount: 4 },
    ]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("returns RETAIN_SOURCE when canonical chapter is inactive or missing", async () => {
    const mockClient = { $queryRaw: vi.fn() };

    mockClient.$queryRaw.mockResolvedValueOnce([{ ...VALID_ALIAS_LINK, canonicalChapterStatus: "INACTIVE" }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });

    mockClient.$queryRaw.mockResolvedValueOnce([{ ...VALID_ALIAS_LINK, canonicalChapterStatus: null }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("returns RETAIN_SOURCE when canonical chapter slug is empty or whitespace", async () => {
    const mockClient = { $queryRaw: vi.fn() };

    mockClient.$queryRaw.mockResolvedValueOnce([{ ...VALID_ALIAS_LINK, canonicalChapterSlug: "" }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });

    mockClient.$queryRaw.mockResolvedValueOnce([{ ...VALID_ALIAS_LINK, canonicalChapterSlug: "   " }]);
    expect(await resolvePublicProfileChapterAlias("chapter-source-test", mockClient)).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("returns RETAIN_SOURCE when target is chained to another alias", async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([
        { ...VALID_ALIAS_LINK, chainedTargetLinkId: "link-chained-next" },
      ]),
    };

    const decision = await resolvePublicProfileChapterAlias("chapter-source-test", mockClient);
    expect(decision).toEqual({ kind: "RETAIN_SOURCE" });
  });

  it("propagates SQL query error without catching or silencing", async () => {
    const dbError = new Error("Database connection failure");
    const mockClient = {
      $queryRaw: vi.fn().mockRejectedValue(dbError),
    };

    await expect(
      resolvePublicProfileChapterAlias("chapter-source-test", mockClient),
    ).rejects.toThrow("Database connection failure");
  });

  it("exposes no private member data or grants", async () => {
    const mockClient = {
      $queryRaw: vi.fn().mockResolvedValue([VALID_ALIAS_LINK]),
    };

    const decision = await resolvePublicProfileChapterAlias("chapter-source-test", mockClient);
    expect(decision).toEqual({
      kind: "CANONICAL_REDIRECT",
      canonicalUrl: "/profile/kronos",
    });
    expect(Object.keys(decision)).toEqual(["kind", "canonicalUrl"]);
  });
});

describe("ProfileTokenPage route regressions with chapter alias", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin(KRONOS));
    mocks.findMany.mockResolvedValue([]);
    mocks.findTheme.mockResolvedValue({ logoAssetId: "kronos1-logo", logos: [] });
    mocks.findLayoutAsset.mockResolvedValue({
      chapterId: "chapter-kronos1",
      filename: "kronos1.png",
    });
    mocks.queryRaw.mockResolvedValue([]);
  });

  it("redirects soft-archived source slug when valid authority exists", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "chapter-source-test",
      name: "BNI Archived Source",
      slug: "test-kronos",
      matchedBy: "slug",
    }));
    mocks.queryRaw.mockResolvedValue([VALID_ALIAS_LINK]);

    await expect(
      ProfileTokenPage({ params: Promise.resolve({ token: "test-kronos" }) }),
    ).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/profile/kronos;307;",
    });

    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.findTheme).not.toHaveBeenCalled();
  });

  it("redirects soft-archived source opaque token when valid authority exists", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "chapter-source-test",
      name: "BNI Archived Source",
      slug: "test-kronos",
      matchedBy: "token",
    }));
    mocks.queryRaw.mockResolvedValue([VALID_ALIAS_LINK]);

    await expect(
      ProfileTokenPage({ params: Promise.resolve({ token: "opaque-archived-token" }) }),
    ).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/profile/kronos;307;",
    });

    expect(mocks.findMany).not.toHaveBeenCalled();
    expect(mocks.findTheme).not.toHaveBeenCalled();
  });

  it("retains source selector when chapter alias authority is absent or invalid", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "chapter-source-test",
      name: "BNI Source Chapter",
      slug: "test-kronos",
      matchedBy: "slug",
    }));
    // Inactive target in link -> RETAIN_SOURCE
    mocks.queryRaw.mockResolvedValue([
      { ...VALID_ALIAS_LINK, canonicalChapterStatus: "INACTIVE" },
    ]);

    render(await ProfileTokenPage({ params: Promise.resolve({ token: "test-kronos" }) }));

    expect(screen.getByRole("status")).toHaveAttribute("data-chapter-name", "BNI Source Chapter");
    expect(screen.getByRole("status")).toHaveAttribute("data-token", "test-kronos");
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId: "chapter-source-test", status: "ACTIVE" },
    }));
  });

  it("propagates SQL errors during page load without silencing", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "chapter-source-test",
      slug: "test-kronos",
      matchedBy: "slug",
    }));
    mocks.queryRaw.mockRejectedValue(new Error("Relation ProfileConsolidationChapterLink does not exist"));

    await expect(
      ProfileTokenPage({ params: Promise.resolve({ token: "test-kronos" }) }),
    ).rejects.toThrow("Relation ProfileConsolidationChapterLink does not exist");
  });
});
installPublicPinFixture();
