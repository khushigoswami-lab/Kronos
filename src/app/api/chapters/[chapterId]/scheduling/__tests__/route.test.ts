import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// Mocks — vi.hoisted ensures these are initialised before vi.mock factories
// run (vi.mock is hoisted to the top of the file by the transformer).
// ---------------------------------------------------------------------------

const { mockPrisma, mockAuth, mockMayAccess } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockMayAccess = vi.fn();
  const mockPrisma = {
    chapter: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth, mockMayAccess };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/chapter-api-access", () => ({ userMayAccessChapterRoute: mockMayAccess }));
// Domain fixtures stub typed policy; live role/action checks use the owned PG suite.
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session: { user?: { id: string; role: string } } | null, chapterId: string) => {
    if (!session?.user) return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    if (session.user.role !== "SUPER_ADMIN" && !(await mockMayAccess(session.user, chapterId))) return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
    return { ok: true, actor: { userId: session.user.id, chapterId, capabilities: ["member.read", "settings.manage", "chapter.manage"] } };
  }),
}));

// ---------------------------------------------------------------------------
// Import the route handlers under test (after mocks are registered)
// ---------------------------------------------------------------------------

import { GET, PATCH } from "../route";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";
const OTHER_CHAPTER_ID = "d9a46c82-7e3a-4b8f-a234-1234567890ab";

function makeGetRequest(chapterId: string): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${chapterId}/scheduling`,
    { method: "GET" },
  );
}

function makePatchRequest(chapterId: string, body: unknown): NextRequest {
  return new NextRequest(
    `http://localhost/api/chapters/${chapterId}/scheduling`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

function makeParams(chapterId: string) {
  return { params: Promise.resolve({ chapterId }) };
}

function mockSession(chapterId: string = CHAPTER_ID, role = "CHAPTER_ADMIN") {
  mockAuth.mockResolvedValue({
    user: {
      id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
      role,
      chapterId,
    },
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("GET /api/chapters/:chapterId/scheduling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMayAccess.mockResolvedValue(true);
    mockSession();
  });

  it("returns the slip-cutoff fields for the chapter", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    });

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    });
  });

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(res.status).toBe(401);
  });

  it("returns 403 when a chapter admin accesses another chapter", async () => {
    mockSession(OTHER_CHAPTER_ID);
    mockMayAccess.mockResolvedValue(false);

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(res.status).toBe(403);
  });

  it("allows SUPER_ADMIN to read any chapter", async () => {
    mockSession(OTHER_CHAPTER_ID, "SUPER_ADMIN");
    mockPrisma.chapter.findUnique.mockResolvedValue({
      slipCutoffDayOffset: 0,
      slipCutoffTimeOfDay: "09:00",
    });

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(res.status).toBe(200);
  });

  it("returns 404 when the chapter does not exist", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue(null);

    const res = await GET(makeGetRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(res.status).toBe(404);
  });
});

describe("PATCH /api/chapters/:chapterId/scheduling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMayAccess.mockResolvedValue(true);
    mockSession();
  });

  it("updates both fields when both are provided", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.chapter.update.mockResolvedValue({
      slipCutoffDayOffset: -2,
      slipCutoffTimeOfDay: "18:00",
    });

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, {
        slipCutoffDayOffset: -2,
        slipCutoffTimeOfDay: "18:00",
      }),
      makeParams(CHAPTER_ID),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      slipCutoffDayOffset: -2,
      slipCutoffTimeOfDay: "18:00",
    });

    const updateCall = mockPrisma.chapter.update.mock.calls[0][0];
    expect(updateCall.where).toEqual({ id: CHAPTER_ID });
    expect(updateCall.data).toEqual({
      slipCutoffDayOffset: -2,
      slipCutoffTimeOfDay: "18:00",
    });
  });

  it("updates only the dayOffset when only it is provided", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.chapter.update.mockResolvedValue({
      slipCutoffDayOffset: -3,
      slipCutoffTimeOfDay: "21:30",
    });

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: -3 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(200);

    const updateCall = mockPrisma.chapter.update.mock.calls[0][0];
    expect(updateCall.data).toEqual({ slipCutoffDayOffset: -3 });
    expect(updateCall.data.slipCutoffTimeOfDay).toBeUndefined();
  });

  it("updates only the timeOfDay when only it is provided", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.chapter.update.mockResolvedValue({
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "07:45",
    });

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffTimeOfDay: "07:45" }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(200);

    const updateCall = mockPrisma.chapter.update.mock.calls[0][0];
    expect(updateCall.data).toEqual({ slipCutoffTimeOfDay: "07:45" });
    expect(updateCall.data.slipCutoffDayOffset).toBeUndefined();
  });

  // Boundary values: dayOffset
  it("accepts dayOffset = -7 (lower boundary)", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.chapter.update.mockResolvedValue({
      slipCutoffDayOffset: -7,
      slipCutoffTimeOfDay: "21:30",
    });

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: -7 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(200);
  });

  it("accepts dayOffset = 0 (upper boundary)", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.chapter.update.mockResolvedValue({
      slipCutoffDayOffset: 0,
      slipCutoffTimeOfDay: "21:30",
    });

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: 0 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(200);
  });

  it("returns 400 for dayOffset = -8 (below range)", async () => {
    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: -8 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
    expect(mockPrisma.chapter.update).not.toHaveBeenCalled();
  });

  it("returns 400 for dayOffset = 1 (above range)", async () => {
    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: 1 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 for non-integer dayOffset", async () => {
    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: -1.5 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
  });

  // Boundary values: timeOfDay regex
  it("accepts timeOfDay = '00:00' (lower boundary)", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.chapter.update.mockResolvedValue({
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "00:00",
    });

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffTimeOfDay: "00:00" }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(200);
  });

  it("accepts timeOfDay = '23:59' (upper boundary)", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.chapter.update.mockResolvedValue({
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "23:59",
    });

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffTimeOfDay: "23:59" }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(200);
  });

  it("returns 400 for timeOfDay = '24:00' (hour out of range)", async () => {
    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffTimeOfDay: "24:00" }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
    expect(mockPrisma.chapter.update).not.toHaveBeenCalled();
  });

  it("returns 400 for timeOfDay = '21:5' (single-digit minute)", async () => {
    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffTimeOfDay: "21:5" }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 for timeOfDay = 'ab:cd' (non-numeric)", async () => {
    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffTimeOfDay: "ab:cd" }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 when wrong type is supplied (string for dayOffset)", async () => {
    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: "-1" }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(400);
  });

  it("returns 401 when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: -1 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 when a chapter admin patches another chapter", async () => {
    mockSession(OTHER_CHAPTER_ID);
    mockMayAccess.mockResolvedValue(false);

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: -1 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(403);
  });

  it("allows SUPER_ADMIN to patch any chapter", async () => {
    mockSession(OTHER_CHAPTER_ID, "SUPER_ADMIN");
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.chapter.update.mockResolvedValue({
      slipCutoffDayOffset: -1,
      slipCutoffTimeOfDay: "21:30",
    });

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: -1 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(200);
  });

  it("returns 404 when chapter does not exist", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue(null);

    const res = await PATCH(
      makePatchRequest(CHAPTER_ID, { slipCutoffDayOffset: -1 }),
      makeParams(CHAPTER_ID),
    );
    expect(res.status).toBe(404);
    expect(mockPrisma.chapter.update).not.toHaveBeenCalled();
  });
});
