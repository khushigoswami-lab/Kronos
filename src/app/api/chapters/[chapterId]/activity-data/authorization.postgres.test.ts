// @vitest-environment node
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

const url = process.env.BNI_ACTIVITY_AUTH_TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (
    target.hostname !== "127.0.0.1" ||
    target.pathname !== "/bni_activity_auth_review" ||
    process.env.DATABASE_URL !== url
  ) {
    throw new Error("Activity route authorization tests require their exact isolated loopback datasource");
  }
}

const state = vi.hoisted(() => ({
  session: null as { user: { id: string; role: string } } | null,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));
vi.mock("@/lib/scoring/calculator", () => ({
  calculateMemberScore: vi.fn().mockResolvedValue(null),
  storeMonthlyScore: vi.fn(),
  storeNoDataScore: vi.fn(),
  calculateChapterScores: vi.fn().mockResolvedValue([]),
}));

import { GET as activityGet, POST as activityPost } from "./route";
import { POST as batchPost } from "./batch/route";
import { GET as tokenGet, POST as tokenPost } from "../public-token/route";

const suite = url ? describe : describe.skip;
let ownedChapterId: string;
let foreignChapterId: string;
let ownedMemberId: string;
let foreignMemberId: string;
let adminSession: NonNullable<typeof state.session>;
let linkedLtSession: NonNullable<typeof state.session>;

const params = (chapterId: string) => ({ params: Promise.resolve({ chapterId }) });
const activityPayload = (memberId: string) => ({
  memberId,
  reportMonth: "2026-10",
  reportType: "MONTHLY",
  attendanceRate: 100,
  attendanceCount: 4,
  totalMeetings: 4,
  referralsGiven: 2,
  referralsReceived: 1,
  oneToOnes: 3,
  weeksInPeriod: 4,
  ceus: 1,
  visitorsInvited: 1,
  tyfcbValue: 100,
  tyfcbCurrency: "INR",
  sponsorships: 0,
});
const post = (path: string, body: unknown) => new NextRequest(`https://fixture.invalid${path}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

suite.sequential("activity and public-token routes use live explicit-chapter authority", () => {
  beforeAll(async () => {
    const suffix = randomUUID();
    await prisma.platformSettings.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", gracePeriodDays: 2, pagePlanMap: {} },
      update: { gracePeriodDays: 2, pagePlanMap: {} },
    });
    const traffic = await prisma.module.upsert({
      where: { key: "traffic-lights" },
      create: { key: "traffic-lights", name: "Synthetic traffic fixture" },
      update: {},
    });
    const owned = await prisma.chapter.create({ data: { name: "Owned activity fixture", slug: `owned-activity-${suffix}`, publicToken: `owned-token-${suffix}` } });
    const foreign = await prisma.chapter.create({ data: { name: "Foreign activity fixture", slug: `foreign-activity-${suffix}`, publicToken: `foreign-token-${suffix}` } });
    ownedChapterId = owned.id;
    foreignChapterId = foreign.id;
    const [ownedMember, foreignMember] = await Promise.all([
      prisma.member.create({ data: { chapterId: owned.id, firstName: "Owned", lastName: "Member", email: `owned-member-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date("2026-01-01") } }),
      prisma.member.create({ data: { chapterId: foreign.id, firstName: "Foreign", lastName: "Member", email: `foreign-member-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date("2026-01-01") } }),
    ]);
    ownedMemberId = ownedMember.id;
    foreignMemberId = foreignMember.id;
    const [admin, linkedLt] = await Promise.all([
      prisma.user.create({ data: { email: `owned-ca-${suffix}@fixture.invalid`, passwordHash: "synthetic-only", firstName: "Owned", lastName: "Admin", role: "CHAPTER_ADMIN", chapterId: owned.id } }),
      prisma.user.create({ data: { email: `linked-lt-${suffix}@fixture.invalid`, passwordHash: "synthetic-only", firstName: "Linked", lastName: "Lt", role: "LT_MEMBER", chapterId: owned.id, memberId: ownedMember.id } }),
    ]);
    adminSession = { user: { id: admin.id, role: "CHAPTER_ADMIN" } };
    linkedLtSession = { user: { id: linkedLt.id, role: "LT_MEMBER" } };
    await prisma.chapterModuleSubscription.create({ data: {
      chapterId: owned.id, moduleId: traffic.id,
      currentPeriodStart: new Date(Date.now() - 86_400_000),
      currentPeriodEnd: new Date(Date.now() + 86_400_000),
    } });
  });

  afterAll(async () => { await prisma.$disconnect(); });

  it("lets a current owned CA write only owned activity data through traffic-lights.edit", async () => {
    state.session = adminSession;
    const response = await activityPost(post(`/api/chapters/${ownedChapterId}/activity-data`, activityPayload(ownedMemberId)), params(ownedChapterId));
    expect(response.status).toBe(201);
    expect(await prisma.rawActivityData.count({ where: { chapterId: ownedChapterId, memberId: ownedMemberId, importedBy: adminSession.user.id } })).toBe(1);
  });

  it("denies the same live CA on a foreign chapter before raw-activity mutation", async () => {
    state.session = adminSession;
    const before = await prisma.rawActivityData.count({ where: { chapterId: foreignChapterId } });
    const response = await activityPost(post(`/api/chapters/${foreignChapterId}/activity-data`, activityPayload(foreignMemberId)), params(foreignChapterId));
    expect(response.status).toBe(403);
    expect(await prisma.rawActivityData.count({ where: { chapterId: foreignChapterId } })).toBe(before);
  });

  it("keeps the linked LT's paid traffic read but denies both single and batch edit before writes", async () => {
    state.session = linkedLtSession;
    expect((await activityGet(new NextRequest(`https://fixture.invalid/api/chapters/${ownedChapterId}/activity-data`), params(ownedChapterId))).status).toBe(200);
    const before = await prisma.rawActivityData.count({ where: { chapterId: ownedChapterId } });
    expect((await activityPost(post(`/api/chapters/${ownedChapterId}/activity-data`, activityPayload(ownedMemberId)), params(ownedChapterId))).status).toBe(403);
    expect((await batchPost(post(`/api/chapters/${ownedChapterId}/activity-data/batch`, { reportMonth: "2026-10", reportType: "MONTHLY", data: [activityPayload(ownedMemberId)] }), params(ownedChapterId))).status).toBe(403);
    expect(await prisma.rawActivityData.count({ where: { chapterId: ownedChapterId } })).toBe(before);
  });

  it("requires settings.manage for token read and rotation without exposing a foreign token", async () => {
    state.session = adminSession;
    const ownRead = await tokenGet(new NextRequest(`https://fixture.invalid/api/chapters/${ownedChapterId}/public-token`), params(ownedChapterId));
    expect(ownRead.status).toBe(200);
    const initial = (await ownRead.json()).publicToken;
    const ownRotate = await tokenPost(post(`/api/chapters/${ownedChapterId}/public-token`, {}), params(ownedChapterId));
    expect(ownRotate.status).toBe(200);
    const rotated = (await ownRotate.json()).publicToken;
    expect(rotated).not.toBe(initial);

    const foreignBefore = await prisma.chapter.findUniqueOrThrow({ where: { id: foreignChapterId }, select: { publicToken: true } });
    const foreign = await tokenPost(post(`/api/chapters/${foreignChapterId}/public-token`, {}), params(foreignChapterId));
    expect(foreign.status).toBe(403);
    expect(await prisma.chapter.findUniqueOrThrow({ where: { id: foreignChapterId }, select: { publicToken: true } })).toEqual(foreignBefore);
  });
});
