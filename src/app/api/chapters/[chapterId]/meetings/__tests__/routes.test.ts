import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockAuth } = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockPrisma = {
    user: { findUnique: vi.fn() },
    meetingCompletion: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
    },
    member: { findMany: vi.fn() },
    attendanceRecord: { findMany: vi.fn() },
    rawActivityData: { findMany: vi.fn() },
  };
  return { mockPrisma, mockAuth };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));

import { POST } from "../complete/route";
import { GET } from "../reports/route";

const CHAPTER_ID = "chapter-1";
const MEETING_DATE = "2026-05-14";

function makeParams(chapterId = CHAPTER_ID) {
  return { params: Promise.resolve({ chapterId }) };
}

function makeRequest(url: string, method = "GET", body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function mockManagerSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockResolvedValue({ memberId: null, member: null });
}

function mockPlainMemberSession() {
  mockAuth.mockResolvedValue({
    user: { id: "u2", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockResolvedValue({
    memberId: "m1",
    member: { designations: [] },
  });
}

describe("meetings/complete route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockManagerSession();
  });

  it("POST marks meeting complete for managers", async () => {
    const completedAt = new Date();
    mockPrisma.meetingCompletion.upsert.mockResolvedValue({
      id: "mc-1",
      meetingDate: new Date(`${MEETING_DATE}T00:00:00.000Z`),
      completedBy: "u1",
      completedAt,
      reportGeneratedAt: completedAt,
    });

    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/complete`, "POST", {
        meetingDate: MEETING_DATE,
      }),
      makeParams(),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.data.meetingDate).toBe(MEETING_DATE);
    expect(mockPrisma.meetingCompletion.upsert).toHaveBeenCalled();
  });

  it("POST rejects plain members", async () => {
    mockPlainMemberSession();
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/complete`, "POST", {
        meetingDate: MEETING_DATE,
      }),
      makeParams(),
    );
    expect(res.status).toBe(403);
  });
});

describe("meetings/reports route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockManagerSession();
    mockPrisma.member.findMany.mockResolvedValue([
      { id: "m1", firstName: "Jane", lastName: "Doe", company: "Acme" },
    ]);
    mockPrisma.attendanceRecord.findMany.mockResolvedValue([]);
    mockPrisma.rawActivityData.findMany.mockResolvedValue([
      {
        memberId: "m1",
        reportType: "CURRENT_MONTH",
        oneToOnes: 2,
        referralsGiven: 5,
        referralsReceived: 3,
        visitorsInvited: 1,
        tyfcbValue: 500,
        rawRowData: null,
      },
    ]);
    mockPrisma.meetingCompletion.findUnique.mockResolvedValue(null);
  });

  it("GET returns aggregated report", async () => {
    const res = await GET(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meetings/reports?meetingDate=${MEETING_DATE}`,
      ),
      makeParams(),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.report.summary.meetingDate).toBe(MEETING_DATE);
    expect(json.report.summary.referralsGivenTotal).toBe(5);
    expect(json.report.summary.attendance.present).toBe(1);
    expect(json.canManage).toBe(true);
  });

  it("GET requires meetingDate", async () => {
    const res = await GET(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/reports`),
      makeParams(),
    );
    expect(res.status).toBe(400);
  });

  it("GET allows plain members to view", async () => {
    mockPlainMemberSession();
    const res = await GET(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meetings/reports?meetingDate=${MEETING_DATE}`,
      ),
      makeParams(),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.canManage).toBe(false);
  });
});
