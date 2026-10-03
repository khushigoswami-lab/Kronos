import { describe, expect, it } from "vitest";
import {
  ChapterDesignationReconcileError,
  reconcileExactRoleRemoval,
  reconcileChapterDesignations,
} from "../chapter-designation-reconcile";

const roles = [
  { id: "role-president", chapterId: "chapter-a", name: "President", slug: "president", isActive: true },
  { id: "role-vp", chapterId: "chapter-a", name: "Vice President", slug: "vice-president", isActive: true },
] as const;

const rows = [
  { id: "designation-pres", chapterId: "chapter-a", memberId: "member-a", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 },
  { id: "designation-vp", chapterId: "chapter-a", memberId: "member-b", roleDefinitionId: "role-vp", title: "Growth", isPrimary: false, order: 0 },
  { id: "foreign-row", chapterId: "chapter-b", memberId: "member-z", roleDefinitionId: "role-vp", title: null, isPrimary: true, order: 0 },
] as const;

describe("chapter designation reconciliation", () => {
  it("retains the unchanged row ID and emits no event for the same exact assignment", () => {
    const plan = reconcileChapterDesignations({
      scope: { kind: "MEMBER", chapterId: "chapter-a", memberId: "member-a" },
      existing: rows,
      desired: [{ memberId: "member-a", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      roles,
    });

    expect(plan.unchanged.map((row) => row.id)).toEqual(["designation-pres"]);
    expect(plan.creates).toEqual([]);
    expect(plan.updates).toEqual([]);
    expect(plan.removals).toEqual([]);
    expect(plan.events).toEqual([]);
  });

  it("does not let a member-scoped request replace another member's assignment", () => {
    expect(() => reconcileChapterDesignations({
      scope: { kind: "MEMBER", chapterId: "chapter-a", memberId: "member-a" },
      existing: rows,
      desired: [{ memberId: "member-b", roleDefinitionId: "role-vp", title: "Growth", isPrimary: false, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      roles,
    })).toThrow(ChapterDesignationReconcileError);
  });

  it("requires active role IDs and member IDs that belong to the selected chapter", () => {
    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: rows,
      desired: [{ memberId: "member-a", roleDefinitionId: "role-disabled", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      roles,
    })).toThrow(/active role/i);

    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: rows,
      desired: [{ memberId: "member-foreign", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      roles,
    })).toThrow(/member/i);

    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: rows,
      desired: [{ memberId: "member-a", roleDefinitionId: "role-foreign", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      roles: [...roles, { id: "role-foreign", chapterId: "chapter-b", name: "Foreign", slug: "foreign", isActive: true }],
    })).toThrow(/selected chapter/i);
  });

  it("creates, updates and removes only selected chapter rows with role snapshots for append-only events", () => {
    const plan = reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: rows,
      desired: [
        { memberId: "member-a", roleDefinitionId: "role-president", title: "Chair", isPrimary: true, order: 0 },
        { memberId: "member-a", roleDefinitionId: "role-vp", title: null, isPrimary: false, order: 1 },
      ],
      ownedMemberIds: ["member-a", "member-b"],
      roles,
    });

    expect(plan.updates).toEqual([expect.objectContaining({ id: "designation-pres" })]);
    expect(plan.creates).toEqual([expect.objectContaining({ memberId: "member-a", roleDefinitionId: "role-vp" })]);
    expect(plan.removals.map((row) => row.id)).toEqual(["designation-vp"]);
    expect(plan.events).toEqual([
      expect.objectContaining({ type: "UPDATE", role: { id: "role-president", name: "President", slug: "president" } }),
      expect.objectContaining({ type: "ADD", role: { id: "role-vp", name: "Vice President", slug: "vice-president" } }),
      expect.objectContaining({ type: "REMOVE", role: { id: "role-vp", name: "Vice President", slug: "vice-president" } }),
    ]);
    expect(plan.removals.map((row) => row.id)).not.toContain("foreign-row");
  });

  it("removes only exact target-role holders while preserving unrelated legacy rows unchanged", () => {
    const plan = reconcileExactRoleRemoval({
      chapterId: "chapter-a",
      role: { id: "role-vp", chapterId: "chapter-a", name: "Vice President", slug: "vice-president" },
      existing: [
        ...rows,
        { id: "legacy-unrelated", chapterId: "chapter-a", memberId: "member-a", roleDefinitionId: "role-president", title: "Legacy", isPrimary: false, order: 9 },
      ],
    });

    expect(plan.removals.map((row) => row.id)).toEqual(["designation-vp"]);
    expect(plan.unchanged.map((row) => row.id)).toEqual(["designation-pres", "legacy-unrelated"]);
    expect(plan.events).toEqual([expect.objectContaining({
      type: "REMOVE", designationId: "designation-vp", role: { id: "role-vp", name: "Vice President", slug: "vice-president" },
    })]);
    expect(plan.removals.map((row) => row.id)).not.toContain("foreign-row");
  });
});
