import { installPublicPinFixture, publicPinTestCookies, withTestPublicPin } from "@/test/public-pin-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ProfileFormPage from "./page";

const m = vi.hoisted(() => ({
  resolveChapterByToken: vi.fn(), findMember: vi.fn(), findProfile: vi.fn(),
  resolveAliasRoute: vi.fn(), resolveChapterAlias: vi.fn(), queryRaw: vi.fn(),
  findTheme: vi.fn(), findLayoutAsset: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => publicPinTestCookies() }));
vi.mock("@/lib/public-token", () => ({ resolveChapterByToken: m.resolveChapterByToken }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: m.findMember }, memberProfile: { findFirst: m.findProfile },
    chapterTheme: { findUnique: m.findTheme }, layoutAsset: { findFirst: m.findLayoutAsset },
    $queryRaw: m.queryRaw,
  },
}));
vi.mock("./GooglePlacesScript", () => ({ GooglePlacesScript: () => null }));
vi.mock("@/lib/profile-consolidation-route-adapter", () => ({ resolvePublicProfileAliasRoute: m.resolveAliasRoute }));
vi.mock("@/lib/profile-chapter-alias", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/profile-chapter-alias")>();
  return {
    ...actual,
    resolvePublicProfileChapterAlias: vi.fn((...args: Parameters<typeof actual.resolvePublicProfileChapterAlias>) => {
      if (m.resolveChapterAlias.getMockImplementation()) return m.resolveChapterAlias(...args);
      return actual.resolvePublicProfileChapterAlias(...args);
    }),
  };
});
vi.mock("./ProfileForm", () => ({
  ProfileForm: (p: any) => (
    <output data-token={p.token} data-member-id={p.preSelectedMemberId} data-require-profile-otp={String(p.requireProfileOtp)} />
  ),
}));

const KRONOS = { id: "ch-k", name: "BNI Kronos", slug: "kronos", status: "ACTIVE", isReferenceChapter: false, matchedBy: "slug" as const };
const RETIRED_SOURCE = { id: "ch-s", name: "Source", slug: "test-kronos", status: "INACTIVE", isReferenceChapter: false, matchedBy: "slug" as const };
const CHAPTER_ALIAS_LINK = {
  id: "l-1", sourceChapterId: "ch-s", canonicalChapterId: "ch-k", evidenceManifestSha256: "a".repeat(64),
  identityMethod: "EXPLICIT_CHAPTER_PROFILE_CONSOLIDATION", sourceMemberCount: 1, matchedMemberCount: 1, unmatchedMemberCount: 0,
  createdByUserId: "u1", createdAt: new Date(), canonicalChapterSlug: "kronos", canonicalChapterStatus: "ACTIVE", chainedTargetLinkId: null,
};

const p = (token: string, memberId: string) => ({ params: Promise.resolve({ token, memberId }) });
const REDIRECT_88 = { digest: "NEXT_REDIRECT;replace;/profile/kronos/canonical-88;307;" };
const REDIRECT_KRONOS = { digest: "NEXT_REDIRECT;replace;/profile/kronos;307;" };
const NOT_FOUND_404 = { digest: "NEXT_HTTP_ERROR_FALLBACK;404" };

