// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const url = process.env.BNI_DESIGNATION_ROUTE_TEST_DATABASE_URL;
const db = new PrismaClient({ datasources: { db: { url: url ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });
const guard = vi.hoisted(() => vi.fn());

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "fixture-session" } })) }));
vi.mock("@/lib/authorization/chapter-action", () => ({ authorizeChapterAction: guard }));

const { PATCH } = await import("../[userId]/route");
const suite = url ? describe : describe.skip;

function request(body: unknown) {
  return new NextRequest("http://localhost/api/chapters/chapter/lt-users/user", {
    method: "PATCH",
    headers: { "content-type": "application/json", "x-request-id": randomUUID() },
    body: JSON.stringify(body),
  });
}

async function fixture(label: string) {
  const suffix = `${label}-${randomUUID()}`;
  const chapter = await db.chapter.create({ data: { name: `LT legacy ${suffix}`, slug: `lt-legacy-${suffix}` } });
  const actor = await db.user.create({ data: { email: `lt-actor-${suffix}@fixture.invalid`, passwordHash: "fixture", role: "SUPER_ADMIN", firstName: "Fixture", lastName: "Actor" } });
  const member = await db.member.create({ data: { chapterId: chapter.id, firstName: "LT", lastName: "Member", email: `lt-member-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } });
  const user = await db.user.create({ data: { email: `lt-user-${suffix}@fixture.invalid`, passwordHash: "fixture", role: "LT_MEMBER", firstName: "LT", lastName: "User", chapterId: chapter.id, memberId: member.id } });
  const [selected, added, historical, inactiveNew] = await Promise.all([
    db.roleDefinition.create({ data: { chapterId: chapter.id, name: "Selected", slug: `selected-${suffix}` } }),
    db.roleDefinition.create({ data: { chapterId: chapter.id, name: "Added", slug: `added-${suffix}` } }),
    db.roleDefinition.create({ data: { chapterId: chapter.id, name: "Historical", slug: `historical-${suffix}`, isActive: false } }),
    db.roleDefinition.create({ data: { chapterId: chapter.id, name: "Inactive new", slug: `inactive-new-${suffix}`, isActive: false } }),
  ]);
  const [selectedRow, historicalRow] = await Promise.all([
    db.chapterDesignation.create({ data: { chapterId: chapter.id, memberId: member.id, roleDefinitionId: selected.id, title: " First ", isPrimary: true, order: 8 } }),
    db.chapterDesignation.create({ data: { chapterId: chapter.id, memberId: member.id, roleDefinitionId: historical.id, title: " Historic ", isPrimary: false, order: 17 } }),
  ]);
  return { chapter, actor, user, member, selected, added, historical, inactiveNew, selectedRow, historicalRow };
}

suite.sequential("LT legacy designation IDs against isolated PostgreSQL", () => {
  beforeEach(() => guard.mockReset());
  afterAll(async () => { await db.$disconnect(); });

  it("preserves exact raw historical snapshots and appends an ADD event for a new active role", async () => {
    const f = await fixture("retain");
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });

    const response = await PATCH(request({ roleDefinitionIds: [f.selected.id, f.added.id] }), {
      params: Promise.resolve({ chapterId: f.chapter.id, userId: f.user.id }),
    });

    expect(response.status).toBe(200);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: f.selectedRow.id } })).toMatchObject({ title: " First ", isPrimary: true, order: 8 });
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: f.historicalRow.id } })).toMatchObject({ title: " Historic ", isPrimary: false, order: 17 });
    const added = await db.chapterDesignation.findFirstOrThrow({ where: { chapterId: f.chapter.id, memberId: f.member.id, roleDefinitionId: f.added.id } });
    expect(added).toMatchObject({ title: null, isPrimary: false });
    expect(await db.roleAssignmentEvent.findMany({ where: { chapterId: f.chapter.id } })).toEqual([
      expect.objectContaining({ eventType: "ADD", designationId: added.id, actorUserId: f.actor.id }),
    ]);
  });

  it("refuses a newly requested inactive role without creating a holder or event", async () => {
    const f = await fixture("inactive");
    guard.mockResolvedValue({ ok: true, actor: { userId: f.actor.id } });

    const response = await PATCH(request({ roleDefinitionIds: [f.selected.id, f.inactiveNew.id] }), {
      params: Promise.resolve({ chapterId: f.chapter.id, userId: f.user.id }),
    });

    expect(response.status).toBe(409);
    expect(await db.chapterDesignation.count({ where: { chapterId: f.chapter.id } })).toBe(2);
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: f.chapter.id } })).toBe(0);
  });
});
