// @vitest-environment node
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
const url = process.env.BNI_ROLE_SLIDE_LINK_TEST_DATABASE_URL;
if (url && (new URL(url).hostname !== "127.0.0.1" || new URL(url).port !== "55559" || new URL(url).pathname !== "/bni_p_r1")) throw new Error("Only the exact owned consumer PG15 fixture may run this test");
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, session: null as { user: { id: string; role: string } } | null }));
vi.mock("@/lib/prisma", async () => { const { PrismaClient } = await import("@prisma/client"); state.db = new PrismaClient({ datasources: { db: { url: process.env.BNI_ROLE_SLIDE_LINK_TEST_DATABASE_URL ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } }); return { prisma: state.db }; });
vi.mock("@/lib/auth", () => ({ auth: async () => state.session }));
import { POST } from "@/app/api/ppt/preview-slide/[slideKey]/route";
import { reorderRoleDefinitions } from "../role-definition-mutations";
import type { ChapterActionActor } from "../../authorization/chapter-action";
import { applyChapterDesignationReconciliation } from "../chapter-designation-reconcile";
import { assignmentSaveRows } from "@/components/roles/assignment-retention";
const db = () => state.db!;
let actorId: string;
async function fixture() {
  const chapter = await db().chapter.create({ data: { name: "Owned role consumer fixture", slug: `p-consumer-${randomUUID()}`, settings: { fixtureOwner: "calendar_integrity.p.consumers" } } });
  const slide = await db().slideDefinition.create({ data: { chapterId: chapter.id, slideKey: `custom_${randomUUID()}`, label: "Owned sponsor", slideType: "DESIGNATION", section: "FIXTURE", templateKey: "sponsor_card", isCustom: true } });
  const actor: ChapterActionActor = { userId: actorId, chapterId: chapter.id, memberId: null, role: "SUPER_ADMIN", capabilities: ["roles.manage", "ppt.edit"], permissionRevision: "fixture" };
  return { chapter, slide, actor };
}
const snapshot = async (chapterId: string) => ({ chapter: await db().chapter.findUniqueOrThrow({ where: { id: chapterId } }), roles: await db().roleDefinition.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), maps: await db().roleSlideMapping.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), holders: await db().chapterDesignation.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), events: await db().roleAssignmentEvent.findMany({ where: { chapterId }, orderBy: { id: "asc" } }), slides: await db().slideDefinition.findMany({ where: { chapterId }, orderBy: { id: "asc" } }) });
function request(chapterId: string, slide: { id: string; slideKey: string }, mappings?: unknown[]) { return new NextRequest("http://fixture/preview", { method: "POST", body: JSON.stringify({ chapterId, slideId: slide.id, previewMode: "draft", proposedNewRole: { metadata: { name: "New sponsor", frequency: "MONTHLY", allowMultiple: true }, mappings: mappings ?? [{ slideId: slide.slideKey, templateKey: "presenter_card", displayOrder: 0, displayMode: "ROLE_TITLE" }], slideKey: slide.slideKey, templateKey: "presenter_card" } }) }); }
describe.skipIf(!url).sequential("role consumers on fresh owned PostgreSQL15", () => {
  beforeAll(async () => { actorId = (await db().user.create({ data: { email: `p-consumer-${randomUUID()}@fixture.invalid`, passwordHash: "fixture-login-blocked", role: "SUPER_ADMIN", firstName: "Owned", lastName: "Consumer" } })).id; state.session = { user: { id: actorId, role: "SUPER_ADMIN" } }; });
  afterAll(async () => { vi.unstubAllGlobals(); await db().$disconnect(); });
  it("renders only empty new-role template through real live guards and makes no database changes", async () => {
    const f = await fixture(); const before = await snapshot(f.chapter.id); const render = vi.fn<(url: RequestInfo | URL, init?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(new ArrayBuffer(3), { status: 200 })); vi.stubGlobal("fetch", render);
    const result = await POST(request(f.chapter.id, f.slide), { params: Promise.resolve({ slideKey: f.slide.slideKey }) }); expect(result.status).toBe(200); const payload = JSON.parse(render.mock.calls[0][1]!.body as string); expect(payload.data).toEqual({}); expect(payload.customSlideDef.template).toBe("presenter_card"); expect(result.headers.get("X-Ppt-Preview-Content")).toBe("unassigned-template"); expect(await snapshot(f.chapter.id)).toEqual(before);
  });
  it("previews unassigned sequence chrome through live guards while retaining the original key and zero writes", async () => {
    const f = await fixture(); const before = await snapshot(f.chapter.id);
    const payload = await request(f.chapter.id, f.slide).json(); payload.proposedNewRole.templateKey = "sponsor_video_sequence"; payload.proposedNewRole.mappings[0].templateKey = "sponsor_video_sequence";
    const render = vi.fn<(url: RequestInfo | URL, init?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(new ArrayBuffer(3), { status: 200 })); vi.stubGlobal("fetch", render);
    const result = await POST(new NextRequest("http://fixture/preview", { method: "POST", body: JSON.stringify(payload) }), { params: Promise.resolve({ slideKey: f.slide.slideKey }) });
    expect(result.status).toBe(200); const rendered = JSON.parse(render.mock.calls[0][1]!.body as string); expect(rendered.data).toEqual({}); expect(rendered.customSlideDef.template).toBe("title_only"); expect(result.headers.get("X-Ppt-Preview-Template")).toBe("sponsor_video_sequence"); expect(await snapshot(f.chapter.id)).toEqual(before);
  });
  it("a foreign owned slide ID and a competing local owner cannot render or mutate", async () => {
    const f = await fixture(); const foreign = await fixture(); const render = vi.fn(); vi.stubGlobal("fetch", render);
    expect((await POST(request(f.chapter.id, foreign.slide), { params: Promise.resolve({ slideKey: foreign.slide.slideKey }) })).status).toBe(404);
    const role = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "Existing owner", slug: "existing-owner" } }); await db().roleSlideMapping.create({ data: { chapterId: f.chapter.id, roleDefinitionId: role.id, slideId: f.slide.slideKey, templateKey: "sponsor_card" } }); const before = await snapshot(f.chapter.id);
    expect((await POST(request(f.chapter.id, f.slide), { params: Promise.resolve({ slideKey: f.slide.slideKey }) })).status).toBe(409); expect(render).not.toHaveBeenCalled(); expect(await snapshot(f.chapter.id)).toEqual(before);
  });
  it("a stale SUPER_ADMIN session is denied after live deactivation before renderer work", async () => {
    const f = await fixture(); const render = vi.fn(); vi.stubGlobal("fetch", render); await db().user.update({ where: { id: actorId }, data: { status: "INACTIVE" } });
    try { expect((await POST(request(f.chapter.id, f.slide), { params: Promise.resolve({ slideKey: f.slide.slideKey }) })).status).toBe(403); expect(render).not.toHaveBeenCalled(); } finally { await db().user.update({ where: { id: actorId }, data: { status: "ACTIVE" } }); }
  });
  it("reorders exact local roles atomically, advances revisions/history once and retains maps/holders", async () => {
    const f = await fixture(); const first = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "First", slug: "first", displayOrder: 0 } }); const second = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "Second", slug: "second", displayOrder: 1, isActive: false } }); const mapping = await db().roleSlideMapping.create({ data: { chapterId: f.chapter.id, roleDefinitionId: second.id, slideId: f.slide.slideKey, templateKey: "sponsor_card" } }); const member = await db().member.create({ data: { chapterId: f.chapter.id, firstName: "Owned", lastName: "Holder", email: `${randomUUID()}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date("2026-01-01") } }); const holder = await db().chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: member.id, roleDefinitionId: second.id, title: "Exact", isPrimary: true, order: 8 } });
    await reorderRoleDefinitions(f.chapter.id, f.actor, { orderedIds: [second.id, first.id] }); await reorderRoleDefinitions(f.chapter.id, f.actor, { orderedIds: [second.id, first.id] });
    expect(await db().roleDefinition.findUniqueOrThrow({ where: { id: second.id } })).toMatchObject({ displayOrder: 0, mappingRevision: 1, updatedBy: actorId, isActive: false }); expect(await db().roleDefinition.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ displayOrder: 1, mappingRevision: 1 }); expect(await db().roleAssignmentEvent.count({ where: { chapterId: f.chapter.id, eventType: "UPDATE", actorUserId: actorId } })).toBe(2); expect(await db().chapterDesignation.findUniqueOrThrow({ where: { id: holder.id } })).toEqual(holder); expect(await db().roleSlideMapping.findUniqueOrThrow({ where: { id: mapping.id } })).toEqual(mapping);
  });
  it("duplicate IDs and a foreign role fail without partial reorder/revision/history writes", async () => { const f = await fixture(); const foreign = await fixture(); const first = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "First", slug: "first", displayOrder: 4 } }); const other = await db().roleDefinition.create({ data: { chapterId: foreign.chapter.id, name: "Other", slug: "other" } }); const before = await snapshot(f.chapter.id); await expect(reorderRoleDefinitions(f.chapter.id, f.actor, { orderedIds: [first.id, first.id] })).rejects.toMatchObject({ status: 400 }); await expect(reorderRoleDefinitions(f.chapter.id, f.actor, { orderedIds: [first.id, other.id] })).rejects.toMatchObject({ status: 404 }); expect(await snapshot(f.chapter.id)).toEqual(before); });
  it("the actual ID-first reconciler retains two inactive same-role subroles exactly during an ordinary active-row edit", async () => {
    const f = await fixture(); const inactive = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "Retained inactive", slug: "retained-inactive", isActive: false, allowMultiple: true } }); const active = await db().roleDefinition.create({ data: { chapterId: f.chapter.id, name: "Active", slug: "active" } });
    const member = await db().member.create({ data: { chapterId: f.chapter.id, firstName: "Owned", lastName: "Holder", email: `${randomUUID()}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date("2026-01-01") } });
    const rows = await Promise.all([" First ", "Second"].map((title, index) => db().chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: member.id, roleDefinitionId: inactive.id, title, isPrimary: index === 0, order: 8 + index } }))); const editable = await db().chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: member.id, roleDefinitionId: active.id, title: "Before", isPrimary: false, order: 15 } });
    const baseline = [...rows, editable]; const payload = assignmentSaveRows([...rows, { ...editable, title: "After", isPrimary: true }], baseline, new Set([inactive.id]));
    await db().$transaction((tx) => applyChapterDesignationReconciliation(tx, { scope: { kind: "CHAPTER", chapterId: f.chapter.id }, desired: payload, actorUserId: actorId, requestId: randomUUID() }));
    expect(await db().chapterDesignation.findMany({ where: { id: { in: rows.map((row) => row.id) } }, orderBy: { order: "asc" } })).toEqual(rows); expect(await db().chapterDesignation.findUniqueOrThrow({ where: { id: editable.id } })).toMatchObject({ id: editable.id, title: "After", isPrimary: true, order: 15 }); const events = await db().roleAssignmentEvent.findMany({ where: { chapterId: f.chapter.id } }); expect(events).toHaveLength(1); expect(events[0]).toMatchObject({ eventType: "UPDATE", designationId: editable.id });
  });
});
