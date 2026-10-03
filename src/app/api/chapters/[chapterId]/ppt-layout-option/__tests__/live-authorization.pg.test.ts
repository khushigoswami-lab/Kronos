// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/lib/auth-utils";
const url = process.env.BNI_GUARD_TEST_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, session: null as { user: { id: string; role: string; chapterId: string | null; memberId?: string | null; planKeys: string[] } } | null }));
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_GUARD_TEST_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } }); return { prisma: state.db }; });
vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));
import { GET as rangeGet } from "../../data-range/route";
import { GET as layoutGet, PATCH as layoutPatch } from "../route";
const suite = url ? describe : describe.skip;
const db = () => state.db!;
let chapterId: string, foreignChapterId: string, unpaidChapterId: string;
let admin: NonNullable<typeof state.session>, revoked: NonNullable<typeof state.session>, plain: NonNullable<typeof state.session>, runner: NonNullable<typeof state.session>, operator: NonNullable<typeof state.session>, unpaidOperator: NonNullable<typeof state.session>;
const handlers = [{ label: "range GET", method: "GET", handler: rangeGet }, { label: "layout GET", method: "GET", handler: layoutGet }, { label: "layout PATCH", method: "PATCH", handler: layoutPatch }] as const;
function request(method: string, invalid = false) { return new NextRequest("https://fixture.invalid/range", { method, headers: { "content-type": "application/json" }, ...(method === "GET" ? {} : { body: invalid ? "invalid body" : JSON.stringify({ pptLayoutOption: "MEMBER_VIEW" }) }) }); }
function params(id = chapterId) { return { params: Promise.resolve({ chapterId: id }) }; }
suite.sequential("paid data-range and layout action boundary", () => {
  beforeAll(async () => {
    const parsed = new URL(url!); if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55601" || parsed.pathname !== "/bni_o_callers_review") throw Error("Exact owned reviewer fixture required");
    const suffix = randomUUID(); async function chapter(label: string) { return (await db().chapter.create({ data: { name: `Owned range ${label}`, slug: `range-${label}-${suffix}` } })).id; }
    chapterId = await chapter("paid"); foreignChapterId = await chapter("foreign"); unpaidChapterId = await chapter("unpaid");
    const member = await db().member.create({ data: { chapterId, firstName: "Owned", lastName: "Runner", email: `range-member-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } });
    const role = await db().roleDefinition.create({ data: { chapterId, name: "Showrunner", slug: "showrunner" } }); await db().chapterDesignation.create({ data: { chapterId, memberId: member.id, roleDefinitionId: role.id } });
    for (const month of ["2026-07", "2026-10"]) await db().monthlyScore.create({ data: { chapterId, memberId: member.id, month, attendanceScore: 0, attendanceRate: 0, oneToOneScore: 0, oneToOnePerWeek: 0, ceuScore: 0, ceuPerWeek: 0, referralScore: 0, referralsPerWeek: 0, tyfcbScore: 0, tyfcbRatio: 0, visitorScore: 0, visitorCount: 0, sponsorScore: 0, sponsorCount: 0, totalScore: 0, colorStatus: "GREY", scoringRulesVersion: "owned-fixture" } });
    const passwordHash = await hashPassword("owned-range-normal-password-123");
    async function account(label: string, role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER", id = chapterId, status: "ACTIVE" | "INACTIVE" = "ACTIVE", memberId?: string) { const user = await db().user.create({ data: { email: `range-${label}-${suffix}@fixture.invalid`, firstName: "Owned", lastName: label, passwordHash, role, status, chapterId: role === "SUPER_ADMIN" ? null : id, memberId: memberId ?? null } }); return { user: { id: user.id, role, chapterId: user.chapterId, memberId: user.memberId, planKeys: [] as string[] } }; }
    admin = await account("admin", "SUPER_ADMIN"); revoked = await account("revoked", "SUPER_ADMIN", chapterId, "INACTIVE"); plain = await account("plain", "LT_MEMBER"); operator = await account("operator", "CHAPTER_ADMIN"); runner = await account("runner", "LT_MEMBER", chapterId, "ACTIVE", member.id); unpaidOperator = await account("unpaid", "CHAPTER_ADMIN", unpaidChapterId); unpaidOperator.user.planKeys = ["ppt", "traffic-lights"];
    for (const key of ["ppt", "traffic-lights"]) { const fixtureModule = await db().module.upsert({ where: { key }, update: {}, create: { key, name: "Owned module fixture" } }); await db().chapterModuleSubscription.create({ data: { chapterId, moduleId: fixtureModule.id, currentPeriodStart: new Date(Date.now() - 86400000), currentPeriodEnd: new Date(Date.now() + 30 * 86400000) } }); }
  });
  afterAll(async () => { await db().$disconnect(); });
  it.each(handlers)("$label denies anonymous before domain", async ({ method, handler }) => { state.session = null; expect((await handler(request(method, true), params())).status).toBe(401); });
  it.each(handlers)("$label denies current inactive actor despite old privileged claims before any mutation", async ({ method, handler }) => { state.session = revoked; const before = await db().chapter.findUniqueOrThrow({ where: { id: chapterId } }); expect((await handler(request(method), params())).status).toBe(403); expect(await db().chapter.findUniqueOrThrow({ where: { id: chapterId } })).toEqual(before); });
  it.each(handlers)("$label denies foreign chapter for current plain LT", async ({ method, handler }) => { state.session = plain; state.session.user.planKeys = ["ppt"]; expect((await handler(request(method), params(foreignChapterId))).status).toBe(403); });
  it.each(handlers)("$label denies missing current entitlement despite stale paid session claim", async ({ method, handler }) => { state.session = unpaidOperator; const before = await db().chapter.findUniqueOrThrow({ where: { id: unpaidChapterId } }); expect((await handler(request(method), params(unpaidChapterId))).status).toBe(403); expect(await db().chapter.findUniqueOrThrow({ where: { id: unpaidChapterId } })).toEqual(before); });
  it.each([{ method: "GET", handler: layoutGet }, { method: "PATCH", handler: layoutPatch }])("layout $method denies plain LT without current PPT action", async ({ method, handler }) => { state.session = plain; state.session.user.planKeys = ["ppt"]; expect((await handler(request(method), params())).status).toBe(403); });
  it("paid SA/CA/LT/Showrunner range reads retain exact real month result without relying on session plans", async () => { for (const actor of [admin, operator, plain, runner]) { state.session = actor; state.session.user.planKeys = []; const response = await rangeGet(request("GET"), params()); expect(response.status).toBe(200); expect((await response.json()).data).toMatchObject({ hasData: true, earliestMonth: "2026-07", latestMonth: "2026-10", recommended: { startMonth: "2026-05", endMonth: "2026-10" } }); } });
  it("paid current SA/CA/Showrunner read and save preset with empty stale session plan list", async () => { for (const actor of [admin, operator, runner]) { state.session = actor; state.session.user.planKeys = []; expect((await layoutGet(request("GET"), params())).status).toBe(200); const response = await layoutPatch(request("PATCH"), params()); expect(response.status).toBe(200); expect(await response.json()).toEqual({ chapterId, pptLayoutOption: "MEMBER_VIEW" }); } });
});