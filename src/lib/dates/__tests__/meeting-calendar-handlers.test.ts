// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

// Only the external session and persistence boundaries are replaced. Both
// handlers, authorization functions, and report aggregation execute real code.
const { session, db } = vi.hoisted(() => ({
  session: vi.fn(),
  db: {
    user: { findUnique: vi.fn() },
    chapter: { findUnique: vi.fn() },
    member: { findMany: vi.fn(), count: vi.fn() },
    attendanceRecord: { findMany: vi.fn(), deleteMany: vi.fn(), upsert: vi.fn() },
    rawActivityData: { findMany: vi.fn() },
    meetingCompletion: { findUnique: vi.fn() },
    presidentTodo: { groupBy: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/auth", () => ({ auth: session }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { GET as getAttendance, PUT as putAttendance } from "@/app/api/chapters/[chapterId]/attendance/route";
import { GET as getReport } from "@/app/api/chapters/[chapterId]/meetings/reports/route";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const memberId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const routeParams = () => ({ params: Promise.resolve({ chapterId }) });
const invalidDates = [
  "2026-02-31", "2026-04-31", "2026-13-01", "2026-01-00", "2026-02-29",
  "2026-00-01", "2026-01-32", "2026-2-01", "2026-02-1",
  "2026-02-01T00:00:00.000Z", " 2026-02-01", "2026-02-01 ", "2026-02-01\n",
];

function readRequest(date: string, suffix = "attendance") {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/${suffix}?meetingDate=${encodeURIComponent(date)}`);
}

function writeRequest(date: string, status: "PRESENT" | "ABSENT" | "SUB" = "ABSENT") {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/attendance`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meetingDate: date, updates: [{ memberId, status }] }),
  });
}

function expectNoDomainQueriesOrWrites() {
  for (const call of [
    db.member.findMany, db.member.count, db.attendanceRecord.findMany,
    db.attendanceRecord.upsert, db.attendanceRecord.deleteMany,
    db.rawActivityData.findMany, db.meetingCompletion.findUnique,
    db.presidentTodo.groupBy, db.$transaction,
  ]) expect(call).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  session.mockResolvedValue({ user: { id: "calendar-test-operator", role: "SUPER_ADMIN", chapterId } });
  db.user.findUnique.mockResolvedValue({
    id: "calendar-test-operator", role: "SUPER_ADMIN", status: "ACTIVE",
    chapterId, memberId: null, allowedPages: [], updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  });
  db.chapter.findUnique.mockResolvedValue({
    id: chapterId, status: "ACTIVE", settings: {}, updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  });
  db.member.findMany.mockResolvedValue([{
    id: memberId, firstName: "Calendar", lastName: "Member", company: "Fixture",
    phone: null, profile: null, profileSubmissions: [],
  }]);
  db.member.count.mockResolvedValue(1);
  db.attendanceRecord.findMany.mockResolvedValue([{ memberId, status: "ABSENT" }]);
  db.rawActivityData.findMany.mockResolvedValue([]);
  db.meetingCompletion.findUnique.mockResolvedValue(null);
  db.presidentTodo.groupBy.mockResolvedValue([]);
  db.$transaction.mockImplementation(async (callback: (tx: typeof db) => unknown) => callback(db));
});

describe("strict calendar dates in real meeting handlers", () => {
  it.each(invalidDates)("attendance GET rejects %j before domain queries", async (date) => {
    const response = await getAttendance(readRequest(date), routeParams());
    expect(response.status).toBe(400);
    expectNoDomainQueriesOrWrites();
  });

  it.each(invalidDates)("attendance PUT rejects %j before domain queries or mutations", async (date) => {
    const response = await putAttendance(writeRequest(date), routeParams());
    expect(response.status).toBe(400);
    expectNoDomainQueriesOrWrites();
  });

  it.each(invalidDates)("report GET rejects %j before domain queries", async (date) => {
    const response = await getReport(readRequest(date, "meetings/reports"), routeParams());
    expect(response.status).toBe(400);
    expectNoDomainQueriesOrWrites();
  });

  it.each(["2028-02-29", "2026-04-30", "2026-12-31"])("storage, attendance query and report label agree for %s", async (date) => {
    const storedDate = new Date(`${date}T00:00:00.000Z`);
    expect((await putAttendance(writeRequest(date), routeParams())).status).toBe(200);
    expect(db.attendanceRecord.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { memberId_meetingDate: { memberId, meetingDate: storedDate } },
      create: { chapterId, memberId, meetingDate: storedDate, status: "ABSENT", markedByUserId: "calendar-test-operator" },
    }));

    const attendance = await getAttendance(readRequest(date), routeParams());
    expect(attendance.status).toBe(200);
    expect(await attendance.json()).toMatchObject({ meetingDate: date, summary: { absent: 1 } });
    expect(db.attendanceRecord.findMany).toHaveBeenLastCalledWith({
      where: { chapterId, meetingDate: storedDate }, select: { memberId: true, status: true },
    });

    const report = await getReport(readRequest(date, "meetings/reports"), routeParams());
    expect(report.status).toBe(200);
    expect(await report.json()).toMatchObject({ report: { summary: { meetingDate: date, attendance: { absent: 1 } } } });
    expect(db.meetingCompletion.findUnique).toHaveBeenCalledWith({
      where: { chapterId_meetingDate: { chapterId, meetingDate: storedDate } },
      select: { id: true, completedBy: true, completedAt: true, reportGeneratedAt: true },
    });
    expect(db.rawActivityData.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { chapterId, reportMonth: date.slice(0, 7), reportType: { in: ["MONTHLY", "CURRENT_MONTH"] } },
    }));
  });

  it("valid PRESENT updates keep the existing absence-row deletion", async () => {
    const response = await putAttendance(writeRequest("2028-02-29", "PRESENT"), routeParams());
    expect(response.status).toBe(200);
    expect(db.attendanceRecord.deleteMany).toHaveBeenCalledWith({
      where: { memberId, meetingDate: new Date("2028-02-29T00:00:00.000Z") },
    });
    expect(db.attendanceRecord.upsert).not.toHaveBeenCalled();
  });

  it("anonymous attendance and report requests retain authorization denial", async () => {
    session.mockResolvedValue(null);
    expect((await getAttendance(readRequest("2028-02-29"), routeParams())).status).toBe(401);
    expect((await putAttendance(writeRequest("2028-02-29"), routeParams())).status).toBe(401);
    expect((await getReport(readRequest("2028-02-29", "meetings/reports"), routeParams())).status).toBe(401);
    expectNoDomainQueriesOrWrites();
  });
});
