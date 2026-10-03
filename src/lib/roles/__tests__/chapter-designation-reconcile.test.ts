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

  it("keeps an unchanged inactive-role holder readonly when a caller round-trips it", () => {
    const inactiveRole = { id: "role-legacy", chapterId: "chapter-a", name: "Legacy officer", slug: "legacy-officer", isActive: false };
    const inactiveRow = {
      id: "designation-legacy", chapterId: "chapter-a", memberId: "member-retired", roleDefinitionId: inactiveRole.id,
      title: "Historical", isPrimary: false, order: 8,
    };

    const plan = reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: [inactiveRow],
      desired: [{ memberId: "member-retired", roleDefinitionId: inactiveRole.id, title: "Historical", isPrimary: false, order: 8 }],
      ownedMemberIds: [],
      roles: [inactiveRole],
    });

    expect(plan.unchanged).toEqual([inactiveRow]);
    expect(plan.events).toEqual([]);
  });

  it("preserves an omitted inactive-role holder instead of treating omission as a removal", () => {
    const inactiveRole = { id: "role-legacy", chapterId: "chapter-a", name: "Legacy officer", slug: "legacy-officer", isActive: false };
    const inactiveRow = {
      id: "designation-legacy", chapterId: "chapter-a", memberId: "member-retired", roleDefinitionId: inactiveRole.id,
      title: "Historical", isPrimary: false, order: 8,
    };

    const plan = reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: [inactiveRow],
      desired: [],
      ownedMemberIds: [],
      roles: [inactiveRole],
    });

    expect(plan.unchanged).toEqual([inactiveRow]);
    expect(plan.removals).toEqual([]);
    expect(plan.events).toEqual([]);
  });

  it("rejects creation or mutation of an inactive-role assignment", () => {
    const inactiveRole = { id: "role-legacy", chapterId: "chapter-a", name: "Legacy officer", slug: "legacy-officer", isActive: false };
    const inactiveRow = {
      id: "designation-legacy", chapterId: "chapter-a", memberId: "member-retired", roleDefinitionId: inactiveRole.id,
      title: "Historical", isPrimary: false, order: 8,
    };

    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: [inactiveRow],
      desired: [{ memberId: "member-retired", roleDefinitionId: inactiveRole.id, title: "Changed", isPrimary: false, order: 8 }],
      ownedMemberIds: ["member-retired"],
      roles: [inactiveRole],
    })).toThrow(/inactive role.*readonly/i);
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
