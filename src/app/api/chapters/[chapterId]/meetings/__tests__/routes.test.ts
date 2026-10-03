import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const {
  mockPrisma,
  mockAuth,
  mockAuthorizeChapterAction,
  mockSendPostMeetingReportEmail,
  mockCreateNotification,
  mockResolveWhatsApp,
} = vi.hoisted(() => {
  const mockAuth = vi.fn();
  const mockAuthorizeChapterAction = vi.fn();
  const mockSendPostMeetingReportEmail = vi.fn();
  const mockCreateNotification = vi.fn();
  const mockResolveWhatsApp = vi.fn();
  const mockPrisma = {
    chapter: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    meetingCompletion: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    member: { findMany: vi.fn() },
    attendanceRecord: { findMany: vi.fn() },
    rawActivityData: { findMany: vi.fn() },
    presidentTodo: { groupBy: vi.fn() },
  };
  return {
    mockPrisma,
    mockAuth,
    mockAuthorizeChapterAction,
    mockSendPostMeetingReportEmail,
    mockCreateNotification,
    mockResolveWhatsApp,
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/authorization/chapter-action", () => ({
  authorizeChapterAction: mockAuthorizeChapterAction,
}));
vi.mock("@/lib/email", () => ({
  sendPostMeetingReportEmail: mockSendPostMeetingReportEmail,
}));
vi.mock("@/lib/notifications/create-notification", () => ({
  createNotification: mockCreateNotification,
}));
vi.mock("@/lib/whatsapp/credentials", () => ({
  resolveWhatsAppCredentials: mockResolveWhatsApp,
}));
vi.mock("@/lib/whatsapp/cloud-api", () => ({
  sendWhatsAppTemplate: vi.fn(),
  WHATSAPP_TEMPLATE_POST_MEETING: "bni_post_meeting_report",
}));

import { POST } from "../complete/route";
import { GET } from "../reports/route";
import { POST as DISTRIBUTE_POST } from "../reports/distribute/route";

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
  mockReportAuthorization();
  mockAuth.mockResolvedValue({
    user: { id: "u1", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockResolvedValue({ memberId: null, member: null });
}

function mockPlainMemberSession() {
  mockReportAuthorization({ userId: 'u2', memberId: 'm1', reportCanManage: false, reportCanViewRoleHolders: false });
  mockAuth.mockResolvedValue({
    user: { id: "u2", role: "CHAPTER_ADMIN", chapterId: CHAPTER_ID },
  });
  mockPrisma.user.findUnique.mockResolvedValue({
    memberId: "m1",
    member: { designations: [] },
  });
}

function mockReportAuthorization(overrides: Record<string, unknown> = {}) {
  mockAuthorizeChapterAction.mockResolvedValue({
    ok: true,
    actor: {
      userId: "u1",
      role: "CHAPTER_ADMIN",
      chapterId: CHAPTER_ID,
      memberId: null,
      capabilities: ["meeting.report.read"],
      permissionRevision: "live-revision",
      reportCanManage: true,
      reportCanViewRoleHolders: true,
      ...overrides,
    },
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
    mockAuthorizeChapterAction.mockResolvedValue({ ok: false, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) });
    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/complete`, "POST", {
        meetingDate: MEETING_DATE,
      }),
      makeParams(),
    );
    expect(res.status).toBe(403);
  });

  it("POST auto-distributes once when the completion has no reportGeneratedAt", async () => {
    mockPrisma.meetingCompletion.upsert.mockResolvedValue({
      id: "mc-1",
      meetingDate: new Date(`${MEETING_DATE}T00:00:00.000Z`),
      completedBy: "u1",
      completedAt: new Date(),
      reportGeneratedAt: null,
    });
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID,
      name: "Kronos",
      users: [{ id: "u1", email: "president@example.com", status: "ACTIVE" }],
    });
    mockPrisma.member.findMany.mockResolvedValue([]);
    mockPrisma.attendanceRecord.findMany.mockResolvedValue([]);
    mockPrisma.rawActivityData.findMany.mockResolvedValue([]);
    mockPrisma.meetingCompletion.findUnique.mockResolvedValue({
      id: "mc-1",
      completedBy: "u1",
      completedAt: new Date(),
      reportGeneratedAt: null,
    });
    mockPrisma.presidentTodo.groupBy.mockResolvedValue([]);
    mockSendPostMeetingReportEmail.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue({});
    mockResolveWhatsApp.mockResolvedValue(null);

    const res = await POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/complete`, "POST", {
        meetingDate: MEETING_DATE,
      }),
      makeParams(),
    );

    expect(res.status).toBe(200);
    expect(mockSendPostMeetingReportEmail).toHaveBeenCalledTimes(1);
    expect(mockPrisma.meetingCompletion.update).toHaveBeenCalled();
  });
});

