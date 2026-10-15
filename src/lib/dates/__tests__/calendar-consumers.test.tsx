// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { RequestCookiesAdapter } from "next/dist/server/web/spec-extension/adapters/request-cookies";
import { SYNTHETIC_AUTH_SECRET, SYNTHETIC_PIN_SETTINGS, syntheticPinCookie } from "@/test/synthetic-public-auth";

const { session, credentials, whatsapp, notification, db } = vi.hoisted(() => ({
  session: vi.fn(), credentials: vi.fn(), whatsapp: vi.fn(), notification: vi.fn(),
  db: {
    user: { findUnique: vi.fn() }, chapter: { findUnique: vi.fn(), findFirst: vi.fn() },
    member: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn() },
    meetingBuild: { findUnique: vi.fn(), upsert: vi.fn() },
    meetingRegistration: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
  },
}));
vi.mock("@/lib/auth", () => ({ auth: session }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/notifications/create-notification", () => ({ createNotification: notification }));
vi.mock("@/lib/whatsapp/cloud-api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/whatsapp/cloud-api")>(),
  sendWhatsAppTemplate: whatsapp, sendWhatsAppTextMessage: whatsapp,
}));
vi.mock("@/lib/whatsapp/credentials", () => ({ resolveWhatsAppCredentials: credentials }));
vi.mock("@/app/meeting/[token]/[memberId]/MeetingRsvpForm", () => ({ MeetingRsvpForm: () => null }));

import { POST as createBuild } from "@/app/api/chapters/[chapterId]/meeting-builds/route";
import { GET as chapterRegistrations } from "@/app/api/chapters/[chapterId]/meeting-registrations/route";
import { GET as publicRegistration, POST as saveRegistration } from "@/app/api/public/[token]/members/[memberId]/meeting-registration/route";
import { POST as invite } from "@/app/api/chapters/[chapterId]/whatsapp/rsvp-invite/route";
import { POST as notice } from "@/app/api/chapters/[chapterId]/whatsapp/attendance-notice/route";
import MeetingRsvpPage from "@/app/meeting/[token]/[memberId]/page";
import { createMeetingBuildSchema } from "@/lib/validations/showrunner";
import { submitMeetingRegistrationSchema } from "@/lib/validations/meeting-registration";
import { parseMeetingDate } from "@/lib/meeting-registration/next-meeting-date";

const chapterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const memberId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const invalidDates = ["2026-02-31", "2026-04-31", "2026-13-01", "2026-01-00", "2026-02-29", "2026-2-01", "2026-02-01\n"];
const chapterParams = () => ({ params: Promise.resolve({ chapterId }) });
const publicParams = () => ({ params: Promise.resolve({ token: "calendar", memberId }) });
const read = (date: string) => new NextRequest(`http://localhost/calendar?meetingDate=${encodeURIComponent(date)}`, {
  headers: { cookie: syntheticPinCookie(chapterId) },
});
const write = (date: string) => new NextRequest("http://localhost/calendar", {
  method: "POST", headers: { "Content-Type": "application/json", cookie: syntheticPinCookie(chapterId) },
  body: JSON.stringify({ meetingDate: date, response: "ATTENDING", memberId, notificationType: "ABSENCE_2", message: "Fixture notice" }),
});
const consumers = [
  ["meeting build POST", (date: string) => createBuild(write(date), chapterParams())],
  ["chapter registration GET", (date: string) => chapterRegistrations(read(date), chapterParams())],
  ["public registration GET", (date: string) => publicRegistration(read(date), publicParams())],
  ["public registration POST", (date: string) => saveRegistration(write(date), publicParams())],
  ["WhatsApp RSVP POST", (date: string) => invite(write(date), chapterParams())],
  ["WhatsApp attendance POST", (date: string) => notice(write(date), chapterParams())],
] as const;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_SECRET", SYNTHETIC_AUTH_SECRET);
  // Each server-page invocation receives the same signed request-scoped cookie
  // store as the route request. Keep real canAccessPublicChapter enforcement.
  vi.mocked(cookies).mockImplementation(async () => RequestCookiesAdapter.seal(read("2028-02-29").cookies));
  session.mockResolvedValue({ user: { id: "calendar-operator", role: "SUPER_ADMIN", chapterId } });
  db.user.findUnique.mockResolvedValue({
    id: "calendar-operator", role: "SUPER_ADMIN", status: "ACTIVE", chapterId, memberId: null,
    allowedPages: [], updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  });
  const chapter = {
    id: chapterId, name: "Calendar Fixture", slug: "calendar", status: "ACTIVE", settings: SYNTHETIC_PIN_SETTINGS,
    meetingDay: "SATURDAY", membershipFee: 0, currency: "INR", timezone: "Asia/Kolkata",
    slipCutoffTimeOfDay: "23:59", isReferenceChapter: false,
    whatsappPhoneNumberId: null, whatsappTokenCiphertext: null, whatsappTokenIv: null,
    updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  };
  db.chapter.findUnique.mockResolvedValue(chapter);
  db.chapter.findFirst.mockImplementation(async (query) => query.where.slug === "calendar" ? chapter : null);
  const member = { id: memberId, chapterId, firstName: "Calendar", lastName: "Member", company: "Fixture", phone: "910000000000", profile: null };
  db.member.findFirst.mockResolvedValue(member);
  db.member.findUnique.mockResolvedValue(member);
  db.member.findMany.mockResolvedValue([member]);
  db.meetingBuild.findUnique.mockResolvedValue(null);
  db.meetingBuild.upsert.mockImplementation(async (query) => ({
    ...query.create, id: "fixture-build", startedAt: new Date("2026-10-03T00:00:00.000Z"),
    readyAt: null, reviewedAt: null, createdAt: new Date("2026-10-03T00:00:00.000Z"), updatedAt: new Date("2026-10-03T00:00:00.000Z"),
  }));
  db.meetingRegistration.findMany.mockResolvedValue([]);
  db.meetingRegistration.findUnique.mockResolvedValue(null);
  db.meetingRegistration.upsert.mockResolvedValue({ response: "ATTENDING", submittedAt: new Date("2026-10-03T00:00:00.000Z"), updatedAt: new Date("2026-10-03T00:00:00.000Z") });
  credentials.mockResolvedValue(null);
  notification.mockResolvedValue(undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe("remaining meeting date consumers", () => {
  for (const [name, handler] of [
    ["GET", publicRegistration], ["POST", saveRegistration],
  ] as const) {
    it.each(["2026-02-31", "2026-01-01T00:00:00+05:30"])(
      `public RSVP ${name} rejects %j before even resolving its token`,
      async (date) => {
        const response = await handler(name === "GET" ? read(date) : write(date), publicParams());
        expect(db.chapter.findFirst).not.toHaveBeenCalled();
        expect(db.chapter.findUnique).not.toHaveBeenCalled();
        expect(db.member.findFirst).not.toHaveBeenCalled();
        expect(db.meetingRegistration.findUnique).not.toHaveBeenCalled();
        expect(db.meetingRegistration.upsert).not.toHaveBeenCalled();
        expect(credentials).not.toHaveBeenCalled();
        expect(whatsapp).not.toHaveBeenCalled();
        expect(notification).not.toHaveBeenCalled();
        expect(response.status).toBe(400);
      },
    );
    it(`public RSVP ${name} validates an invalid date before an invalid token`, async () => {
      const params = { params: Promise.resolve({ token: "unknown-token", memberId }) };
      const response = await handler(name === "GET" ? read("2026-02-31") : write("2026-02-31"), params);
      expect(response.status).toBe(400);
      expect(db.chapter.findFirst).not.toHaveBeenCalled();
      expect(db.member.findFirst).not.toHaveBeenCalled();
    });
  }

  for (const [name, handler] of consumers) {
    it.each(invalidDates)(`${name} rejects %j before data or provider operations`, async (date) => {
      expect((await handler(date)).status).toBe(400);
      for (const call of [
        db.member.findMany, db.member.findFirst, db.member.findUnique,
        db.meetingBuild.findUnique, db.meetingBuild.upsert,
        db.meetingRegistration.findMany, db.meetingRegistration.findUnique, db.meetingRegistration.upsert,
        credentials, whatsapp, notification,
      ]) expect(call).not.toHaveBeenCalled();
    });
  }

  it.each(invalidDates)("showrunner/registration schemas and registration parser reject %j", (date) => {
    expect(createMeetingBuildSchema.safeParse({ meetingDate: date }).success).toBe(false);
    expect(submitMeetingRegistrationSchema.safeParse({ meetingDate: date, response: "ATTENDING" }).success).toBe(false);
    expect(() => parseMeetingDate(date)).toThrow();
  });

  it.each(invalidDates)("public page falls back to the existing next meeting for %j", async (date) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-03T12:00:00.000Z"));
    const page = await MeetingRsvpPage({ params: publicParams().params, searchParams: Promise.resolve({ date }) });
    expect(page.props.meetingDate).toBe("2026-10-10");
    expect(page.props.meetingDateLabel).toContain("10 October 2026");
    expect(db.meetingRegistration.findUnique).toHaveBeenCalledWith({
      where: { memberId_meetingDate: { memberId, meetingDate: new Date("2026-10-10T00:00:00.000Z") } }, select: { response: true },
    });
  });

  it("valid leap day persists across meeting builds and public registration", async () => {
    const build = await createBuild(write("2028-02-29"), chapterParams());
    expect(build.status).toBe(201);
    expect(await build.json()).toMatchObject({ data: { meetingDate: "2028-02-29" } });
    expect(db.meetingBuild.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ meetingDate: new Date("2028-02-29T00:00:00.000Z") }) }));
    const saved = await saveRegistration(write("2028-02-29"), publicParams());
    expect(saved.status).toBe(200);
    expect(db.meetingRegistration.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ meetingDate: new Date("2028-02-29T00:00:00.000Z") }) }));
    const readBack = await publicRegistration(read("2028-02-29"), publicParams());
    expect(readBack.status).toBe(200);
    expect(await readBack.json()).toMatchObject({ data: { meetingDate: "2028-02-29" } });
    const chapterRead = await chapterRegistrations(read("2028-02-29"), chapterParams());
    expect(chapterRead.status).toBe(200);
    expect(await chapterRead.json()).toMatchObject({ meetingDate: "2028-02-29", publicFormUrl: "/meeting/calendar?date=2028-02-29" });
  });

  it("public page preserves a valid leap-day label and query", async () => {
    const page = await MeetingRsvpPage({ params: publicParams().params, searchParams: Promise.resolve({ date: "2028-02-29" }) });
    expect(page.props.meetingDate).toBe("2028-02-29");
    expect(page.props.meetingDateLabel).toContain("29 February 2028");
    expect(db.meetingRegistration.findUnique).toHaveBeenCalledWith({
      where: { memberId_meetingDate: { memberId, meetingDate: new Date("2028-02-29T00:00:00.000Z") } }, select: { response: true },
    });
  });

  it("valid leap-day WhatsApp invitations retain their date and public RSVP link", async () => {
    credentials.mockResolvedValue({ phoneNumberId: "fixture-phone", accessToken: "fixture-not-a-provider-token" });
    whatsapp.mockResolvedValue({ ok: true, messageId: "fixture-message" });
    const response = await invite(write("2028-02-29"), chapterParams());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ sent: 1, attempted: 1, errors: [] });
    expect(whatsapp).toHaveBeenCalledWith(expect.objectContaining({
      bodyParameters: ["Calendar Fixture", "2028-02-29", "http://localhost/meeting/calendar?date=2028-02-29"],
    }));
    expect(notification).toHaveBeenCalledWith(db, expect.objectContaining({
      chapterId, body: "WhatsApp Cloud API sent 1 RSVP invite for 2028-02-29.",
    }));
  });

  it("valid leap-day attendance notices retain the message and calendar audit label", async () => {
    credentials.mockResolvedValue({ phoneNumberId: "fixture-phone", accessToken: "fixture-not-a-provider-token" });
    whatsapp.mockResolvedValue({ ok: true, messageId: "fixture-message" });
    const response = await notice(write("2028-02-29"), chapterParams());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, messageId: "fixture-message" });
    expect(whatsapp).toHaveBeenCalledWith(expect.objectContaining({ text: "Fixture notice" }));
    expect(notification).toHaveBeenCalledWith(db, expect.objectContaining({
      chapterId, body: "Notice sent to Calendar Member for meeting date 2028-02-29.",
    }));
  });
});
