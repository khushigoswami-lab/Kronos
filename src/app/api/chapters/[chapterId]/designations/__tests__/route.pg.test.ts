// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.BNI_DESIGNATION_ROUTE_TEST_DATABASE_URL;
const db = new PrismaClient({ datasources: { db: { url: url ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
const guard = vi.hoisted(() => vi.fn());
const policy = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "fixture-session" } })) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: guard }));
vi.mock("@/lib/authorization/chapter-module-action", () => ({ enforceChapterModulePolicy: policy }));
const { GET, POST, DELETE } = await import("../route");

const suite = url ? describe : describe.skip;

function request(chapterId: string, assignments: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/designations`, {
    method: "POST", headers: { "content-type": "application/json", "x-request-id": randomUUID() }, body: JSON.stringify({ assignments }),
  });
}

function singleRequest(chapterId: string, assignment: unknown) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/designations`, {
    method: "POST", headers: { "content-type": "application/json", "x-request-id": randomUUID() }, body: JSON.stringify(assignment),
  });
}

function deleteRequest(chapterId: string, designationId: string) {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}/designations`, {
    method: "DELETE", headers: { "content-type": "application/json", "x-request-id": randomUUID() }, body: JSON.stringify({ designationId }),
  });
}

async function fixture(label: string) {
  const suffix = `${label}-${randomUUID()}`;
  const chapter = await db.chapter.create({ data: { name: `designation route ${suffix}`, slug: `designation-route-${suffix}` } });
  const actor = await db.user.create({ data: { email: `designation-actor-${suffix}@fixture.invalid`, passwordHash: "fixture", role: "SUPER_ADMIN", firstName: "Fixture", lastName: "Actor" } });
  const [memberA, memberB] = await Promise.all([
    db.member.create({ data: { chapterId: chapter.id, firstName: "Member", lastName: "A", email: `designation-a-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } }),
    db.member.create({ data: { chapterId: chapter.id, firstName: "Member", lastName: "B", email: `designation-b-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } }),
  ]);
  const [active, inactive] = await Promise.all([
    db.roleDefinition.create({ data: { chapterId: chapter.id, name: "Vice President", slug: `vp-${suffix}` } }),
    db.roleDefinition.create({ data: { chapterId: chapter.id, name: "Historical", slug: `historical-${suffix}`, isActive: false } }),
  ]);
  return { chapter, actor, memberA, memberB, active, inactive };
}

suite.sequential("designation route against isolated PostgreSQL", () => {
  beforeEach(() => { guard.mockReset(); policy.mockReset(); policy.mockResolvedValue({ ok: true, actor: { userId: "fixture" } }); });
  afterAll(async () => { await db.$disconnect(); });

  it("preserves IDs/title-distinct rows and inactive history while recording only the true update", async () => {
    const f = await fixture("id");
    const [growth, education, historical] = await Promise.all([
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Growth", isPrimary: false, order: 0 } }),
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Education", isPrimary: true, order: 1 } }),
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberB.id, roleDefinitionId: f.inactive.id, title: " First ", isPrimary: false, order: 7 } }),
    ]);
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });
    const response = await POST(request(f.chapter.id, [
      { id: growth.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Growth", isPrimary: true, order: 2 },
      { id: education.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Education", isPrimary: true, order: 1 },
      { id: historical.id, memberId: f.memberB.id, roleDefinitionId: f.inactive.id, title: " First ", isPrimary: false, order: 7 },
    ]), { params: Promise.resolve({ chapterId: f.chapter.id }) });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.map((row: { id: string }) => row.id).sort()).toEqual([growth.id, education.id, historical.id].sort());
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: historical.id } })).toMatchObject({ title: " First ", order: 7 });
    const events = await db.roleAssignmentEvent.findMany({ where: { chapterId: f.chapter.id } });
    expect(events).toEqual([expect.objectContaining({ eventType: "UPDATE", designationId: growth.id, actorUserId: f.actor.id })]);
  });

  it("maps an old id-less full tuple to its existing row without replacement", async () => {
    const f = await fixture("legacy");
    const row = await db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Growth", isPrimary: false, order: 0 } });
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });
    const response = await POST(request(f.chapter.id, [{ memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Growth", isPrimary: true, order: 3 }]), { params: Promise.resolve({ chapterId: f.chapter.id }) });
    expect(response.status).toBe(200);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ title: "Growth", isPrimary: true, order: 3 });
    expect(await db.chapterDesignation.count({ where: { chapterId: f.chapter.id } })).toBe(1);
  });

  it("returns 409 without writes when an old id-less tuple is ambiguous", async () => {
    const f = await fixture("ambiguous");
    await Promise.all([
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: null, isPrimary: false, order: 0 } }),
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: null, isPrimary: false, order: 1 } }),
    ]);
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });
    const response = await POST(request(f.chapter.id, [{ memberId: f.memberA.id, roleDefinitionId: f.active.id, title: null, isPrimary: true, order: 2 }]), { params: Promise.resolve({ chapterId: f.chapter.id }) });
    expect(response.status).toBe(409);
    expect(await db.chapterDesignation.count({ where: { chapterId: f.chapter.id } })).toBe(2);
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: f.chapter.id } })).toBe(0);
  });

  it("returns the typed revoked-actor denial before it writes", async () => {
    const f = await fixture("revoked");
    const row = await db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Growth", order: 0 } });
    guard.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });
    const response = await POST(request(f.chapter.id, [{ id: row.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Growth", isPrimary: true, order: 1 }]), { params: Promise.resolve({ chapterId: f.chapter.id }) });
    expect(response.status).toBe(403);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ isPrimary: false, order: 0 });
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: f.chapter.id } })).toBe(0);
  });

  it("rejects foreign member and role IDs in the single-assignment path before it writes", async () => {
    const f = await fixture("single-foreign");
    const foreign = await fixture("single-foreign-other");
    const before = await db.chapterDesignation.count({ where: { chapterId: f.chapter.id } });
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });

    const response = await POST(singleRequest(f.chapter.id, {
      memberId: foreign.memberA.id,
      roleDefinitionId: foreign.active.id,
      title: "Injected",
      isPrimary: false,
      order: 3,
    }), { params: Promise.resolve({ chapterId: f.chapter.id }) });

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await db.chapterDesignation.count({ where: { chapterId: f.chapter.id } })).toBe(before);
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: f.chapter.id } })).toBe(0);
  });

  it("updates the exact single designation ID and retains other active and inactive holders", async () => {
    const f = await fixture("single-id");
    const [growth, education, historical] = await Promise.all([
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Growth", isPrimary: false, order: 8 } }),
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Education", isPrimary: true, order: 3 } }),
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberB.id, roleDefinitionId: f.inactive.id, title: "Historic", isPrimary: false, order: 17 } }),
    ]);
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });

    const response = await POST(singleRequest(f.chapter.id, {
      id: growth.id,
      memberId: f.memberA.id,
      roleDefinitionId: f.active.id,
      title: "Renamed",
      isPrimary: true,
      order: 42,
    }), { params: Promise.resolve({ chapterId: f.chapter.id }) });

    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ id: growth.id, title: "Renamed", isPrimary: true, order: 42 });
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: growth.id } })).toMatchObject({ title: "Renamed", isPrimary: true, order: 42 });
    expect(await db.chapterDesignation.count({ where: { chapterId: f.chapter.id } })).toBe(3);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: education.id } })).toMatchObject({ title: "Education", isPrimary: true, order: 3 });
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: historical.id } })).toMatchObject({ title: "Historic", isPrimary: false, order: 17 });
    expect(await db.roleAssignmentEvent.findMany({ where: { chapterId: f.chapter.id } })).toEqual([
      expect.objectContaining({ eventType: "UPDATE", designationId: growth.id, actorUserId: f.actor.id }),
    ]);
  });

  it("preserves omitted ID-bearing fields but clears an explicitly null title", async () => {
    const f = await fixture("single-null-title");
    const row = await db.chapterDesignation.create({
      data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Growth", isPrimary: true, order: 8 },
    });
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });

    const omitted = await POST(singleRequest(f.chapter.id, {
      id: row.id,
      memberId: f.memberA.id,
      roleDefinitionId: f.active.id,
    }), { params: Promise.resolve({ chapterId: f.chapter.id }) });
    expect(omitted.status).toBe(200);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ title: "Growth", isPrimary: true, order: 8 });
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: f.chapter.id } })).toBe(0);

    const cleared = await POST(singleRequest(f.chapter.id, {
      id: row.id,
      memberId: f.memberA.id,
      roleDefinitionId: f.active.id,
      title: null,
    }), { params: Promise.resolve({ chapterId: f.chapter.id }) });
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).data).toMatchObject({ id: row.id, title: null, isPrimary: true, order: 8 });
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({ title: null, isPrimary: true, order: 8 });
    expect(await db.roleAssignmentEvent.findMany({ where: { chapterId: f.chapter.id } })).toEqual([
      expect.objectContaining({ eventType: "UPDATE", designationId: row.id, actorUserId: f.actor.id }),
    ]);
  });

  it("defaults isPrimary only for an explicitly new single designation", async () => {
    const f = await fixture("single-new-default");
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });

    const response = await POST(singleRequest(f.chapter.id, {
      memberId: f.memberA.id,
      roleDefinitionId: f.active.id,
      title: "New holder",
    }), { params: Promise.resolve({ chapterId: f.chapter.id }) });

    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ isPrimary: false });
  });

  it("authorizes GET through live member.read before returning rows", async () => {
    const f = await fixture("get");
    guard.mockResolvedValue({ ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) });

    const denied = await GET(new NextRequest(`http://localhost/api/chapters/${f.chapter.id}/designations`), {
      params: Promise.resolve({ chapterId: f.chapter.id }),
    });

    expect(denied.status).toBe(403);
    expect(policy).not.toHaveBeenCalled();
  });

  it("removes one active designation through the reconciler and records its exact removal", async () => {
    const f = await fixture("delete");
    const [remove, retained] = await Promise.all([
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Remove", order: 1 } }),
      db.chapterDesignation.create({ data: { chapterId: f.chapter.id, memberId: f.memberA.id, roleDefinitionId: f.active.id, title: "Keep", order: 2 } }),
    ]);
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });

    const response = await DELETE(deleteRequest(f.chapter.id, remove.id), { params: Promise.resolve({ chapterId: f.chapter.id }) });

    expect(response.status).toBe(200);
    expect(await db.chapterDesignation.findUnique({ where: { id: remove.id } })).toBeNull();
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: retained.id } })).toMatchObject({ title: "Keep", order: 2 });
    expect(await db.roleAssignmentEvent.findMany({ where: { chapterId: f.chapter.id } })).toEqual([
      expect.objectContaining({ eventType: "REMOVE", designationId: remove.id, actorUserId: f.actor.id }),
    ]);
  });
});