describe("meetings/reports route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockManagerSession();
    mockReportAuthorization();
    mockPrisma.member.findMany.mockResolvedValue([
      {
        id: "m1",
        firstName: "Jane",
        lastName: "Doe",
        company: "Acme",
        profile: {
          profileToken: "token-1",
          displayFirstName: "Jane",
          displayLastName: "Doe",
          companyName: "Acme",
          presentingCategory: "Consulting",
        },
        profileSubmissions: [{ status: "APPROVED" }],
      },
      {
        id: "m2",
        firstName: "Bob",
        lastName: "Smith",
        company: "Beta",
        profile: {
          profileToken: "token-2",
          displayFirstName: "Bob",
          displayLastName: "Smith",
          companyName: "Beta",
          presentingCategory: null,
        },
        profileSubmissions: [],
      },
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
      {
        memberId: "m2",
        reportType: "CURRENT_MONTH",
        oneToOnes: 1,
        referralsGiven: 2,
        referralsReceived: 1,
        visitorsInvited: 0,
        tyfcbValue: 100,
        rawRowData: null,
      },
    ]);
    mockPrisma.meetingCompletion.findUnique.mockResolvedValue(null);
    mockPrisma.presidentTodo.groupBy.mockResolvedValue([
      { isCompleted: true, _count: { _all: 2 } },
      { isCompleted: false, _count: { _all: 3 } },
    ]);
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
    expect(json.report.summary.referralsGivenTotal).toBe(7);
    expect(json.report.summary.attendance.present).toBe(2);
    expect(json.report.extras.roleCompletion).toEqual({ completed: 2, open: 3, total: 5 });
    expect(json.report.extras.missingDataAlerts).toHaveLength(1);
    expect(json.canManage).toBe(true);
    expect(mockAuthorizeChapterAction).toHaveBeenCalledWith(
      expect.anything(),
      CHAPTER_ID,
      "meeting.report.read",
    );
  });

  it("GET requires meetingDate", async () => {
    const res = await GET(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/reports`),
      makeParams(),
    );
    expect(res.status).toBe(400);
  });

  it("GET forces a live plain member to their own audience even when president is requested", async () => {
    mockPlainMemberSession();
    mockReportAuthorization({
      userId: "u2",
      role: "CHAPTER_ADMIN",
      memberId: "m1",
      reportCanManage: false,
      reportCanViewRoleHolders: false,
    });
    const res = await GET(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meetings/reports?meetingDate=${MEETING_DATE}&audience=president`,
      ),
      makeParams(),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.canManage).toBe(false);
    expect(json.report.members).toEqual([
      expect.objectContaining({ memberId: "m1" }),
    ]);
  });

  it("GET returns the central denial before report data queries", async () => {
    mockAuthorizeChapterAction.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const res = await GET(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meetings/reports?meetingDate=${MEETING_DATE}`,
      ),
      makeParams(),
    );

    expect(res.status).toBe(403);
    expect(mockPrisma.member.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.attendanceRecord.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.rawActivityData.findMany).not.toHaveBeenCalled();
  });

  it("GET returns VP audience with summary, missing data alerts, and member table", async () => {
    const res = await GET(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meetings/reports?meetingDate=${MEETING_DATE}&audience=vp`,
      ),
      makeParams(),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.report.summary.referralsGivenTotal).toBe(7);
    expect(json.report.members).toHaveLength(2);
    expect(json.report.extras.missingDataAlerts).toEqual([
      {
        memberId: "m2",
        name: "Bob Smith",
        company: "Beta",
        missingFields: ["presentingCategory"],
      },
    ]);
    expect(json.report.extras.roleCompletion).toBeUndefined();
    expect(json.report.extras.highlights).toBeUndefined();
  });

  it("GET returns LT audience with summary, role completion, and highlights", async () => {
    const res = await GET(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meetings/reports?meetingDate=${MEETING_DATE}&audience=lt`,
      ),
      makeParams(),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.report.summary.referralsGivenTotal).toBe(7);
    expect(json.report.members).toEqual([]);
    expect(json.report.extras.roleCompletion).toEqual({ completed: 2, open: 3, total: 5 });
    expect(json.report.extras.highlights).toContain("Jane Doe led referrals given with 5");
    expect(json.report.extras.missingDataAlerts).toBeUndefined();
  });

  it("GET returns member audience with only the current user's member row", async () => {
    mockPlainMemberSession();
    mockReportAuthorization({
      userId: "u2",
      role: "CHAPTER_ADMIN",
      memberId: "m1",
      reportCanManage: false,
      reportCanViewRoleHolders: false,
    });
    const res = await GET(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meetings/reports?meetingDate=${MEETING_DATE}&audience=member`,
      ),
      makeParams(),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.report.members).toHaveLength(1);
    expect(json.report.members[0].memberId).toBe("m1");
    expect(json.report.extras.highlights).toContain("Jane Doe led referrals given with 5");
    expect(json.report.extras.roleCompletion).toBeUndefined();
    expect(json.report.extras.missingDataAlerts).toBeUndefined();
  });

  it("GET returns summary only for member audience when the user is not mapped", async () => {
    const res = await GET(
      makeRequest(
        `http://x/api/chapters/${CHAPTER_ID}/meetings/reports?meetingDate=${MEETING_DATE}&audience=member`,
      ),
      makeParams(),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.report.summary.referralsGivenTotal).toBe(7);
    expect(json.report.members).toEqual([]);
    expect(json.report.extras).toEqual({});
  });
});

