// @vitest-environment node
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import {
  applyChapterDesignationReconciliation,
  applyChapterDesignationPlan,
  reconcileExactRoleRemoval,
} from "../chapter-designation-reconcile";

const testUrl = process.env.BNI_CHAPTER_PROVISIONING_TEST_DATABASE_URL;
const fixture = testUrl ? new URL(testUrl) : null;
if (fixture && (fixture.hostname !== "127.0.0.1" || fixture.port !== "55457" || fixture.pathname !== "/bni_o_provisioning")) {
  throw new Error("Chapter-provisioning PG tests require the explicit isolated O fixture");
}
const db = new PrismaClient({ datasources: { db: { url: testUrl ?? "postgresql://unused:unused@127.0.0.1:1/unused" } } });

async function designationFixture(label: string) {
  const suffix = `${label}-${randomUUID()}`;
  const chapter = await db.chapter.create({ data: { name: `O designation ${suffix}`, slug: `o-designation-${suffix}` } });
  const foreignChapter = await db.chapter.create({ data: { name: `O foreign ${suffix}`, slug: `o-foreign-${suffix}` } });
  const actor = await db.user.create({ data: { email: `o-actor-${suffix}@fixture.invalid`, passwordHash: "fixture-only", role: "SUPER_ADMIN", firstName: "O", lastName: "Actor" } });
  const [memberA, memberB] = await Promise.all([
    db.member.create({ data: { chapterId: chapter.id, firstName: "Member", lastName: "A", email: `o-member-a-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } }),
    db.member.create({ data: { chapterId: chapter.id, firstName: "Member", lastName: "B", email: `o-member-b-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } }),
  ]);
  const [president, vp] = await Promise.all([
    db.roleDefinition.create({ data: { chapterId: chapter.id, name: "President", slug: `president-${suffix}` } }),
    db.roleDefinition.create({ data: { chapterId: chapter.id, name: "Vice President", slug: `vp-${suffix}` } }),
  ]);
  const foreignMember = await db.member.create({ data: { chapterId: foreignChapter.id, firstName: "Foreign", lastName: "Member", email: `o-foreign-member-${suffix}@fixture.invalid`, company: "Fixture", category: "Fixture", joinDate: new Date() } });
  const foreignRole = await db.roleDefinition.create({ data: { chapterId: foreignChapter.id, name: "Foreign", slug: `foreign-${suffix}` } });
  const foreignDesignation = await db.chapterDesignation.create({ data: { chapterId: foreignChapter.id, memberId: foreignMember.id, roleDefinitionId: foreignRole.id, isPrimary: true } });
  return { chapter, foreignChapter, actor, memberA, memberB, president, vp, foreignDesignation };
}

