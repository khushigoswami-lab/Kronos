import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { mockPrisma, mockAuth, mockAuthorizeChapterAction } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockAuthorizeChapterAction = vi.fn();
  const mockPrisma = {
    chapter: {
      findUnique: vi.fn(),
    },
    member: {
      findMany: vi.fn(),
    },
  };
  return { mockPrisma, mockAuth, mockAuthorizeChapterAction };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));

import { GET } from "../route";

const CHAPTER_ID = "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11";

function makeRequest(chapterId: string): NextRequest {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/drop-off`);
}

function makeParams(chapterId: string) {
  return { params: Promise.resolve({ chapterId }) };
}

function memberRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "m1",
    firstName: "First",
    lastName: "Last",
    company: "Co",
    status: "ACTIVE",
    joinDate: new Date("2026-01-10"),
    droppedAt: null,
    connectedByMemberId: null,
    ...overrides,
  };
}

describe("GET /api/chapters/[chapterId]/drop-off", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({ user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID } });
    mockAuthorizeChapterAction.mockImplementation((session: { user?: unknown } | null) =>
      Promise.resolve(
        session?.user
          ? { ok: true, actor: { userId: "u1" } }
          : { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) },
      ),
    );
    mockPrisma.chapter.findUnique.mockResolvedValue({ id: CHAPTER_ID });
    mockPrisma.member.findMany.mockResolvedValue([]);
  });

  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    const response = await GET(makeRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(401);
  });

  it("returns 403 for a CHAPTER_ADMIN of another chapter", async () => {
    mockAuth.mockResolvedValue({
      user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: "other-chapter" },
    });
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });
    const response = await GET(makeRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(403);
  });

  it("returns 404 for a missing chapter", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue(null);
    const response = await GET(makeRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(404);
  });

  it("aggregates joined vs dropped counts (ON_LEAVE is not a drop)", async () => {
    mockPrisma.member.findMany.mockResolvedValue([
      memberRow({ id: "a", status: "ACTIVE", firstName: "A" }),
      memberRow({ id: "b", status: "INACTIVE", firstName: "B", droppedAt: new Date("2026-07-02") }),
      memberRow({ id: "c", status: "ON_LEAVE", firstName: "C" }),
    ]);

    const response = await GET(makeRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    expect(response.status).toBe(200);
    const json = await response.json();

    expect(json.summary).toEqual({
      active: 1,
      onLeave: 1,
      joinedTotal: 3,
      droppedTotal: 1,
      netTotal: 2,
    });
  });

  it("buckets joined and dropped into the rolling 12-month view", async () => {
    const now = new Date();
    const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    mockPrisma.member.findMany.mockResolvedValue([
      memberRow({ id: "a", joinDate: now, firstName: "A" }),
      memberRow({
        id: "b",
        status: "INACTIVE",
        firstName: "B",
        droppedAt: now,
        joinDate: new Date(now.getFullYear() - 2, 0, 1),
      }),
    ]);

    const response = await GET(makeRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    const json = await response.json();

    expect(json.byMonth).toHaveLength(12);
    const current = json.byMonth.find((m: { month: string }) => m.month === thisMonth);
    expect(current).toEqual({ month: thisMonth, joined: 1, dropped: 1 });
    const totalJoined = json.byMonth.reduce(
      (sum: number, m: { joined: number }) => sum + m.joined,
      0,
    );
    expect(totalJoined).toBe(1); // 2-year-old join falls outside the window
  });

  it("resolves connected-by names and lists dropped members newest first", async () => {
    mockPrisma.member.findMany.mockResolvedValue([
      memberRow({ id: "a", firstName: "Alpha", lastName: "One", status: "ACTIVE" }),
      memberRow({
        id: "b",
        firstName: "Beta",
        lastName: "Two",
        status: "INACTIVE",
        droppedAt: new Date("2026-07-02"),
        connectedByMemberId: "a",
      }),
      memberRow({
        id: "c",
        firstName: "Gamma",
        lastName: "Three",
        status: "INACTIVE",
        droppedAt: new Date("2026-05-01"),
      }),
    ]);

    const response = await GET(makeRequest(CHAPTER_ID), makeParams(CHAPTER_ID));
    const json = await response.json();

    expect(json.droppedMembers.map((m: { id: string }) => m.id)).toEqual(["b", "c"]);
    expect(json.droppedMembers[0].connectedByName).toBe("Alpha One");
    expect(json.droppedMembers[1].connectedByName).toBeNull();
    expect(json.activeMembers).toEqual([{ id: "a", name: "Alpha One" }]);
    expect(json.recentJoined).toHaveLength(3);
    const joinedB = json.recentJoined.find((m: { id: string }) => m.id === "b");
    expect(joinedB.connectedByName).toBe("Alpha One");
    expect(joinedB.droppedAt).not.toBeNull();
  });
});
