// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/lib/auth-utils";

const url = process.env.BNI_GUARD_TEST_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, session: null as { user: { id: string; role: string; chapterId: string | null; memberId?: string | null; planKeys: string[] } } | null }));
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_GUARD_TEST_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } }); return { prisma: state.db }; });
vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));

import { GET as rootGet, POST as rootPost } from "../route";
import { GET as ordersGet } from "../orders/route";
import { GET as orderGet, PUT as orderPut, DELETE as orderDelete } from "../[orderId]/route";
import { POST as publish } from "../[orderId]/publish/route";
import { POST as randomize } from "../[orderId]/randomize/route";
import { POST as importCsv } from "../import-csv/route";
import { GET as defaultsGet, PUT as defaultsPut } from "../layout-defaults/route";
import { GET as powerGet, POST as powerPost } from "../power-team/route";
import { DELETE as powerDelete } from "../power-team/[memberId]/route";

const suite = url ? describe : describe.skip;
const db = () => state.db!;
let chapterId: string, foreignChapterId: string, orderId: string, foreignOrderId: string, memberId: string;
let admin: NonNullable<typeof state.session>, revoked: NonNullable<typeof state.session>, plain: NonNullable<typeof state.session>, runner: NonNullable<typeof state.session>, operator: NonNullable<typeof state.session>;
const handlers = [
  { label: "root GET", method: "GET", handler: rootGet }, { label: "root POST", method: "POST", handler: rootPost },
  { label: "orders GET", method: "GET", handler: ordersGet }, { label: "order GET", method: "GET", handler: orderGet },
  { label: "order PUT", method: "PUT", handler: orderPut }, { label: "order DELETE", method: "DELETE", handler: orderDelete },
  { label: "publish POST", method: "POST", handler: publish }, { label: "randomize POST", method: "POST", handler: randomize },
  { label: "import POST", method: "POST", handler: importCsv }, { label: "defaults GET", method: "GET", handler: defaultsGet },
  { label: "defaults PUT", method: "PUT", handler: defaultsPut }, { label: "power GET", method: "GET", handler: powerGet },
  { label: "power POST", method: "POST", handler: powerPost }, { label: "power DELETE", method: "DELETE", handler: powerDelete },
] as const;
function request(method: string, body: unknown = {}) { return new NextRequest("https://fixture.invalid/seating", { method, headers: { "content-type": "application/json" }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) }); }
function params(id = chapterId, selectedOrderId = orderId) { return { params: Promise.resolve({ chapterId: id, orderId: selectedOrderId, memberId }) }; }

suite.sequential("all seating verbs use live chapter authorization", () => {
  beforeAll(async () => {
    const parsed = new URL(url!);
    if (parsed.hostname !== "127.0.0.1" || parsed.pathname !== "/bni_o_callers_review" || parsed.port !== "55601") throw new Error("Exact owned calendar_integrity fixture required");
    const suffix = randomUUID();
    chapterId = (await db().chapter.create({ data: { name: "Owned guard fixture", slug: `seating-guard-${suffix}` } })).id;
    foreignChapterId = (await db().chapter.create({ data: { name: "Foreign guard fixture", slug: `seating-foreign-${suffix}` } })).id;
    memberId = (await db().member.create({ data: { chapterId, firstName: "Owned", lastName: "Runner", email: `seating-member-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } })).id;
    const role = await db().roleDefinition.create({ data: { chapterId, name: "Showrunner", slug: "showrunner" } });
    await db().chapterDesignation.create({ data: { chapterId, memberId, roleDefinitionId: role.id } });
    const passwordHash = await hashPassword("owned-synthetic-normal-password-123");
    async function account(label: string, role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER", status: "ACTIVE" | "INACTIVE" = "ACTIVE", linkedMemberId?: string) {
      const user = await db().user.create({ data: { email: `seating-${label}-${suffix}@fixture.invalid`, firstName: "Owned", lastName: label, role, status, passwordHash, chapterId: role === "SUPER_ADMIN" ? null : chapterId, ...(linkedMemberId ? { memberId: linkedMemberId } : {}) } });
      return { user: { id: user.id, role, chapterId: user.chapterId, memberId: user.memberId, planKeys: ["ppt"] } };
    }
    admin = await account("admin", "SUPER_ADMIN"); revoked = await account("revoked", "SUPER_ADMIN", "INACTIVE"); plain = await account("plain", "LT_MEMBER"); runner = await account("runner", "LT_MEMBER", "ACTIVE", memberId); operator = await account("operator", "CHAPTER_ADMIN");
    const ppt = await db().module.upsert({ where: { key: "ppt" }, update: {}, create: { key: "ppt", name: "Owned PPT fixture" } });
    await db().chapterModuleSubscription.create({ data: { chapterId, moduleId: ppt.id, currentPeriodStart: new Date(Date.now() - 86_400_000), currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000) } });
    orderId = (await db().seatingOrder.create({ data: { chapterId, status: "DRAFT" } })).id;
    foreignOrderId = (await db().seatingOrder.create({ data: { chapterId: foreignChapterId, status: "DRAFT" } })).id;
  });
  afterAll(async () => { await db().$disconnect(); });

  it.each(handlers)("$label denies anonymous before domain work", async ({ method, handler }) => { state.session = null; expect((await handler(request(method), params())).status).toBe(401); });
  it.each(handlers)("$label denies a live-revoked actor despite old privileged session claims", async ({ method, handler }) => {
    state.session = revoked;
    const before = await db().seatingOrder.create({ data: { chapterId, status: "DRAFT" } });
    expect((await handler(request(method), params(chapterId, before.id))).status).toBe(403);
    expect(await db().seatingOrder.findUniqueOrThrow({ where: { id: before.id } })).toEqual(before);
  });
  it.each(handlers)("$label denies foreign chapter for a plain LT account", async ({ method, handler }) => { state.session = plain; expect((await handler(request(method), params(foreignChapterId, foreignOrderId))).status).toBe(403); });
  it.each(handlers)("$label denies own chapter when the current LT lacks the action", async ({ method, handler }) => { state.session = plain; expect((await handler(request(method), params())).status).toBe(403); });
  it.each([{ label: "root", handler: rootGet }, { label: "orders", handler: ordersGet }, { label: "order", handler: orderGet }])("$label retains own paid operator and Showrunner reads", async ({ handler }) => { for (const actor of [admin, operator, runner]) { state.session = actor; expect((await handler(request("GET"), params())).status).toBe(200); } });
  it.each([{ method: "GET", handler: orderGet }, { method: "PUT", handler: orderPut }, { method: "DELETE", handler: orderDelete }, { method: "POST", handler: publish }, { method: "POST", handler: randomize }])("$method rejects a foreign nested order for authorized SA", async ({ method, handler }) => { state.session = admin; expect((await handler(request(method), params(chapterId, foreignOrderId))).status).toBe(404); });
});
