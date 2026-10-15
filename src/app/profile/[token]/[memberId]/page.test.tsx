import { installPublicPinFixture, publicPinTestCookies, withTestPublicPin } from "@/test/public-pin-fixture";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ProfileFormPage from "./page";

const mocks = vi.hoisted(() => ({
  resolveChapterByToken: vi.fn(),
  findFirst: vi.fn(),
  findProfile: vi.fn(),
  resolveAlias: vi.fn(),
  findTheme: vi.fn(),
  findLayoutAsset: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => publicPinTestCookies() }));
vi.mock("@/lib/public-token", () => ({
  resolveChapterByToken: mocks.resolveChapterByToken,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: { findFirst: mocks.findFirst },
    memberProfile: { findFirst: mocks.findProfile },
    $queryRaw: vi.fn(),
    chapterTheme: { findUnique: mocks.findTheme },
    layoutAsset: { findFirst: mocks.findLayoutAsset },
  },
}));

vi.mock("./GooglePlacesScript", () => ({
  GooglePlacesScript: () => null,
}));

vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasRoute: mocks.resolveAlias,
}));


vi.mock("./ProfileForm", () => ({
  ProfileForm: ({
    token,
    preSelectedMemberId,
    chapterLogoUrl,
    requireProfileOtp,
  }: {
    token: string;
    preSelectedMemberId?: string;
    chapterLogoUrl?: string | null;
    requireProfileOtp?: boolean;
  }) => (
    <output
      data-logo-url={chapterLogoUrl}
      data-member-id={preSelectedMemberId}
      data-token={token}
      data-require-profile-otp={String(requireProfileOtp)}
    />
  ),
}));

const KRONOS = {
  id: "chapter-kronos",
  name: "BNI Kronos",
  slug: "kronos",
  status: "ACTIVE",
  isReferenceChapter: false,
  matchedBy: "slug" as const,
};

describe("ProfileFormPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin(KRONOS));
    mocks.findFirst.mockResolvedValue({ id: "member-a" });
    mocks.findProfile.mockResolvedValue({ id: "profile-a" });
    mocks.resolveAlias.mockResolvedValue({ kind: "RETAIN_SOURCE" });
    mocks.findTheme.mockResolvedValue({ logoAssetId: "kronos1-logo", logos: [] });
    mocks.findLayoutAsset.mockResolvedValue({
      chapterId: "chapter-kronos1",
      filename: "kronos1.png",
    });
  });

  it("renders the canonical member form with the LT20 mark", async () => {
    render(
      await ProfileFormPage({
        params: Promise.resolve({ token: "kronos", memberId: "member-a" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveAttribute("data-token", "kronos");
    expect(screen.getByRole("status")).toHaveAttribute("data-member-id", "member-a");
    expect(screen.getByRole("status")).toHaveAttribute("data-logo-url", "/images/kronos-lt20.jpeg");
    expect(screen.getByRole("status")).toHaveAttribute("data-require-profile-otp", "false");
  });

  it("keeps a real kronos1 member form on its configured mark", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "chapter-kronos1",
      name: "BNI Kronos One",
      slug: "kronos1",
    }));

    render(
      await ProfileFormPage({
        params: Promise.resolve({ token: "kronos1", memberId: "member-a" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveAttribute(
      "data-logo-url",
      "/uploads/layouts/chapter-kronos1/kronos1.png",
    );
  });

  it("passes an explicit chapter OTP policy to the member form", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({ ...KRONOS, settings: { requireProfileOtp: true } }));

    render(
      await ProfileFormPage({
        params: Promise.resolve({ token: "kronos", memberId: "member-a" }),
      }),
    );

    expect(screen.getByRole("status")).toHaveAttribute("data-require-profile-otp", "true");
  });

  it("redirects an opaque token without changing the member identity", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({ ...KRONOS, matchedBy: "token" }));

    await expect(
      ProfileFormPage({
        params: Promise.resolve({ token: "opaque-kronos-token", memberId: "member-a" }),
      }),
    ).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/profile/kronos/member-a;307;",
    });

    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("redirects an exact mapped legacy member before the source inactive-member guard", async () => {
    mocks.resolveChapterByToken.mockResolvedValue(withTestPublicPin({
      ...KRONOS,
      id: "source-chapter",
      slug: "test-kronos",
    }));
    mocks.findProfile.mockResolvedValue({ id: "source-profile" });
    mocks.resolveAlias.mockResolvedValue({
      kind: "CANONICAL_REDIRECT",
      canonicalUrl: "/profile/kronos/canonical-member",
    });

    await expect(ProfileFormPage({
      params: Promise.resolve({ token: "test-kronos", memberId: "source-member" }),
    })).rejects.toMatchObject({
      digest: "NEXT_REDIRECT;replace;/profile/kronos/canonical-member;307;",
    });

    expect(mocks.resolveAlias).toHaveBeenCalledWith({
      sourceChapterId: "source-chapter",
      sourceMemberId: "source-member",
      sourceProfileId: "source-profile",
    }, expect.anything());
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("does not load a member from another chapter", async () => {
    mocks.findFirst.mockResolvedValue(null);

    await expect(
      ProfileFormPage({
        params: Promise.resolve({ token: "kronos", memberId: "foreign-member" }),
      }),
    ).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });

    expect(mocks.findTheme).not.toHaveBeenCalled();
    expect(mocks.findLayoutAsset).not.toHaveBeenCalled();
  });
});

installPublicPinFixture();
