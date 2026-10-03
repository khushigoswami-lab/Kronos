// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { session, email, notification, whatsapp, credentials, db } = vi.hoisted(() => ({
  session: vi.fn(), email: vi.fn(), notification: vi.fn(), whatsapp: vi.fn(), credentials: vi.fn(),
  db: {
    user: { findUnique: vi.fn() }, chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn() }, attendanceRecord: { findMany: vi.fn() },
    rawActivityData: { findMany: vi.fn() }, presidentTodo: { groupBy: vi.fn() },
    meetingCompletion: { upsert: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  },
}));
vi.mock("@/lib/auth", () => ({ auth: session }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/email", () => ({ sendPostMeetingReportEmail: email }));
vi.mock("@/lib/notifications/create-notification", () => ({ createNotification: notification }));
vi.mock("@/lib/whatsapp/cloud-api", () => ({
  sendWhatsAppTemplate: whatsapp, WHATSAPP_TEMPLATE_POST_MEETING: "post_meeting_report",
}));
vi.mock("@/lib/whatsapp/credentials", () => ({ resolveWhatsAppCredentials: credentials }));

import { completeMeetingSchema } from "@/lib/validations/post-meeting";
import { POST as complete } from "@/app/api/chapters/[chapterId]/meetings/complete/route";
import { POST as distribute } from "@/app/api/chapters/[chapterId]/meetings/reports/distribute/route";
import { distributePostMeetingReport } from "@/lib/reports/distribute-post-meeting";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const invalidDates = [
  "2026-02-31", "2026-04-31", "2026-13-01", "2026-01-00", "2026-02-29",
  "2026-2-01", "2026-02-01T00:00:00.000Z", "2026-02-01\n",
];
const params = () => ({ params: Promise.resolve({ chapterId }) });
const request = (meetingDate: string) => new NextRequest(`http://localhost/api/chapters/${chapterId}/meetings/complete`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meetingDate }),
});

function expectNoDataOrDelivery() {
  for (const call of [
    db.member.findMany, db.attendanceRecord.findMany,
    db.rawActivityData.findMany, db.presidentTodo.groupBy, db.meetingCompletion.upsert,
    db.meetingCompletion.findUnique, db.meetingCompletion.update,
    email, notification, whatsapp, credentials,
  ]) expect(call).not.toHaveBeenCalled();
  // Authorization may load the live chapter, but the report query selects its name.
  expect(db.chapter.findUnique.mock.calls.filter(([query]) => query.select?.name)).toHaveLength(0);
}

beforeEach(() => {
  vi.resetAllMocks();
  session.mockResolvedValue({ user: { id: "calendar-operator", role: "SUPER_ADMIN", chapterId } });
  db.user.findUnique.mockResolvedValue({
    id: "calendar-operator", role: "SUPER_ADMIN", status: "ACTIVE", chapterId,
    memberId: null, allowedPages: [], updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  });
  db.chapter.findUnique.mockResolvedValue({
    id: chapterId, name: "Calendar Fixture", status: "ACTIVE", settings: {},
    updatedAt: new Date("2026-10-03T00:00:00.000Z"),
    whatsappPhoneNumberId: null, whatsappTokenCiphertext: null, whatsappTokenIv: null,
    users: [{ id: "calendar-operator", email: "calendar@example.invalid", status: "ACTIVE" }],
  });
  db.member.findMany.mockResolvedValue([]);
  db.attendanceRecord.findMany.mockResolvedValue([]);
  db.rawActivityData.findMany.mockResolvedValue([]);
  db.presidentTodo.groupBy.mockResolvedValue([]);
  const completion = {
    id: "completion-fixture", meetingDate: new Date("2028-02-29T00:00:00.000Z"),
    completedBy: "calendar-operator", completedAt: new Date("2026-10-03T00:00:00.000Z"),
    reportGeneratedAt: new Date("2026-10-03T00:01:00.000Z"),
  };
  db.meetingCompletion.upsert.mockResolvedValue(completion);
  db.meetingCompletion.findUnique.mockResolvedValue(completion);
  credentials.mockResolvedValue(null);
});

describe("completion and distribution calendar integrity", () => {
  it.each(invalidDates)("completion schema rejects %j", (meetingDate) => {
    expect(completeMeetingSchema.safeParse({ meetingDate }).success).toBe(false);
  });

  it.each(invalidDates)("complete handler rejects %j without a completion write or delivery", async (date) => {
    expect((await complete(request(date), params())).status).toBe(400);
    expectNoDataOrDelivery();
  });

  it.each(invalidDates)("distribution handler rejects %j without report queries or delivery", async (date) => {
    expect((await distribute(request(date), params())).status).toBe(400);
    expectNoDataOrDelivery();
  });

  it.each(invalidDates)("direct distribution rejects %j before any report/provider operation", async (date) => {
    await expect(distributePostMeetingReport({ chapterId, meetingDateIso: date })).rejects.toMatchObject({ status: 400 });
    expectNoDataOrDelivery();
  });

  it("valid leap-day completion stores the same day returned to the caller", async () => {
    const response = await complete(request("2028-02-29"), params());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { meetingDate: "2028-02-29" } });
    expect(db.meetingCompletion.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId_meetingDate: { chapterId, meetingDate: new Date("2028-02-29T00:00:00.000Z") } },
      create: expect.objectContaining({ chapterId, meetingDate: new Date("2028-02-29T00:00:00.000Z") }),
    }));
    expect(email).not.toHaveBeenCalled();
  });

  it("valid distribution keeps query, delivered report label and completion date aligned", async () => {
    const response = await distribute(request("2028-02-29"), params());
    expect(response.status).toBe(200);
    expect(email).toHaveBeenCalledWith(expect.objectContaining({
      meetingDate: "2028-02-29", report: expect.objectContaining({ summary: expect.objectContaining({ meetingDate: "2028-02-29" }) }),
    }));
    expect(db.attendanceRecord.findMany).toHaveBeenCalledWith({
      where: { chapterId, meetingDate: new Date("2028-02-29T00:00:00.000Z") }, select: { memberId: true, status: true },
    });
    expect(db.meetingCompletion.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId_meetingDate: { chapterId, meetingDate: new Date("2028-02-29T00:00:00.000Z") } },
    }));
  });
});
