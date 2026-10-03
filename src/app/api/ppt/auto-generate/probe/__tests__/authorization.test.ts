import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockAuthorizePlatformAction, mockAuthorizeChapterAction, mockPrisma, mockSubmitPptJob } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockAuthorizePlatformAction: vi.fn(),
  mockAuthorizeChapterAction: vi.fn(),
  mockPrisma: {
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() },
    slideDefinition: { findMany: vi.fn() },
  },
  mockSubmitPptJob: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizePlatformAction: mockAuthorizePlatformAction,
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/ppt/jobs/client", () => ({ submitPptJob: mockSubmitPptJob }));

import { GET } from "../route";

const sessionClaimingSuperAdmin = { user: { id: "stale-super-admin", role: "SUPER_ADMIN" } };
const livePlatformActor = {
  userId: "live-super-admin",
  role: "SUPER_ADMIN",
  chapterId: null,
  memberId: null,
  capabilities: [],
  permissionRevision: "live",
};
const liveChapterActor = {
  ...livePlatformActor,
  chapterId: "chapter-a",
  capabilities: ["ppt.read", "ppt.edit", "ppt.generate"],
};

function request(search: string) {
  return new NextRequest(`http://localhost/api/ppt/auto-generate/probe?${search}`);
}

function denied(status: number, error: string) {
  return { ok: false as const, response: NextResponse.json({ error }, { status }) };
}

function allowed(actor: unknown = liveChapterActor) {
  return { ok: true as const, actor };
}

describe("GET /api/ppt/auto-generate/probe authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue(sessionClaimingSuperAdmin);
    mockAuthorizePlatformAction.mockResolvedValue(allowed(livePlatformActor));
    mockAuthorizeChapterAction.mockResolvedValue(allowed());
  });

  it("denies an old revoked Super Admin session before chapter, job, or provider work", async () => {
    mockAuthorizePlatformAction.mockResolvedValue(denied(403, "Forbidden"));

    const response = await GET(request("chapterId=chapter-a&phase=members"));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Forbidden" });
    expect(mockAuthorizeChapterAction).not.toHaveBeenCalled();
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
    expect(mockSubmitPptJob).not.toHaveBeenCalled();
  });

  it("requires an explicit chapter context after live SA diagnostics authorization", async () => {
    const response = await GET(request("phase=lastStep"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "chapterId required" });
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(
      sessionClaimingSuperAdmin,
      "health.diagnostics",
    );
    expect(mockAuthorizeChapterAction).not.toHaveBeenCalled();
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("requires live ppt.read before a non-submit phase touches chapter data", async () => {
    mockAuthorizeChapterAction.mockResolvedValue(denied(403, "Forbidden"));

    const response = await GET(request("chapterId=chapter-a&phase=members"));

    expect(response.status).toBe(403);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(
      sessionClaimingSuperAdmin,
      "health.diagnostics",
    );
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      sessionClaimingSuperAdmin,
      "chapter-a",
      "ppt.read",
    );
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
  });

  it("requires live ppt.generate before the submit phase touches a job or provider", async () => {
    mockAuthorizeChapterAction.mockResolvedValue(denied(403, "Forbidden"));

    const response = await GET(request("chapterId=chapter-a&phase=submit"));

    expect(response.status).toBe(403);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      sessionClaimingSuperAdmin,
      "chapter-a",
      "ppt.generate",
    );
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
    expect(mockSubmitPptJob).not.toHaveBeenCalled();
  });

  it("does not expand the diagnostic probe to a Chapter Admin or Showrunner", async () => {
    const chapterAdminSession = { user: { id: "chapter-admin", role: "CHAPTER_ADMIN" } };
    mockAuth.mockResolvedValue(chapterAdminSession);
    mockAuthorizePlatformAction.mockResolvedValue(denied(403, "Forbidden"));

    const response = await GET(request("chapterId=chapter-a&phase=auth"));

    expect(response.status).toBe(403);
    expect(mockAuthorizePlatformAction).toHaveBeenCalledWith(
      chapterAdminSession,
      "health.diagnostics",
    );
    expect(mockAuthorizeChapterAction).not.toHaveBeenCalled();
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("uses live guards instead of the session role claim for an authorized diagnostic", async () => {
    mockAuth.mockResolvedValue({ user: { id: "live-super-admin", role: "CHAPTER_ADMIN" } });

    const response = await GET(request("chapterId=chapter-a&phase=auth"));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, phase: "auth" });
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      { user: { id: "live-super-admin", role: "CHAPTER_ADMIN" } },
      "chapter-a",
      "ppt.read",
    );
    expect(mockPrisma.chapter.findUnique).not.toHaveBeenCalled();
  });

  it("returns a bounded failure when an authorized diagnostic dependency throws", async () => {
    mockPrisma.chapter.findUnique.mockRejectedValue(
      new Error("provider credential=fixture-secret must not reach clients"),
    );

    const response = await GET(request("chapterId=chapter-a&phase=chapter"));
    const payload = await response.json();

    expect(response.status).toBe(500);
    expect(payload).toMatchObject({ ok: false, error: "Probe failed" });
    expect(JSON.stringify(payload)).not.toContain("fixture-secret");
  });
});