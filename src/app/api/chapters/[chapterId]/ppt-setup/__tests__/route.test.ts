import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth, mockMayAccess, mockAuthorize } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockMayAccess = vi.fn();
  const mockAuthorize = vi.fn();
  const mockPrisma = {
    chapter: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth, mockMayAccess, mockAuthorize };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));

import { GET, PATCH } from "../route";

const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const OTHER_CHAPTER_ID = "d9a46c82-7e3a-4b8f-a234-1234567890ab";

function makeGetRequest(chapterId: string): NextRequest {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/ppt-setup`);
}

function makePatchRequest(chapterId: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/ppt-setup`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function makeParams(chapterId: string) {
  return { params: Promise.resolve({ chapterId }) };
}

function mockSession(chapterId: string = CHAPTER_ID, role = "CHAPTER_ADMIN", planKeys: string[] = []) {
  mockAuth.mockResolvedValue({
    user: { id: "u1", role, chapterId, planKeys },
  });
}

describe("GET /api/chapters/[chapterId]/ppt-setup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMayAccess.mockResolvedValue(true);
    // Domain fixture; current actor/module authority is proved separately on real PG.
    mockAuthorize.mockImplementation(async (session, chapterId) => {
      if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
      if (session.user.role !== "SUPER_ADMIN" && !(await mockMayAccess(session.user, chapterId))) return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
      return { ok: true };
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      preferredDeckType: "WELCOME",
      pptLayoutOption: "EXECUTIVE_VIEW",
      pptSetupCompletedAt: null,
    });
  });

  it("returns type, layout, and completion after live paid authorization", async () => {
    mockSession(CHAPTER_ID, "CHAPTER_ADMIN", []);
    const response = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "ppt.read");
    const json = await response.json();
    expect(json).toEqual({
      chapterId: CHAPTER_ID,
      preferredDeckType: "WELCOME",
      pptLayoutOption: "EXECUTIVE_VIEW",
      pptSetupCompletedAt: null,
    });
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const response = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(401);
  });

  it("returns 403 for a CHAPTER_ADMIN of a different chapter", async () => {
    mockSession(OTHER_CHAPTER_ID);
    mockMayAccess.mockResolvedValue(false);
    const response = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(403);
  });
});

describe("PATCH /api/chapters/[chapterId]/ppt-setup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMayAccess.mockResolvedValue(true);
    // Domain fixture; current actor/module authority is proved separately on real PG.
    mockAuthorize.mockImplementation(async (session, chapterId) => {
      if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
      if (session.user.role !== "SUPER_ADMIN" && !(await mockMayAccess(session.user, chapterId))) return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
      return { ok: true };
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ pptSetupCompletedAt: null });
    mockPrisma.chapter.update.mockResolvedValue({
      id: CHAPTER_ID,
      preferredDeckType: "INTRO",
      pptLayoutOption: "MEMBER_VIEW",
      pptSetupCompletedAt: new Date("2026-08-19T00:00:00.000Z"),
    });
  });

  it("persists type, layout, and complete after live paid authorization", async () => {
    mockSession(CHAPTER_ID, "CHAPTER_ADMIN", []);
    const response = await PATCH(
      makePatchRequest(CHAPTER_ID, {
        preferredDeckType: "INTRO",
        pptLayoutOption: "MEMBER_VIEW",
        complete: true,
      }),
      makeParams(CHAPTER_ID),
    );
    expect(response.status).toBe(200);
    expect(mockAuthorize).toHaveBeenCalledWith(expect.anything(), CHAPTER_ID, "ppt.edit");
    expect(mockPrisma.chapter.update).toHaveBeenCalled();
    const data = mockPrisma.chapter.update.mock.calls[0][0].data;
    expect(data.preferredDeckType).toBe("INTRO");
    expect(data.pptLayoutOption).toBe("MEMBER_VIEW");
    expect(data.pptSetupCompletedAt).toBeInstanceOf(Date);
  });

  it("rejects an unknown deck type with 400", async () => {
    mockSession();
    const response = await PATCH(
      makePatchRequest(CHAPTER_ID, { preferredDeckType: "PARTY" }),
      makeParams(CHAPTER_ID),
    );
    expect(response.status).toBe(400);
    expect(mockPrisma.chapter.update).not.toHaveBeenCalled();
  });
});
