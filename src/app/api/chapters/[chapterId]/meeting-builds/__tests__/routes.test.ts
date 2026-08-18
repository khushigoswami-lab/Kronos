import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockPrisma = {
    user: { findUnique: vi.fn() },
    meetingBuild: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));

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
  mockPrisma.user.findUnique
    .mockResolvedValueOnce({
      memberId: "m1",
      member: { designations: [{ roleDefinition: { slug: "showrunner" } }] },
    })
    .mockResolvedValueOnce({
      memberId: "m1",
      member: { designations: [{ roleDefinition: { slug: "showrunner" } }] },
    });
}

function mockPlainMemberSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u2", role: "LT_MEMBER", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique
    .mockResolvedValueOnce({ memberId: "m2", member: { designations: [] } })
    .mockResolvedValueOnce({ memberId: "m2", member: { designations: [] } });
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
  });

  it("GET returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`), makeParams());
    expect(res.status).toBe(401);
  });

  it("GET returns 403 for users of other chapters", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u3", role: "CHAPTER_ADMIN", chapterId: "other-chapter" },
    });
    const res = await GET(makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meeting-builds`), makeParams());
    expect(res.status).toBe(403);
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
  });
});