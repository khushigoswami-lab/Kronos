// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { createSignedPublicPinCookie, getPublicPinCookieName } from "@/lib/public-pin";

vi.mock("fs/promises", () => {
  const mkdir = vi.fn().mockResolvedValue(undefined);
  const writeFile = vi.fn().mockResolvedValue(undefined);
  return { mkdir, writeFile, default: { mkdir, writeFile } };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    memberProfile: { findUnique: vi.fn() },
    member: { findFirst: vi.fn() },
    chapter: { findFirst: vi.fn() },
  },
}));

vi.mock("@/lib/profile-consolidation-route-adapter", () => ({
  resolvePublicProfileAliasWithPrisma: vi.fn(),
  resolvePublicProfileAliasForScopedMember: vi.fn(),
}));

vi.mock("@/lib/profile-access", () => ({ requireProfileAccess: vi.fn() }));

vi.mock("@/lib/profile-otp-policy", () => ({
  resolveTrustedProfileOtpRecipient: vi.fn((email: string | null) => email),
  getProfileOtpPolicy: vi.fn((s?: { requireProfileOtp?: boolean }) => ({ required: s?.requireProfileOtp === true })),
}));

import { mkdir, writeFile } from "fs/promises";
import { prisma } from "@/lib/prisma";
import { resolvePublicProfileAliasWithPrisma } from "@/lib/profile-consolidation-route-adapter";
import { requireProfileAccess } from "@/lib/profile-access";
import { POST } from "./route";

const VALID_TOKEN = "member-profile-token-uuid-12345";
const C_ID = "c-1";
const M_ID = "m-1";
const P_ID = "p-1";
const EMAIL = "member@example.com";

const mockActiveProfile = {
  id: P_ID, profileToken: VALID_TOKEN, memberId: M_ID,
  member: { id: M_ID, chapterId: C_ID, email: EMAIL, status: "ACTIVE", chapter: { id: C_ID, status: "ACTIVE", settings: { publicPin: "1234", requireProfileOtp: false } } },
};
const mockOtpProfile = { ...mockActiveProfile, member: { ...mockActiveProfile.member, chapter: { id: C_ID, status: "ACTIVE", settings: { publicPin: "1234", requireProfileOtp: true } } } };
const mockIncChapProfile = { ...mockActiveProfile, member: { ...mockActiveProfile.member, chapter: { id: C_ID, status: "INACTIVE", settings: { publicPin: "1234" } } } };
const mockIncMemProfile = { ...mockActiveProfile, member: { ...mockActiveProfile.member, status: "INACTIVE" } };

const makeFile = (name: string, type: string, size = 100) => new File([new Uint8Array(size)], name, { type });

const uploadReq = (file?: File | null, type: string | null = "member-photo", token: string | null = VALID_TOKEN) => {
  const d = new FormData();
  if (file != null) d.append("file", file);
  if (type != null) d.append("type", type);
  if (token != null) d.append("token", token);
  return new NextRequest("http://localhost/api/profile/upload", { method: "POST", body: d, headers: { cookie: `${getPublicPinCookieName(C_ID)}=${createSignedPublicPinCookie(C_ID)}` } });
};

beforeEach(() => {
  vi.stubEnv("APP_SECRET", "synthetic-k4-only-0123456789abcdef0123456789");
  vi.clearAllMocks();
  vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(mockActiveProfile as never);
  vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({ kind: "RETAIN_SOURCE" });
  vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: false } as never);
});

afterEach(() => vi.unstubAllEnvs());

