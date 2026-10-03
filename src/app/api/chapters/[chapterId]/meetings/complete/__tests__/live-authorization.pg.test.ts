// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/lib/auth-utils";
const url = process.env.BNI_GUARD_TEST_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, session: null as { user: { id: string; role: string; chapterId: string | null; memberId?: string | null; designations?: string[] } } | null, delivery: vi.fn() }));
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_GUARD_TEST_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } }); return { prisma: state.db }; });
vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));
// Stop at the report delivery boundary; no mail/WhatsApp provider is contacted.
vi.mock("@/lib/reports/distribute-post-meeting", () => ({ distributePostMeetingReport: state.delivery, DistributeError: class extends Error { status = 500; } }));
import { POST as complete } from "../route";
import { POST as distribute } from "../../reports/distribute/route";
const db = () => state.db!;
const suite = url ? describe : describe.skip;
let chapterId: string, foreignChapterId: string, inactiveRoleId: string;
let admin: NonNullable<typeof state.session>, revoked: NonNullable<typeof state.session>, operator: NonNullable<typeof state.session>, president: NonNullable<typeof state.session>, runner: NonNullable<typeof state.session>, inactiveHolder: NonNullable<typeof state.session>, plain: NonNullable<typeof state.session>, unlinked: NonNullable<typeof state.session>;
const params = (id = chapterId) => ({ params: Promise.resolve({ chapterId: id }) });
const request = (meetingDate = "2026-10-03") => new NextRequest("https://fixture.invalid/meeting", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ meetingDate }) });
suite.sequential("meeting completion and distribution live authority", () => {
  beforeAll(async () => {
    const parsed = new URL(url!); if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55601" || parsed.pathname !== "/bni_o_callers_review") throw new Error("Exact owned fixture required");
    const suffix = randomUUID(); chapterId = (await db().chapter.create({ data: { name: "Meeting guard fixture", slug: `meeting-guard-${suffix}` } })).id; foreignChapterId = (await db().chapter.create({ data: { name: "Foreign meeting fixture", slug: `meeting-foreign-${suffix}` } })).id;
    const passwordHash = await hashPassword("normal-owned-fixture-password-123");
    async function account(label: string, role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER", slug?: string, status: "ACTIVE" | "INACTIVE" = "ACTIVE", linked = true) {
      const member = linked && role === "LT_MEMBER" ? await db().member.create({ data: { chapterId, firstName: "Fixture", lastName: label, email: `meeting-member-${label}-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } }) : null;
      if (member && slug) { const definition = await db().roleDefinition.create({ data: { chapterId, name: label, slug } }); await db().chapterDesignation.create({ data: { chapterId, memberId: member.id, roleDefinitionId: definition.id } }); if (label === "inactive-holder") inactiveRoleId = definition.id; }
      const user = await db().user.create({ data: { email: `meeting-${label}-${suffix}@fixture.invalid`, firstName: "Fixture", lastName: label, passwordHash, role, status, chapterId: role === "SUPER_ADMIN" ? null : chapterId, memberId: member?.id ?? null } }); return { user: { id: user.id, role, chapterId: user.chapterId, memberId: user.memberId } };
    }
    admin = await account("admin", "SUPER_ADMIN"); revoked = await account("revoked", "SUPER_ADMIN", undefined, "INACTIVE"); operator = await account("operator", "CHAPTER_ADMIN"); president = await account("president", "LT_MEMBER", "president"); runner = await account("runner", "LT_MEMBER", "showrunner"); inactiveHolder = await account("inactive-holder", "LT_MEMBER", "historical"); plain = await account("plain", "LT_MEMBER"); unlinked = await account("unlinked", "LT_MEMBER", undefined, "ACTIVE", false);
    await db().roleDefinition.update({ where: { id: inactiveRoleId }, data: { isActive: false } });
  });
  beforeEach(() => { state.delivery.mockReset(); state.delivery.mockResolvedValue({ sentTo: 1, reportGeneratedAt: new Date(), resent: false, whatsappSent: false }); });
  afterAll(async () => { await db().$disconnect(); });
  it.each([{ label: "complete", handler: complete }, { label: "distribute", handler: distribute }])("$label denies anonymous and live-revoked operator before writes or delivery", async ({ handler }) => { for (const actor of [null, revoked]) { state.session = actor; const before = await db().meetingCompletion.count({ where: { chapterId } }); expect((await handler(request(), params())).status).toBe(actor ? 403 : 401); expect(await db().meetingCompletion.count({ where: { chapterId } })).toBe(before); expect(state.delivery).not.toHaveBeenCalled(); } });
  it("completion denies cached President claims when the current member is Showrunner-only", async () => { state.session = { user: { ...runner.user, designations: ["president"] } }; expect((await complete(request(), params())).status).toBe(403); expect(state.delivery).not.toHaveBeenCalled(); });
  it("completion denies unlinked LT and foreign chapter for current President", async () => { state.session = unlinked; expect((await complete(request(), params())).status).toBe(403); state.session = president; expect((await complete(request(), params(foreignChapterId))).status).toBe(403); expect(state.delivery).not.toHaveBeenCalled(); });
  it("completion retains current SA/CA/owned active President with exact actor and date", async () => { for (const actor of [admin, operator, president]) { state.session = actor; const response = await complete(request(), params()); expect(response.status).toBe(200); expect((await response.json()).data).toMatchObject({ completedBy: actor.user.id, meetingDate: "2026-10-03" }); } expect(await db().meetingCompletion.count({ where: { chapterId } })).toBe(1); });
  it("distribution denies plain report audience and inactive role holder", async () => { for (const actor of [plain, inactiveHolder]) { state.session = actor; expect((await distribute(request(), params())).status).toBe(403); expect(state.delivery).not.toHaveBeenCalled(); } });
  it("distribution retains any current active holder and unlinked operator, including Showrunner", async () => { for (const actor of [admin, operator, president, runner, unlinked]) { state.session = actor; expect((await distribute(request(), params())).status).toBe(200); } expect(state.delivery).toHaveBeenCalledTimes(5); expect(state.delivery).toHaveBeenLastCalledWith(expect.objectContaining({ chapterId, meetingDateIso: "2026-10-03" })); });
  it("both handlers preserve strict calendar rejection before domain writes/delivery", async () => { state.session = admin; const before = await db().meetingCompletion.count({ where: { chapterId } }); for (const handler of [complete, distribute]) expect((await handler(request("2026-02-31"), params())).status).toBe(400); expect(await db().meetingCompletion.count({ where: { chapterId } })).toBe(before); expect(state.delivery).not.toHaveBeenCalled(); });
});