describe.skipIf(!testUrl).sequential("chapter designation reconciliation against isolated PostgreSQL", () => {
  afterAll(async () => { await db.$disconnect(); });

  it("updates exact IDs, appends immutable events, and leaves foreign chapter data untouched", async () => {
    const data = await designationFixture("write");
    const existingPresident = await db.chapterDesignation.create({ data: { chapterId: data.chapter.id, memberId: data.memberA.id, roleDefinitionId: data.president.id, isPrimary: true, order: 0 } });
    const existingVp = await db.chapterDesignation.create({ data: { chapterId: data.chapter.id, memberId: data.memberB.id, roleDefinitionId: data.vp.id, title: "Growth", order: 0 } });
    const requestId = randomUUID();

    const plan = await db.$transaction((tx) => applyChapterDesignationReconciliation(tx, {
      scope: { kind: "CHAPTER", chapterId: data.chapter.id },
      desired: [
        { id: existingPresident.id, memberId: data.memberA.id, roleDefinitionId: data.president.id, title: "Chair", isPrimary: true, order: 1 },
        { memberId: data.memberA.id, roleDefinitionId: data.vp.id, title: null, isPrimary: false, order: 2 },
      ],
      actorUserId: data.actor.id,
      requestId,
    }));

    expect(plan.updates).toEqual([expect.objectContaining({ id: existingPresident.id })]);
    expect(plan.removals.map((row) => row.id)).toEqual([existingVp.id]);
    const presidentAfter = await db.chapterDesignation.findUniqueOrThrow({ where: { id: existingPresident.id } });
    expect(presidentAfter).toMatchObject({ title: "Chair", order: 1 });
    expect(await db.chapterDesignation.findUnique({ where: { id: existingVp.id } })).toBeNull();
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: data.foreignDesignation.id } })).toMatchObject({ chapterId: data.foreignChapter.id });
    const events = await db.roleAssignmentEvent.findMany({ where: { requestId }, orderBy: { createdAt: "asc" } });
    expect(events.map((event) => event.eventType).sort()).toEqual(["ADD", "REMOVE", "UPDATE"]);
    expect(events.every((event) => event.chapterId === data.chapter.id && event.actorUserId === data.actor.id)).toBe(true);
  });

  it("serializes full-chapter saves while retaining an inactive local active-role holder", async () => {
    const data = await designationFixture("race");
    const retained = await db.chapterDesignation.create({
      data: { chapterId: data.chapter.id, memberId: data.memberA.id, roleDefinitionId: data.president.id, title: "Historical", isPrimary: true, order: 0 },
    });
    await db.member.update({ where: { id: data.memberA.id }, data: { status: "INACTIVE" } });
    const requestId = randomUUID();
    const command = {
      scope: { kind: "CHAPTER" as const, chapterId: data.chapter.id },
      desired: [
        { id: retained.id, memberId: data.memberA.id, roleDefinitionId: data.president.id, title: "Historical", isPrimary: true, order: 0 },
        { memberId: data.memberB.id, roleDefinitionId: data.vp.id, title: null, isPrimary: true, order: 1 },
      ],
      actorUserId: data.actor.id,
      requestId,
    };
    const outcomes = await Promise.all([
      db.$transaction((tx) => applyChapterDesignationReconciliation(tx, command)),
      db.$transaction((tx) => applyChapterDesignationReconciliation(tx, command)),
    ]);

    expect(outcomes.flatMap((plan) => plan.creates)).toHaveLength(1);
    expect(outcomes.flatMap((plan) => plan.unchanged).map((row) => row.id)).toContain(retained.id);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: retained.id } })).toMatchObject({ memberId: data.memberA.id, roleDefinitionId: data.president.id, title: "Historical", isPrimary: true, order: 0 });
    expect(await db.chapterDesignation.count({ where: { chapterId: data.chapter.id, memberId: data.memberB.id, roleDefinitionId: data.vp.id } })).toBe(1);
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: data.chapter.id, requestId, eventType: "ADD" } })).toBe(1);
    expect(await db.roleAssignmentEvent.count({ where: { chapterId: data.chapter.id, requestId, designationId: retained.id } })).toBe(0);
  });

  it("keeps omitted inactive-role holders intact and writes no implicit removal history", async () => {
    const data = await designationFixture("inactive-holder");
    const inactiveRole = await db.roleDefinition.create({
      data: { chapterId: data.chapter.id, name: "Former officer", slug: `former-officer-${randomUUID()}`, isActive: false },
    });
    const retained = await db.chapterDesignation.create({
      data: { chapterId: data.chapter.id, memberId: data.memberA.id, roleDefinitionId: inactiveRole.id, title: "Historical", order: 4 },
    });
    const requestId = randomUUID();

    const plan = await db.$transaction((tx) => applyChapterDesignationReconciliation(tx, {
      scope: { kind: "CHAPTER", chapterId: data.chapter.id },
      desired: [],
      actorUserId: data.actor.id,
      requestId,
    }));

    expect(plan.unchanged.map((row) => row.id)).toContain(retained.id);
    expect(plan.removals).toEqual([]);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: retained.id } })).toMatchObject({ title: "Historical" });
    expect(await db.roleAssignmentEvent.count({ where: { requestId, eventType: "REMOVE" } })).toBe(0);
  });

  it("persists a bounded exact-role removal without rewriting unrelated legacy rows", async () => {
    const data = await designationFixture("remove");
    const keep = await db.chapterDesignation.create({ data: { chapterId: data.chapter.id, memberId: data.memberA.id, roleDefinitionId: data.president.id, title: "Legacy", isPrimary: false, order: 9 } });
    const remove = await db.chapterDesignation.create({ data: { chapterId: data.chapter.id, memberId: data.memberB.id, roleDefinitionId: data.vp.id, isPrimary: true } });
    const requestId = randomUUID();
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Chapter" WHERE "id" = ${data.chapter.id} FOR UPDATE`;
      const rows = await tx.chapterDesignation.findMany({ where: { chapterId: data.chapter.id } });
      const plan = reconcileExactRoleRemoval({
        chapterId: data.chapter.id,
        role: { id: data.vp.id, chapterId: data.chapter.id, name: data.vp.name, slug: data.vp.slug },
        existing: rows,
      });
      await applyChapterDesignationPlan(tx, plan, { actorUserId: data.actor.id, requestId });
    });

    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: keep.id } })).toMatchObject({ title: "Legacy", order: 9 });
    expect(await db.chapterDesignation.findUnique({ where: { id: remove.id } })).toBeNull();
    expect(await db.roleAssignmentEvent.count({ where: { requestId, eventType: "REMOVE", designationId: remove.id } })).toBe(1);
  });

  it("retains title-distinct designation IDs and records only the exact row update", async () => {
    const data = await designationFixture("title-distinct");
    const [growth, education] = await Promise.all([
      db.chapterDesignation.create({ data: { chapterId: data.chapter.id, memberId: data.memberA.id, roleDefinitionId: data.vp.id, title: "Growth", isPrimary: false, order: 0 } }),
      db.chapterDesignation.create({ data: { chapterId: data.chapter.id, memberId: data.memberA.id, roleDefinitionId: data.vp.id, title: "Education", isPrimary: true, order: 1 } }),
    ]);
    const requestId = randomUUID();

    const plan = await db.$transaction((tx) => applyChapterDesignationReconciliation(tx, {
      scope: { kind: "MEMBER", chapterId: data.chapter.id, memberId: data.memberA.id },
      desired: [
        { id: growth.id, memberId: data.memberA.id, roleDefinitionId: data.vp.id, title: "Growth", isPrimary: true, order: 2 },
        { id: education.id, memberId: data.memberA.id, roleDefinitionId: data.vp.id, title: "Education", isPrimary: true, order: 1 },
      ],
      actorUserId: data.actor.id,
      requestId,
    }));

    expect(plan.creates).toEqual([]);
    expect(plan.removals).toEqual([]);
    expect(plan.updates.map((update) => update.id)).toEqual([growth.id]);
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: growth.id } })).toMatchObject({ title: "Growth", isPrimary: true, order: 2 });
    expect(await db.chapterDesignation.findUniqueOrThrow({ where: { id: education.id } })).toMatchObject({ title: "Education", isPrimary: true, order: 1 });
    expect(await db.roleAssignmentEvent.findMany({ where: { requestId } })).toEqual([
      expect.objectContaining({ eventType: "UPDATE", designationId: growth.id, memberId: data.memberA.id, roleId: data.vp.id }),
    ]);
  });
});