describe("POST /api/profile/upload retirement policy", () => {
  it("returns 404 and no FS when profileToken is unknown", async () => {
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(null);
    const res = await POST(uploadReq(makeFile("p.png", "image/png"), "member-photo", "unknown-token"));
    expect(res.status).toBe(404);
    expect(prisma.memberProfile.findUnique).toHaveBeenCalledWith({
      where: { profileToken: "unknown-token" },
      select: { member: { select: { chapter: { select: { id: true, settings: true } } } } },
    });
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("queries alias first and returns 409 canonical hint and no FS when mapped", async () => {
    vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canon/mem",
    });
    const res = await POST(uploadReq(makeFile("p.png", "image/png")));
    expect(resolvePublicProfileAliasWithPrisma).toHaveBeenCalledWith(
      { sourceChapterId: C_ID, sourceMemberId: M_ID, sourceProfileId: P_ID },
      prisma,
    );
    expect(res.status).toBe(409);
    expect((await res.json()).canonicalUrl).toBe("/profile/canon/mem");
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("returns 404 before access or FS when chapter is INACTIVE and unlinked", async () => {
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(mockIncChapProfile as never);
    const res = await POST(uploadReq(makeFile("p.png", "image/png")));
    expect(res.status).toBe(404);
    expect(requireProfileAccess).not.toHaveBeenCalled();
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("denies a mapped legacy upload when its source OTP grant is missing", async () => {
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(mockOtpProfile as never);
    vi.mocked(resolvePublicProfileAliasWithPrisma).mockResolvedValue({
      kind: "CANONICAL_REDIRECT", canonicalUrl: "/profile/canon/mem",
    });
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: NextResponse.json({ error: "Verification required" }, { status: 401 }),
    });
    const res = await POST(uploadReq(makeFile("p.png", "image/png")));
    expect(res.status).toBe(401);
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("returns 404 before access or FS when member is INACTIVE and unlinked", async () => {
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(mockIncMemProfile as never);
    const res = await POST(uploadReq(makeFile("p.png", "image/png")));
    expect(res.status).toBe(404);
    expect(requireProfileAccess).not.toHaveBeenCalled();
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("remains 200 compatible for ACTIVE chapter/member when OTP OFF without memberId", async () => {
    const res = await POST(uploadReq(makeFile("p.png", "image/png")));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.fileUrl).toBeDefined();
    expect(body.filename).toBeDefined();
    expect(mkdir).toHaveBeenCalled();
    expect(writeFile).toHaveBeenCalled();
  });

  it("names saved file with randomUUID and validated ext without raw token or path injection", async () => {
    const res = await POST(uploadReq(makeFile("../../nested/evil-avatar.png", "image/png")));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.filename).not.toContain(VALID_TOKEN);
    expect(body.filename).not.toContain("..");
    expect(body.filename).not.toContain("/");
    expect(body.filename).not.toContain("\\");
    expect(body.filename).not.toContain("evil-avatar");
    expect(body.filename).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/i);
    expect(writeFile).toHaveBeenCalledWith(expect.not.stringContaining(VALID_TOKEN), expect.anything());
  });

  it("enforces requireProfileAccess before FS when OTP ON with persisted IDs and trusted email", async () => {
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(mockOtpProfile as never);
    vi.mocked(requireProfileAccess).mockResolvedValue({ ok: true, required: true } as never);
    const res = await POST(uploadReq(makeFile("p.png", "image/png")));
    expect(res.status).toBe(200);
    expect(requireProfileAccess).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ chapterId: C_ID, memberId: M_ID, recipient: EMAIL, chapterSettings: { publicPin: "1234", requireProfileOtp: true } }),
    );
    expect(mkdir).toHaveBeenCalled();
    expect(writeFile).toHaveBeenCalled();
  });

  it("returns 401 and no FS when OTP verification denies access", async () => {
    vi.mocked(prisma.memberProfile.findUnique).mockResolvedValue(mockOtpProfile as never);
    vi.mocked(requireProfileAccess).mockResolvedValue({
      ok: false, response: NextResponse.json({ error: "Verification required" }, { status: 401 }),
    } as never);
    const res = await POST(uploadReq(makeFile("p.png", "image/png")));
    expect(res.status).toBe(401);
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it.each([
    ["missing file", null, "member-photo", VALID_TOKEN, 400],
    ["missing type", makeFile("p.png", "image/png"), null, VALID_TOKEN, 400],
    ["missing token", makeFile("p.png", "image/png"), "member-photo", null, 400],
    ["invalid type", makeFile("p.png", "image/png"), "unknown", VALID_TOKEN, 400],
    ["invalid ext", makeFile("s.sh", "application/x-sh"), "member-photo", VALID_TOKEN, 400],
    ["oversize photo", makeFile("h.png", "image/png", 11 * 1024 * 1024), "member-photo", VALID_TOKEN, 400],
    ["oversize logo", makeFile("l.png", "image/png", 6 * 1024 * 1024), "company-logo", VALID_TOKEN, 400],
    ["oversize video", makeFile("v.mp4", "video/mp4", 101 * 1024 * 1024), "product-video", VALID_TOKEN, 400],
  ])("rejects %s with %i and prevents filesystem writes", async (_d, f, t, k, s) => {
    const res = await POST(uploadReq(f, t, k));
    expect(res.status).toBe(s);
    expect(mkdir).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
});