describe("meetings/reports/distribute route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockManagerSession();
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID,
      name: "Kronos",
      users: [
        { email: "president@example.com" },
        { email: "admin@example.com" },
        { email: "president@example.com" },
      ],
    });
    mockPrisma.member.findMany.mockResolvedValue([
      {
        id: "m1",
        firstName: "Jane",
        lastName: "Doe",
        company: "Acme",
        profile: {
          profileToken: "token-1",
          displayFirstName: "Jane",
          displayLastName: "Doe",
          companyName: "Acme",
          presentingCategory: "Consulting",
        },
        profileSubmissions: [{ status: "APPROVED" }],
      },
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
    mockPrisma.meetingCompletion.findUnique.mockResolvedValue({
      id: "mc-1",
      completedBy: "u1",
      completedAt: new Date(`${MEETING_DATE}T08:00:00.000Z`),
      reportGeneratedAt: null,
    });
    mockPrisma.meetingCompletion.update.mockResolvedValue({
      id: "mc-1",
      completedBy: "u1",
      completedAt: new Date(`${MEETING_DATE}T08:00:00.000Z`),
      reportGeneratedAt: new Date(`${MEETING_DATE}T09:00:00.000Z`),
    });
    mockPrisma.presidentTodo.groupBy.mockResolvedValue([]);
    mockSendPostMeetingReportEmail.mockResolvedValue(undefined);
    mockCreateNotification.mockResolvedValue({});
    mockResolveWhatsApp.mockResolvedValue(null);
  });

  it("POST rejects unauthenticated users", async () => {
    mockAuth.mockResolvedValue(null);
    mockAuthorizeChapterAction.mockResolvedValue({ ok: false, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) });

    const res = await DISTRIBUTE_POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/reports/distribute`, "POST", {
        meetingDate: MEETING_DATE,
      }),
      makeParams(),
    );

    expect(res.status).toBe(401);
    expect(mockSendPostMeetingReportEmail).not.toHaveBeenCalled();
  });

  it("POST rejects users who cannot manage the meeting", async () => {
    mockPlainMemberSession();

    const res = await DISTRIBUTE_POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/reports/distribute`, "POST", {
        meetingDate: MEETING_DATE,
      }),
      makeParams(),
    );

    expect(res.status).toBe(403);
    expect(mockSendPostMeetingReportEmail).not.toHaveBeenCalled();
  });

  it("POST emails the aggregated report to chapter admins and stamps reportGeneratedAt", async () => {
    const res = await DISTRIBUTE_POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/reports/distribute`, "POST", {
        meetingDate: MEETING_DATE,
      }),
      makeParams(),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.sentTo).toEqual(["president@example.com", "admin@example.com"]);
    expect(json.reportGeneratedAt).toBeTruthy();
    expect(mockSendPostMeetingReportEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["president@example.com", "admin@example.com"],
        chapterName: "Kronos",
        meetingDate: MEETING_DATE,
        report: expect.objectContaining({
          summary: expect.objectContaining({
            referralsGivenTotal: 5,
            visitorsTotal: 1,
          }),
        }),
      }),
    );
    expect(mockPrisma.meetingCompletion.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { chapterId_meetingDate: expect.objectContaining({ chapterId: CHAPTER_ID }) },
        data: { reportGeneratedAt: expect.any(Date) },
      }),
    );
  });

  it("POST includes active same-chapter member-linked viewers without designations", async () => {
    mockPrisma.chapter.findUnique.mockResolvedValue({
      id: CHAPTER_ID,
      name: "Kronos",
      users: [
        { email: "president@example.com", status: "ACTIVE", memberId: null, member: null },
        {
          email: "member-viewer@example.com",
          status: "ACTIVE",
          memberId: "m2",
          member: { designations: [] },
        },
        {
          email: "inactive-viewer@example.com",
          status: "INACTIVE",
          memberId: "m3",
          member: { designations: [] },
        },
      ],
    });

    const res = await DISTRIBUTE_POST(
      makeRequest(`http://x/api/chapters/${CHAPTER_ID}/meetings/reports/distribute`, "POST", {
        meetingDate: MEETING_DATE,
      }),
      makeParams(),
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.sentTo).toEqual([
      "president@example.com",
      "member-viewer@example.com",
    ]);
    expect(mockSendPostMeetingReportEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["president@example.com", "member-viewer@example.com"],
      }),
    );
  });
});
