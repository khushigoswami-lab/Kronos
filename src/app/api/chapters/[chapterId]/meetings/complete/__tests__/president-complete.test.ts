// Policy results are explicit fixtures; live President ownership is covered by the PG suite.
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: vi.fn(async (session: { user: { id: string } }, chapterId: string) => {
    if (session.user.id === "u-vp") return { ok: false, response: Response.json({ error: "Forbidden" }, { status: 403 }) };
    return { ok: true, actor: { userId: session.user.id, chapterId } };
  }),
}));
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => ({
  mockPrisma: {
    meetingCompletion: {
      upsert: vi.fn(),
    },
    chapterDesignation: {
      count: vi.fn(),
    },
  },
  mockAuth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/reports/distribute-post-meeting", () => ({
  distributePostMeetingReport: vi.fn().mockResolvedValue({
    reportGeneratedAt: new Date("2026-08-20T12:00:00Z"),
  }),
}));

import { POST as completeMeeting } from "../route";

const CHAPTER_ID = "chapter-1";

function makeParams() {
  return { params: Promise.resolve({ chapterId: CHAPTER_ID }) };
}

describe("POST /api/chapters/[chapterId]/meetings/complete - President Authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 403 when user is an LT_MEMBER without President designation (e.g. VP only)", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-vp",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-vp",
        designations: ["vice-president"],
      },
    });

    const req = new NextRequest(
      "http://localhost/api/chapters/chapter-1/meetings/complete",
      {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-20" }),
      },
    );

    const res = await completeMeeting(req, makeParams());
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Forbidden");
  });

  it("allows President to mark meeting complete", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-pres",
        role: "LT_MEMBER",
        chapterId: CHAPTER_ID,
        memberId: "m-pres",
        designations: ["president"],
      },
    });

    mockPrisma.meetingCompletion.upsert.mockResolvedValue({
      id: "comp-1",
      meetingDate: new Date("2026-08-20T00:00:00.000Z"),
      completedBy: "u-pres",
      completedAt: new Date("2026-08-20T10:00:00.000Z"),
      reportGeneratedAt: null,
    });

    const req = new NextRequest(
      "http://localhost/api/chapters/chapter-1/meetings/complete",
      {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-20" }),
      },
    );

    const res = await completeMeeting(req, makeParams());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.id).toBe("comp-1");
  });

  it("allows Chapter Admin operator to mark meeting complete", async () => {
    mockAuth.mockResolvedValue({
      user: {
        id: "u-admin",
        role: "CHAPTER_ADMIN",
        chapterId: CHAPTER_ID,
        memberId: null,
      },
    });

    mockPrisma.meetingCompletion.upsert.mockResolvedValue({
      id: "comp-1",
      meetingDate: new Date("2026-08-20T00:00:00.000Z"),
      completedBy: "u-admin",
      completedAt: new Date("2026-08-20T10:00:00.000Z"),
      reportGeneratedAt: null,
    });

    const req = new NextRequest(
      "http://localhost/api/chapters/chapter-1/meetings/complete",
      {
        method: "POST",
        body: JSON.stringify({ meetingDate: "2026-08-20" }),
      },
    );

    const res = await completeMeeting(req, makeParams());
    expect(res.status).toBe(200);
  });
});
