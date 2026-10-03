// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";
const url = process.env.BNI_AUTH_LIVE_TEST_DATABASE_URL;
if (url && (new URL(url).hostname !== "127.0.0.1" || new URL(url).port !== "54568" || new URL(url).pathname !== "/bni_live_session_review")) throw new Error("Exact owned chapter access fixture required");
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, writes: [] as string[] }));
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_AUTH_LIVE_TEST_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } }); state.db.$use(async (params, next) => { if (["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany", "executeRaw"].includes(params.action)) state.writes.push(`${params.model}:${params.action}`); return next(params); }); return { prisma: state.db }; });
import { assertChapterRouteAccess, userMayAccessChapterRoute } from "../chapter-api-access";
const db = () => state.db!;
async function fixture(role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER" = "CHAPTER_ADMIN") {
 const chapter = await db().chapter.create({ data: { name: "Chapter access fixture", slug: `route-${randomUUID()}` } });
 const other = await db().chapter.create({ data: { name: "Other fixture", slug: `route-${randomUUID()}` } });
 const user = await db().user.create({ data: { email: `${randomUUID()}@fixture.invalid`, passwordHash: "blocked", firstName: "Synthetic", lastName: "Reader", role, chapterId: chapter.id } });
 return { chapter, other, user };
}
afterAll(() => db().$disconnect());
describe.skipIf(!url).sequential("live explicit chapter access", () => {
 it("does not trust a forged SUPER_ADMIN caller claim", async () => { const f = await fixture(); state.writes.length = 0; expect(await userMayAccessChapterRoute({ id: f.user.id, role: "SUPER_ADMIN" }, f.other.id)).toBe(false); expect(state.writes).toEqual([]); });
 it.each(["inactive", "pending"])("denies a current %s global admin and requires an existing active target", async stateName => { const f = await fixture("SUPER_ADMIN"); await db().user.update({ where: { id: f.user.id }, data: stateName === "inactive" ? { status: "INACTIVE" } : { activationPending: true } }); state.writes.length = 0; expect(await userMayAccessChapterRoute(f.user, f.chapter.id)).toBe(false); expect(state.writes).toEqual([]); });
 it("allows current global admin only with an explicit existing active chapter", async () => { const f = await fixture("SUPER_ADMIN"); expect(await userMayAccessChapterRoute(f.user, f.other.id)).toBe(true); expect(await userMayAccessChapterRoute(f.user, randomUUID())).toBe(false); expect(await userMayAccessChapterRoute(f.user, "")).toBe(false); await db().chapter.update({ where: { id: f.other.id }, data: { status: "INACTIVE" } }); expect(await userMayAccessChapterRoute(f.user, f.other.id)).toBe(false); });
 it("preserves current LT core read access and immediately observes grant removal", async () => { const f = await fixture("LT_MEMBER"); const grant = await db().userChapterAccess.create({ data: { userId: f.user.id, chapterId: f.other.id, kind: "SUPPORTING" } }); expect(await userMayAccessChapterRoute(f.user, f.chapter.id)).toBe(true); expect(await userMayAccessChapterRoute(f.user, f.other.id)).toBe(true); await db().userChapterAccess.delete({ where: { id: grant.id } }); state.writes.length = 0; expect(await userMayAccessChapterRoute(f.user, f.other.id)).toBe(false); expect(state.writes).toEqual([]); const resolved = await assertChapterRouteAccess(f.user, f.chapter.slug); expect(resolved).toMatchObject({ chapter: { id: f.chapter.id } }); });
});
