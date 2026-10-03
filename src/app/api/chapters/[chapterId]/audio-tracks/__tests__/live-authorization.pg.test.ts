// @vitest-environment node
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, readFile, rm, rmdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/lib/auth-utils";
const url = process.env.BNI_GUARD_TEST_DATABASE_URL;
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, session: null as { user: { id: string; role: string; chapterId: string | null; memberId?: string | null } } | null }));
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_GUARD_TEST_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } }); return { prisma: state.db }; });
vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));
import { GET as audioGet, POST as audioPost } from "../route";
import { GET as stream } from "../[trackId]/stream/route";
import { DELETE as audioDelete } from "../[trackId]/route";
import { PUT as profilePut } from "../../members/[id]/profile/route";
import { GET as schedulingGet, PATCH as schedulingPatch } from "../../scheduling/route";
const suite = url ? describe : describe.skip;
const db = () => state.db!;
let chapterId: string, foreignChapterId: string, memberId: string, foreignMemberId: string, directory: string;
let admin: NonNullable<typeof state.session>, revoked: NonNullable<typeof state.session>, plain: NonNullable<typeof state.session>, runner: NonNullable<typeof state.session>, reviewer: NonNullable<typeof state.session>, operator: NonNullable<typeof state.session>;
const bytes = Buffer.from("owned synthetic audio guard fixture");
const handlers = [
  { label: "audio GET", method: "GET", handler: audioGet }, { label: "audio POST", method: "POST", handler: audioPost },
  { label: "audio stream", method: "GET", handler: stream }, { label: "audio DELETE", method: "DELETE", handler: audioDelete },
  { label: "profile PUT", method: "PUT", handler: profilePut }, { label: "scheduling PATCH", method: "PATCH", handler: schedulingPatch },
] as const;
function request(method: string, upload = false) {
  if (upload) { const body = new FormData(); body.append("file", new File([bytes], "owned-fixture.mp3", { type: "audio/mpeg" })); return new NextRequest("https://fixture.invalid/audio", { method, body }); }
  return new NextRequest("https://fixture.invalid/guard", { method, headers: { "content-type": "application/json" }, ...(method === "GET" ? {} : { body: JSON.stringify(method === "PUT" ? { displayFirstName: "Changed Fixture" } : { slipCutoffDayOffset: -3 }) }) });
}
async function track(id = chapterId) {
  const path = join(directory, `${randomUUID()}.mp3`); await writeFile(path, bytes);
  return db().chapterAudioTrack.upsert({ where: { chapterId: id }, create: { chapterId: id, filename: "owned.mp3", filePath: path, mimeType: "audio/mpeg", sizeBytes: bytes.length }, update: { filePath: path } });
}
function params(trackId: string, id = chapterId, selectedMemberId = memberId) { return { params: Promise.resolve({ chapterId: id, trackId, id: selectedMemberId }) }; }
suite.sequential("audio/profile/scheduling current action boundaries", () => {
  beforeAll(async () => {
    const parsed = new URL(url!); if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55601" || parsed.pathname !== "/bni_o_callers_review") throw Error("Exact owned reviewer fixture required");
    directory = await mkdtemp(join(tmpdir(), "bni-residual-owned-")); process.env.AUDIO_UPLOAD_DIR = directory;
    const suffix = randomUUID(); chapterId = (await db().chapter.create({ data: { name: "Residual owned fixture", slug: `residual-own-${suffix}` } })).id; foreignChapterId = (await db().chapter.create({ data: { name: "Residual foreign fixture", slug: `residual-foreign-${suffix}` } })).id;
    async function member(id: string, label: string) { return db().member.create({ data: { chapterId: id, firstName: "Owned", lastName: label, email: `${label}-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } }); }
    memberId = (await member(chapterId, "runner")).id; const reviewerMemberId = (await member(chapterId, "reviewer")).id; foreignMemberId = (await member(foreignChapterId, "foreign")).id;
    for (const [slug, selectedMember] of [["showrunner", memberId], ["vice-president", reviewerMemberId]]) { const role = await db().roleDefinition.create({ data: { chapterId, name: slug, slug } }); await db().chapterDesignation.create({ data: { chapterId, roleDefinitionId: role.id, memberId: selectedMember } }); }
    const passwordHash = await hashPassword("owned-residual-real-password-123");
    async function account(label: string, role: "SUPER_ADMIN" | "CHAPTER_ADMIN" | "LT_MEMBER", status: "ACTIVE" | "INACTIVE" = "ACTIVE", selectedMember?: string) { const user = await db().user.create({ data: { email: `${label}-${suffix}@fixture.invalid`, firstName: "Owned", lastName: label, passwordHash, role, status, chapterId: role === "SUPER_ADMIN" ? null : chapterId, memberId: selectedMember ?? null } }); return { user: { id: user.id, role, chapterId: user.chapterId, memberId: user.memberId } }; }
    admin = await account("admin", "SUPER_ADMIN"); revoked = await account("revoked", "SUPER_ADMIN", "INACTIVE"); plain = await account("plain", "LT_MEMBER"); operator = await account("operator", "CHAPTER_ADMIN"); runner = await account("runner", "LT_MEMBER", "ACTIVE", memberId); reviewer = await account("reviewer", "LT_MEMBER", "ACTIVE", reviewerMemberId);
    const ppt = await db().module.upsert({ where: { key: "ppt" }, update: {}, create: { key: "ppt", name: "Owned PPT" } }); await db().chapterModuleSubscription.create({ data: { chapterId, moduleId: ppt.id, currentPeriodStart: new Date(Date.now() - 86400000), currentPeriodEnd: new Date(Date.now() + 30 * 86400000) } });
  });
  afterAll(async () => { await db().$disconnect(); if (directory) { for (const entry of await readdir(directory, { withFileTypes: true })) { if (entry.isDirectory()) { const child = join(directory, entry.name); for (const file of await readdir(child)) await rm(join(child, file), { force: true }); await rmdir(child); } else await rm(join(directory, entry.name), { force: true }); } await rmdir(directory); } delete process.env.AUDIO_UPLOAD_DIR; });
  it.each(handlers)("$label anonymous is denied before owned domain work", async ({ method, handler }) => { state.session = null; const before = await track(); expect((await handler(request(method, handler === audioPost), params(before.id))).status).toBe(401); expect(await db().chapterAudioTrack.findUniqueOrThrow({ where: { id: before.id } })).toEqual(before); });
  it.each(handlers)("$label current inactive actor with stale privileged claims is denied without changes", async ({ method, handler }) => { state.session = revoked; const before = await track(); const chapter = await db().chapter.findUniqueOrThrow({ where: { id: chapterId } }); const profile = await db().memberProfile.findUnique({ where: { memberId } }); expect((await handler(request(method, handler === audioPost), params(before.id))).status).toBe(403); expect(await db().chapterAudioTrack.findUniqueOrThrow({ where: { id: before.id } })).toEqual(before); expect(await readFile(before.filePath)).toEqual(bytes); expect(await db().chapter.findUniqueOrThrow({ where: { id: chapterId } })).toEqual(chapter); expect(await db().memberProfile.findUnique({ where: { memberId } })).toEqual(profile); });
  it.each(handlers)("$label current plain LT cannot access foreign chapter", async ({ method, handler }) => { state.session = plain; const before = await track(foreignChapterId); expect((await handler(request(method, handler === audioPost), params(before.id, foreignChapterId, foreignMemberId))).status).toBe(403); expect(await db().chapterAudioTrack.findUniqueOrThrow({ where: { id: before.id } })).toEqual(before); });
  it.each(handlers.filter(row => !["audio GET", "audio stream"].includes(row.label)))("$label plain LT read authority cannot become a write action", async ({ method, handler }) => { state.session = plain; const before = await track(); expect((await handler(request(method, handler === audioPost), params(before.id))).status).toBe(403); });
  it("current paid SA/CA/Showrunner retain audio read/stream and chapter-owned upload/delete flow", async () => { for (const actor of [admin, operator, runner]) { state.session = actor; const before = await track(); expect((await audioGet(request("GET"), params(before.id))).status).toBe(200); const response = await stream(request("GET"), params(before.id)); expect(response.status).toBe(200); expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes); const uploaded = await audioPost(request("POST", true), params(before.id)); expect(uploaded.status).toBe(201); const body = await uploaded.json(); expect(body).not.toHaveProperty("filePath"); expect((await audioDelete(request("DELETE"), params(body.id))).status).toBe(200); expect(await db().chapterAudioTrack.findUnique({ where: { chapterId } })).toBeNull(); } });
  it("default current VP reviewer and administrators retain profile correction; plain LT retains scheduling read, administrators update", async () => { for (const actor of [admin, operator, reviewer]) { state.session = actor; const before = await track(); expect((await profilePut(request("PUT"), params(before.id))).status).toBe(200); } for (const actor of [admin, operator]) { state.session = actor; const before = await track(); const response = await schedulingPatch(request("PATCH"), params(before.id)); expect(response.status).toBe(200); expect((await response.json()).data.slipCutoffDayOffset).toBe(-3); } state.session = plain; expect((await schedulingGet(request("GET"), params("unused"))).status).toBe(200); });
  it("authorized SA cannot resolve a foreign nested profile member or audio track", async () => { state.session = admin; const foreign = await track(foreignChapterId); expect((await profilePut(request("PUT"), params(foreign.id, chapterId, foreignMemberId))).status).toBe(404); expect((await stream(request("GET"), params(foreign.id))).status).toBe(404); expect((await audioDelete(request("DELETE"), params(foreign.id))).status).toBe(404); });
});