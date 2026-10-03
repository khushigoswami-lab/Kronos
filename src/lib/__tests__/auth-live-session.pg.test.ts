// @vitest-environment node
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => {
  process.env.NEXTAUTH_SECRET = "native-auth-review-secret-only-not-for-deployment";
  process.env.AUTH_SECRET = process.env.NEXTAUTH_SECRET;
  process.env.AUTH_URL = "http://127.0.0.1:34567";
  return { db: null as PrismaClient | null, headers: new Headers(), writes: [] as string[] };
});
const url = process.env.BNI_AUTH_LIVE_TEST_DATABASE_URL;
if (url && (new URL(url).hostname !== "127.0.0.1" || new URL(url).port !== "54568" || new URL(url).pathname !== "/bni_live_session_review")) throw new Error("Exact owned auth fixture required");
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_AUTH_LIVE_TEST_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } }); state.db.$use(async (params, next) => { if (["create", "createMany", "update", "updateMany", "upsert", "delete", "deleteMany", "executeRaw"].includes(params.action)) state.writes.push(`${params.model}:${params.action}`); return next(params); }); return { prisma: state.db }; });
vi.mock("next/headers", () => ({ headers: async () => state.headers, cookies: async () => { throw new Error("Unexpected cookie write during session read"); } }));
let auth: typeof import("../auth").auth; let handlers: typeof import("../auth").handlers;
import { hasDesignation, resolveChapterUserPermissions } from "../authorization";
const db = () => state.db!;
const password = "Synthetic-credential-proof-2026";
let passwordHash: string;
async function fixture(role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER" = "CHAPTER_ADMIN") {
 const chapter = await db().chapter.create({ data: { name: "Auth fixture", slug: `auth-${randomUUID()}`, seatCeiling: null } });
 const member = await db().member.create({ data: { chapterId: chapter.id, firstName: "Synthetic", lastName: "Member", email: `${randomUUID()}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } });
 const user = await db().user.create({ data: { chapterId: chapter.id, memberId: member.id, email: `${randomUUID()}@fixture.invalid`, passwordHash, firstName: "Synthetic", lastName: "User", role, allowedPages: ["/showrunner"] } });
 return { chapter, member, user };
}
async function signIn(email: string) {
 const jar = new Map<string, string>();
 const retain = (response: Response) => { for (const cookie of response.headers.getSetCookie()) { const pair = cookie.split(";", 1)[0]; jar.set(pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)); } };
 const csrf = await handlers.GET(new NextRequest("http://127.0.0.1:34567/api/auth/csrf")); retain(csrf); const { csrfToken } = await csrf.json();
 const result = await handlers.POST(new NextRequest("http://127.0.0.1:34567/api/auth/callback/credentials", { method: "POST", headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ csrfToken, email, password, callbackUrl: "http://127.0.0.1:34567/dashboard" }).toString() })); retain(result);
 expect([...jar.keys()].some(key => key.includes("session-token"))).toBe(true);
 state.headers = new Headers({ cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; "), host: "127.0.0.1:34567", "x-forwarded-proto": "http" });
 return state.headers.get("cookie");
}
beforeAll(async () => { if (url) { passwordHash = await bcrypt.hash(password, 4); ({ auth, handlers } = await import("../auth")); } });
afterAll(() => db().$disconnect());
describe.skipIf(!url).sequential("real credentials-issued session freshness", () => {
 it.each(["status", "activationPending"] as const)("same signed cookie immediately denies current %s revocation without side effects", async field => {
  const f = await fixture(); const cookie = await signIn(f.user.email); expect((await auth())?.user?.id).toBe(f.user.id);
  await db().user.update({ where: { id: f.user.id }, data: field === "status" ? { status: "INACTIVE" } : { activationPending: true } }); state.writes.length = 0;
  expect((await auth())?.user).toBeUndefined(); expect(state.headers.get("cookie")).toBe(cookie); expect(state.writes).toEqual([]);
 });
 it("same signed SA cookie reflects current downgrade, chapter/member/pages and module expiry", async () => {
  const f = await fixture("SUPER_ADMIN"); await signIn(f.user.email); expect((await auth())?.user?.role).toBe("SUPER_ADMIN");
  const product = await db().module.create({ data: { key: `live-${randomUUID()}`, name: "Synthetic paid module", pricePerMemberPerTenure: 1 } });
  const subscription = await db().chapterModuleSubscription.create({ data: { chapterId: f.chapter.id, moduleId: product.id, currentPeriodStart: new Date(Date.now() - 10000), currentPeriodEnd: new Date(Date.now() + 86400000) } });
  await db().user.update({ where: { id: f.user.id }, data: { role: "LT_MEMBER", allowedPages: ["/members"] } }); state.writes.length = 0;
  const current = await auth(); expect(current?.user).toMatchObject({ role: "LT_MEMBER", chapterId: f.chapter.id, memberId: f.member.id, allowedPages: ["/members"] }); expect(current?.user.planKeys).toContain(product.key);
  await db().chapterModuleSubscription.update({ where: { id: subscription.id }, data: { status: "EXPIRED" } }); state.writes.length = 0;
  expect((await auth())?.user.planKeys).not.toContain(product.key); expect(state.writes).toEqual([]);
 });
 it("same signed cookie removes designation fast-path authority when its member is deactivated", async () => {
  const f = await fixture("LT_MEMBER"); const role = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "Showrunner", slug: "showrunner" } });
  await db().chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.member.id, roleDefinitionId: role.id } }); await signIn(f.user.email);
  expect((await auth())?.user.designations).toContain("showrunner"); await db().member.update({ where: { id: f.member.id }, data: { status: "INACTIVE" } }); state.writes.length = 0;
  expect((await auth())?.user.designations).toEqual([]); expect(state.writes).toEqual([]);
 });
 it("current cookie and direct stale LT claims cannot retain private grants after member deactivation", async () => {
  const f = await fixture("LT_MEMBER"); const role = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "Showrunner", slug: "showrunner" } });
  await db().chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.member.id, roleDefinitionId: role.id } }); await signIn(f.user.email);
  const stale = (await auth())!.user; expect(await hasDesignation(stale, f.chapter.id, "showrunner")).toBe(true); expect((await resolveChapterUserPermissions(stale, f.chapter.id)).canManageShowrunner).toBe(true);
  await db().member.update({ where: { id: f.member.id }, data: { status: "INACTIVE" } }); state.writes.length = 0;
  expect(await hasDesignation((await auth())!.user, f.chapter.id, "showrunner")).toBe(false);
  expect(await hasDesignation(stale, f.chapter.id, "showrunner")).toBe(false);
  expect((await resolveChapterUserPermissions(stale, f.chapter.id)).canManageShowrunner).toBe(false); expect(state.writes).toEqual([]);
 });
 it("a stale designation claim cannot replace current same-chapter active role evidence", async () => {
  const f = await fixture("LT_MEMBER"); const role = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "Showrunner", slug: "showrunner" } });
  await db().chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.member.id, roleDefinitionId: role.id } }); await signIn(f.user.email);
  const stale = (await auth())!.user; await db().roleDefinition.update({ where: { id: role.id }, data: { isActive: false } }); state.writes.length = 0;
  expect(await hasDesignation(stale, f.chapter.id, "showrunner")).toBe(false); expect(state.writes).toEqual([]);
 });
});
