import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// Mocks — vi.hoisted keeps the mock objects stable before vi.mock factories
// run (vi.mock calls are hoisted by the transformer).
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
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mockMayAccess }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: mockAuthorize }));

import { GET, PATCH } from "../route";

const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const OTHER_CHAPTER_ID = "d9a46c82-7e3a-4b8f-a234-1234567890ab";

function makeGetRequest(chapterId: string): NextRequest {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/ppt-layout-option`);
}

function makePatchRequest(chapterId: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/ppt-layout-option`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function makeParams(chapterId: string) {
  return { params: Promise.resolve({ chapterId }) };
}

function mockSession(chapterId: string = CHAPTER_ID, role = "CHAPTER_ADMIN", planKeys = ["ppt"]) {
  mockAuth.mockResolvedValue({
    user: { id: "u1", role, chapterId, planKeys },
  });
}

describe("GET /api/chapters/[chapterId]/ppt-layout-option", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMayAccess.mockResolvedValue(true);
    // Domain fixture only; paid live authority is independently checked on real PG.
    mockAuthorize.mockImplementation(async (session, chapterId) => {
      if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
      if (session.user.role !== "SUPER_ADMIN" && !(await mockMayAccess(session.user, chapterId))) return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
      return { ok: true, actor: { userId: session.user.id, chapterId } };
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({ pptLayoutOption: "EXECUTIVE_VIEW" });
  });

  it("returns the chapter's current option", async () => {
    mockSession();
    const response = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual({ chapterId: CHAPTER_ID, pptLayoutOption: "EXECUTIVE_VIEW" });
    expect(mockPrisma.chapter.findUnique).toHaveBeenCalledWith({
      where: { id: CHAPTER_ID },
      select: { pptLayoutOption: true },
    });
  });

  it("falls back to CUSTOM when the column is null", async () => {
    mockSession();
    mockPrisma.chapter.findUnique.mockResolvedValue({ pptLayoutOption: null });
    const response = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    const json = await response.json();
    expect(json.pptLayoutOption).toBe("CUSTOM");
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

  it("returns 403 when current live PPT entitlement is denied", async () => {
    mockAuthorize.mockResolvedValueOnce({ ok: false, response: Response.json({ error: 'MODULE_REQUIRED' }, { status: 403 }) });
    mockSession(CHAPTER_ID, "CHAPTER_ADMIN", []);
    const response = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(403);
  });

  it("returns 404 for a missing chapter", async () => {
    mockSession();
    mockPrisma.chapter.findUnique.mockResolvedValue(null);
    const response = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(404);
  });
});

describe("PATCH /api/chapters/[chapterId]/ppt-layout-option", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMayAccess.mockResolvedValue(true);
    // Domain fixture only; paid live authority is independently checked on real PG.
    mockAuthorize.mockImplementation(async (session, chapterId) => {
      if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
      if (session.user.role !== "SUPER_ADMIN" && !(await mockMayAccess(session.user, chapterId))) return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
      return { ok: true, actor: { userId: session.user.id, chapterId } };
    });
    mockPrisma.chapter.update.mockResolvedValue({
      id: CHAPTER_ID,
      pptLayoutOption: "MEMBER_VIEW",
    });
  });

  it("persists a valid option", async () => {
    mockSession();
    const response = await PATCH(
      makePatchRequest(CHAPTER_ID, { pptLayoutOption: "MEMBER_VIEW" }),
      makeParams(CHAPTER_ID),
    );
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.pptLayoutOption).toBe("MEMBER_VIEW");
    expect(mockPrisma.chapter.update).toHaveBeenCalledWith({
      where: { id: CHAPTER_ID },
      data: { pptLayoutOption: "MEMBER_VIEW" },
      select: { id: true, pptLayoutOption: true },
    });
  });

  it("rejects an unknown option with 400", async () => {
    mockSession();
    const response = await PATCH(
      makePatchRequest(CHAPTER_ID, { pptLayoutOption: "NEON_VIEW" }),
      makeParams(CHAPTER_ID),
    );
    expect(response.status).toBe(400);
    expect(mockPrisma.chapter.update).not.toHaveBeenCalled();
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const response = await PATCH(
      makePatchRequest(CHAPTER_ID, { pptLayoutOption: "CUSTOM" }),
      makeParams(CHAPTER_ID),
    );
    expect(response.status).toBe(401);
  });

  it("returns 403 when current live PPT entitlement is denied", async () => {
    mockAuthorize.mockResolvedValueOnce({ ok: false, response: Response.json({ error: 'MODULE_REQUIRED' }, { status: 403 }) });
    mockSession(CHAPTER_ID, "CHAPTER_ADMIN", []);
    const response = await PATCH(
      makePatchRequest(CHAPTER_ID, { pptLayoutOption: "CUSTOM" }),
      makeParams(CHAPTER_ID),
    );
    expect(response.status).toBe(403);
  });

  it("lets a SUPER_ADMIN patch any chapter", async () => {
    mockSession(CHAPTER_ID, "SUPER_ADMIN", []);
    const response = await PATCH(
      makePatchRequest(CHAPTER_ID, { pptLayoutOption: "CUSTOM" }),
      makeParams(CHAPTER_ID),
    );
    expect(response.status).toBe(200);
  });
});
