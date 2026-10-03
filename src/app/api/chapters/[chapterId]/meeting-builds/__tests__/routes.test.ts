import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockPrisma, mockAuth, mockAuthorize } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockAuthorize = vi.fn();
  const mockPrisma = {
    meetingBuild: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth, mockAuthorize };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorize,
}));

import { GET, POST } from "../route";
import { PATCH } from "../[buildId]/route";

const CHAPTER_ID = "chapter-1";
const BUILD_ID = "build-1";

function makeParams(chapterId = CHAPTER_ID) {
  return { params: Promise.resolve({ chapterId }) };
}

function makeBuildParams(chapterId = CHAPTER_ID, buildId = BUILD_ID) {
  return { params: Promise.resolve({ chapterId, buildId }) };
}

function makeRequest(url: string, method = "GET", body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function mockShowrunnerSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u1", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockAuthorize.mockResolvedValue({
    ok: true,
    actor: {
      userId: "u1",
      role: "LT_MEMBER",
      chapterId: CHAPTER_ID,
      memberId: "m1",
      capabilities: ["meeting.build.read", "meeting.build.edit"],
      permissionRevision: "test",
      isPresident: false,
    },
  });
}

function mockPlainMemberSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u2", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockAuthorize.mockResolvedValue({
    ok: false,
    response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
  });
}

const buildRow = {
  id: BUILD_ID,
  meetingDate: new Date("2026-08-19T00:00:00.000Z"),
  status: "BUILDING",
  startedBy: "u1",
  startedAt: new Date("2026-08-18T08:00:00.000Z"),
  readyBy: null,
  readyAt: null,
  reviewedBy: null,
  reviewedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("meeting-builds routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockShowrunnerSession();
  });

  it("GET lists builds for the chapter", async () => {
    mockPrisma.meetingBuild.findMany.mockResolvedValue([buildRow]);
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`), makeParams());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data).toHaveLength(1);
    expect(json.data[0].meetingDate).toBe("2026-08-19");
    expect(json.data[0].status).toBe("BUILDING");
    expect(json.canManage).toBe(true);
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "meeting.build.read",
    );
  });

  it("keeps a president's central read authority read-only in the response", async () => {
    mockPrisma.meetingBuild.findMany.mockResolvedValue([]);
    mockAuthorize.mockResolvedValue({
      ok: true,
      actor: {
        userId: "u2",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m2",
        capabilities: ["meeting.build.read"],
        permissionRevision: "test",
        isPresident: true,
      },
    });

    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`), makeParams());
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.canManage).toBe(false);
    expect(json.isPresident).toBe(true);
  });

  it("GET returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`), makeParams());
    expect(res.status).toBe(401);
  });

  it("GET returns 403 for users of other chapters", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u3", role: "CHAPTER_ADMIN", chapterId: "other-chapter" },
    });
    mockAuthorize.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`), makeParams());
    expect(res.status).toBe(403);
    expect(mockPrisma.meetingBuild.findMany).not.toHaveBeenCalled();
  });

  it("POST starts a new build (PLANNED → BUILDING)", async () => {
    mockPrisma.meetingBuild.findUnique.mockResolvedValue(null);
    mockPrisma.meetingBuild.upsert.mockResolvedValue(buildRow);
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`, "POST", {
        meetingDate: "2026-08-19",
      }),
      makeParams(),
    );
    expect(res.status).toBe(201);
    expect(mockPrisma.meetingBuild.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          chapterId_meetingDate: {
            chapterId: CHAPTER_ID,
            meetingDate: new Date("2026-08-19T00:00:00.000Z"),
          },
        },
        create: expect.objectContaining({
          status: "BUILDING",
          startedBy: "u1",
          startedAt: expect.any(Date),
        }),
      }),
    );
    expect(mockAuthorize).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "meeting.build.edit",
    );
  });

  it("POST is idempotent for an already-started build", async () => {
    mockPrisma.meetingBuild.findUnique
      .mockResolvedValueOnce({ id: BUILD_ID, status: "READY" })
      .mockResolvedValueOnce(buildRow);
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`, "POST", {
        meetingDate: "2026-08-19",
      }),
      makeParams(),
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.meetingBuild.upsert).not.toHaveBeenCalled();
  });

  it("POST rejects invalid meeting dates", async () => {
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`, "POST", {
        meetingDate: "19-08-2026",
      }),
      makeParams(),
    );
    expect(res.status).toBe(400);
  });

  it("POST returns 403 for plain members", async () => {
    mockPlainMemberSession();
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`, "POST", {
        meetingDate: "2026-08-19",
      }),
      makeParams(),
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.meetingBuild.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.meetingBuild.upsert).not.toHaveBeenCalled();
  });

  it("PATCH advances BUILDING → READY and stamps readyBy", async () => {
    mockPrisma.meetingBuild.findFirst.mockResolvedValue({ id: BUILD_ID, status: "BUILDING" });
    mockPrisma.meetingBuild.update.mockResolvedValue({
      ...buildRow,
      status: "READY",
      readyBy: "u1",
      readyAt: new Date("2026-08-18T09:00:00.000Z"),
    });
    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds/${BUILD_ID}`, "PATCH", {
        status: "READY",
      }),
      makeBuildParams(),
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.meetingBuild.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "READY",
          readyBy: "u1",
          readyAt: expect.any(Date),
        }),
      }),
    );
  });

  it("PATCH rejects illegal transitions", async () => {
    mockPrisma.meetingBuild.findFirst.mockResolvedValue({ id: BUILD_ID, status: "PLANNED" });
    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds/${BUILD_ID}`, "PATCH", {
        status: "REVIEWED",
      }),
      makeBuildParams(),
    );
    expect(res.status).toBe(400);
  });

  it("PATCH returns 404 for unknown builds", async () => {
    mockPrisma.meetingBuild.findFirst.mockResolvedValue(null);
    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds/${BUILD_ID}`, "PATCH", {
        status: "READY",
      }),
      makeBuildParams(),
    );
    expect(res.status).toBe(404);
  });

  it("PATCH returns 403 for plain members", async () => {
    mockPlainMemberSession();
    const res = await PATCH(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds/${BUILD_ID}`, "PATCH", {
        status: "READY",
      }),
      makeBuildParams(),
    );
    expect(res.status).toBe(403);
    expect(mockPrisma.meetingBuild.findFirst).not.toHaveBeenCalled();
    expect(mockPrisma.meetingBuild.update).not.toHaveBeenCalled();
  });
});