describe("ProfileFormPage retired source SSR handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.resolveChapterByToken.mockResolvedValue(withTestPublicPin(KRONOS));
    m.findMember.mockResolvedValue({ id: "m-1" });
    m.findProfile.mockResolvedValue(null);
    m.resolveAliasRoute.mockResolvedValue({ kind: "RETAIN_SOURCE" });
    m.resolveChapterAlias.mockResolvedValue({ kind: "RETAIN_SOURCE" });
    m.queryRaw.mockResolvedValue([]);
    m.findTheme.mockResolvedValue({ logoAssetId: "l-1", logos: [] });
    m.findLayoutAsset.mockResolvedValue({ chapterId: "ch-k", filename: "l.png" });
  });

  it("redirects mapped exact member alias even when source chapter is INACTIVE", async () => {
    m.resolveChapterByToken.mockResolvedValue(withTestPublicPin(RETIRED_SOURCE));
    m.findProfile.mockResolvedValue({ id: "sp-1" });
    m.resolveAliasRoute.mockResolvedValue({ kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/kronos/canonical-88" });

    await expect(ProfileFormPage(p("test-kronos", "sm-88"))).rejects.toMatchObject(REDIRECT_88);
    expect(m.resolveAliasRoute).toHaveBeenCalledWith(
      { sourceChapterId: "ch-s", sourceMemberId: "sm-88", sourceProfileId: "sp-1" }, expect.anything(),
    );
    expect(m.findMember).not.toHaveBeenCalled();
  });

  it("redirects to canonical chapter member picker when source is INACTIVE and has validated chapter alias", async () => {
    m.resolveChapterByToken.mockResolvedValue(withTestPublicPin(RETIRED_SOURCE));
    m.resolveChapterAlias.mockResolvedValue({ kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/kronos" });
    m.queryRaw.mockResolvedValue([CHAPTER_ALIAS_LINK]);
    m.findMember.mockResolvedValue({ id: "unlinked-mem" });

    await expect(ProfileFormPage(p("test-kronos", "unlinked-mem"))).rejects.toMatchObject(REDIRECT_KRONOS);
  });

  it("triggers notFound when source is INACTIVE and has NO chapter alias", async () => {
    m.resolveChapterByToken.mockResolvedValue(withTestPublicPin(RETIRED_SOURCE));
    m.findMember.mockResolvedValue({ id: "unlinked-mem" });

    await expect(ProfileFormPage(p("test-kronos", "unlinked-mem"))).rejects.toMatchObject(NOT_FOUND_404);
  });

  it("renders normal member form when chapter and member are ACTIVE", async () => {
    m.findMember.mockResolvedValue({ id: "canonical-mem" });

    render(await ProfileFormPage(p("kronos", "canonical-mem")));
    expect(screen.getByRole("status")).toHaveAttribute("data-token", "kronos");
    expect(screen.getByRole("status")).toHaveAttribute("data-member-id", "canonical-mem");
    expect(screen.getByRole("status")).toHaveAttribute("data-require-profile-otp", "false");
  });

  it("redirects legacy opaque token to canonical slug URL when chapter is ACTIVE", async () => {
    m.resolveChapterByToken.mockResolvedValue(withTestPublicPin({ ...KRONOS, matchedBy: "token" }));
    await expect(ProfileFormPage(p("opaque-tok", "canonical-mem")))
      .rejects.toMatchObject({ digest: "NEXT_REDIRECT;replace;/profile/kronos/canonical-mem;307;" });
    expect(m.findMember).not.toHaveBeenCalled();
  });

  it("triggers notFound when chapter is ACTIVE but member is missing or inactive", async () => {
    m.findMember.mockResolvedValue(null);
    await expect(ProfileFormPage(p("kronos", "missing-mem"))).rejects.toMatchObject(NOT_FOUND_404);
  });

  it("triggers notFound when chapter token does not resolve", async () => {
    m.resolveChapterByToken.mockResolvedValue(withTestPublicPin(null));
    await expect(ProfileFormPage(p("unknown", "m-1"))).rejects.toMatchObject(NOT_FOUND_404);
  });

  it("passes configured chapter OTP policy to active member form", async () => {
    m.resolveChapterByToken.mockResolvedValue(withTestPublicPin({ ...KRONOS, settings: { requireProfileOtp: true } }));
    m.findMember.mockResolvedValue({ id: "canonical-mem" });

    render(await ProfileFormPage(p("kronos", "canonical-mem")));
    expect(screen.getByRole("status")).toHaveAttribute("data-require-profile-otp", "true");
  });
});

installPublicPinFixture();
