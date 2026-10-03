// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
const url = process.env.BNI_PLATFORM_GUARD_TEST_DATABASE_URL;
if (url) {
  const target = new URL(url);
  if (target.hostname !== "127.0.0.1" || target.port !== "54568" || target.pathname !== "/bni_platform_guard_review") throw Error("Exact owned platform fixture required");
}
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, session: null as { user: { id: string; role: string } } | null, queries: [] as string[] }));
vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));
vi.mock("@/lib/prisma", async () => {
  if (!process.env.BNI_PLATFORM_GUARD_TEST_DATABASE_URL) return { prisma: undefined };
  const { PrismaClient } = await import("@prisma/client");
  state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_PLATFORM_GUARD_TEST_DATABASE_URL } } });
  state.db.$use(async (params, next) => { state.queries.push(`${params.model}.${params.action}`); return next(params); });
  return { prisma: state.db };
});
import { GET, PATCH } from "@/app/api/admin/billing-settings/route";
import { POST } from "@/app/api/modules/[id]/sub-features/route";
import { PUT, DELETE } from "@/app/api/modules/[id]/sub-features/[subFeatureId]/route";
const db = () => state.db!;
const actorIds: Record<string, string> = {};
let moduleId: string; let featureId: string; let otherModuleId: string;
function req(method: string, body: unknown = { name: "Owned synthetic feature", tenureMonths: 6 }) { return new NextRequest("http://fixture.invalid/platform", { method, body: JSON.stringify(body) }); }
function calls() {
  const context = { params: Promise.resolve({ id: moduleId, subFeatureId: featureId }) };
  return [() => GET(), () => PATCH(req("PATCH")), () => POST(req("POST"), context), () => PUT(req("PUT"), context), () => DELETE(req("DELETE"), context)];
}
describe.skipIf(!url)("real PostgreSQL platform billing guards", () => {
  beforeAll(async () => {
    for (const [kind, role, status, activationPending] of [
      ["active", "SUPER_ADMIN", "ACTIVE", false], ["inactive", "SUPER_ADMIN", "INACTIVE", false],
      ["pending", "SUPER_ADMIN", "ACTIVE", true], ["downgraded", "LT_MEMBER", "ACTIVE", false],
      ["chapter-admin", "CHAPTER_ADMIN", "ACTIVE", false],
    ] as const) {
      const actor = await db().user.create({ data: { email: `${randomUUID()}@fixture.invalid`, passwordHash: "unusable", firstName: "Synthetic", lastName: kind, role, status, activationPending } });
      actorIds[kind] = actor.id;
    }
    moduleId = (await db().module.create({ data: { key: `fixture-${randomUUID()}`, name: "Owned guard fixture" } })).id;
    otherModuleId = (await db().module.create({ data: { key: `fixture-${randomUUID()}`, name: "Other guard fixture" } })).id;
    featureId = (await db().moduleSubFeature.create({ data: { moduleId, name: "Retained synthetic feature" } })).id;
  });
  afterAll(async () => { await state.db?.$disconnect(); });
  it.each(["inactive", "pending", "downgraded", "chapter-admin", "missing"])("rejects current %s actor despite a cached super-admin claim before all domain queries", async kind => {
    state.session = { user: { id: actorIds[kind] ?? randomUUID(), role: "SUPER_ADMIN" } };
    state.queries = [];
    for (const call of calls()) expect((await call()).status).toBe(403);
    expect(state.queries).toEqual(Array(5).fill("User.findUnique"));
  });
  it("rejects anonymous requests without any database operation", async () => {
    state.session = null; state.queries = [];
    for (const call of calls()) expect((await call()).status).toBe(401);
    expect(state.queries).toEqual([]);
  });
  it("retains real current super-admin settings and sub-feature writes", async () => {
    state.session = { user: { id: actorIds.active, role: "LT_MEMBER" } };
    expect((await GET()).status).toBe(200);
    expect((await PATCH(req("PATCH", { tenureMonths: 7, gracePeriodDays: 3 }))).status).toBe(200);
    expect(await db().platformSettings.findUnique({ where: { id: "singleton" } })).toMatchObject({ tenureMonths: 7, gracePeriodDays: 3, updatedBy: actorIds.active });
    const response = await POST(req("POST"), { params: Promise.resolve({ id: moduleId }) });
    expect(response.status).toBe(201);
    const created = (await response.json()).data;
    const context = { params: Promise.resolve({ id: moduleId, subFeatureId: created.id }) };
    expect((await PUT(req("PUT", { name: "Explicit update" }), context)).status).toBe(200);
    expect(await db().moduleSubFeature.findUnique({ where: { id: created.id } })).toMatchObject({ name: "Explicit update", moduleId });
    expect((await DELETE(req("DELETE"), context)).status).toBe(200);
    expect(await db().moduleSubFeature.findUnique({ where: { id: created.id } })).toBeNull();
  });
  it("retains exact nested ownership for real current super-admin PUT and DELETE", async () => {
    state.session = { user: { id: actorIds.active, role: "SUPER_ADMIN" } };
    const before = await db().moduleSubFeature.findUniqueOrThrow({ where: { id: featureId } });
    const context = { params: Promise.resolve({ id: otherModuleId, subFeatureId: featureId }) };
    expect((await PUT(req("PUT", { name: "Foreign change" }), context)).status).toBe(404);
    expect((await DELETE(req("DELETE"), context)).status).toBe(404);
    expect(await db().moduleSubFeature.findUniqueOrThrow({ where: { id: featureId } })).toEqual(before);
  });
});
