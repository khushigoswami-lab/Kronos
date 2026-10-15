import { it as test } from "vitest";
import assert from "node:assert/strict";
import { reconcileChapterDesignations } from "../chapter-designation-reconcile";

const role = { id: "role", chapterId: "chapter", name: "Role", slug: "role", isActive: true };
const departed = { id: "departed-row", chapterId: "chapter", memberId: "departed", roleDefinitionId: role.id, title: "Historical", isPrimary: false, order: 1 };
const active = { ...departed, id: "active-row", memberId: "active", title: null, order: 0 };
const input: Parameters<typeof reconcileChapterDesignations>[0] = { scope: { kind: "CHAPTER", chapterId: "chapter" }, existing: [active, departed],
  desired: [], ownedMemberIds: ["active", "departed"], activeOwnedMemberIds: ["active"], roles: [role] };

test("Assignments arrayMove payload saves when active holder crosses retained inactive holder", () => {
  const plan = reconcileChapterDesignations({ ...input, desired: [{ ...departed, order: 0 }, { ...active, order: 1 }] });
  assert.equal(plan.creates.length, 0);
  assert.equal(plan.removals.length, 0);
  assert.deepEqual(plan.updates.map(update => [update.id, update.after.order]), [[departed.id, 0], [active.id, 1]]);
  assert.deepEqual(plan.events.map(event => event.type), ["UPDATE", "UPDATE"]);
});

test("legacy exact-tuple retention permits order-only changes without losing row identity", () => {
  const { id: _id, ...desired } = departed;
  assert.equal(_id, departed.id);
  const plan = reconcileChapterDesignations({ ...input, desired: [{ ...desired, order: 0 }, active] });
  assert.equal(plan.updates[0].id, departed.id);
});

for (const [label, change] of [["title", { title: "Changed" }], ["primary", { isPrimary: true }],
  ["member identity", { memberId: "active" }], ["role identity", { roleDefinitionId: "foreign-role" }]] as const) {
  test(`order exception still rejects departed holder ${label} mutation`, () => {
    assert.throws(() => reconcileChapterDesignations({ ...input, desired: [{ ...departed, order: 0, ...change }, active] }));
  });
}
test("order exception still rejects a foreign-chapter retained holder", () => {
  assert.throws(() => reconcileChapterDesignations({ ...input, ownedMemberIds: ["active"], desired: [{ ...departed, order: 0 }, active] }), /belong/);
});
test("order exception still rejects adding an inactive or foreign holder", () => {
  for (const memberId of ["departed", "foreign"]) {
    assert.throws(() => reconcileChapterDesignations({ ...input, desired: [active, { memberId, roleDefinitionId: role.id, isPrimary: false, order: 2 }] }));
  }
});
test("inactive role assignments remain completely readonly", () => {
  assert.throws(() => reconcileChapterDesignations({ ...input, roles: [{ ...role, isActive: false }], desired: [{ ...departed, order: 0 }, active] }), /Inactive role/);
});
test("removing or replacing departed holder with an active selected-chapter holder remains allowed", () => {
  const plan = reconcileChapterDesignations({ ...input, desired: [active] });
  assert.deepEqual(plan.removals, [departed]);
  const replacement = reconcileChapterDesignations({ ...input, ownedMemberIds: [...input.ownedMemberIds, "replacement"],
    activeOwnedMemberIds: ["active", "replacement"], desired: [active, { memberId: "replacement", roleDefinitionId: role.id, isPrimary: false, order: 1 }] });
  assert.equal(replacement.removals[0].id, departed.id);
  assert.equal(replacement.creates[0].memberId, "replacement");
});
