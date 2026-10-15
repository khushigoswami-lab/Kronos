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
      desired: [{ id: "designation-pres", memberId: "member-a", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      activeOwnedMemberIds: ["member-a", "member-b"],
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
      activeOwnedMemberIds: ["member-a", "member-b"],
      roles,
    })).toThrow(ChapterDesignationReconcileError);
  });

  it("requires active role IDs and member IDs that belong to the selected chapter", () => {
    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: rows,
      desired: [{ memberId: "member-a", roleDefinitionId: "role-disabled", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      activeOwnedMemberIds: ["member-a", "member-b"],
      roles,
    })).toThrow(/active role/i);

    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: rows,
      desired: [{ memberId: "member-foreign", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      activeOwnedMemberIds: ["member-a", "member-b"],
      roles,
    })).toThrow(/member/i);

    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: rows,
      desired: [{ memberId: "member-a", roleDefinitionId: "role-foreign", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-a", "member-b"],
      activeOwnedMemberIds: ["member-a", "member-b"],
      roles: [...roles, { id: "role-foreign", chapterId: "chapter-b", name: "Foreign", slug: "foreign", isActive: true }],
    })).toThrow(/selected chapter/i);
  });

  it("retains an unchanged active-role assignment for an inactive local member", () => {
    const historical = { id: "designation-retired", chapterId: "chapter-a", memberId: "member-retired", roleDefinitionId: "role-president", title: "Historical", isPrimary: true, order: 7 } as const;

    const plan = reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: [historical],
      desired: [
        { id: historical.id, memberId: historical.memberId, roleDefinitionId: historical.roleDefinitionId, title: historical.title, isPrimary: historical.isPrimary, order: historical.order },
        { memberId: "member-a", roleDefinitionId: "role-vp", title: null, isPrimary: false, order: 8 },
      ],
      ownedMemberIds: ["member-retired", "member-a"],
      activeOwnedMemberIds: ["member-a"],
      roles,
    });

    expect(plan.unchanged).toEqual([historical]);
    expect(plan.creates).toEqual([expect.objectContaining({ memberId: "member-a", roleDefinitionId: "role-vp" })]);
    expect(plan.updates).toEqual([]);
    expect(plan.events).toEqual([expect.objectContaining({ type: "ADD", memberId: "member-a" })]);
  });

  it("rejects an edit to an active-role assignment for an inactive local member", () => {
    const historical = { id: "designation-retired", chapterId: "chapter-a", memberId: "member-retired", roleDefinitionId: "role-president", title: "Historical", isPrimary: true, order: 7 } as const;

    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: [historical],
      desired: [{ id: historical.id, memberId: historical.memberId, roleDefinitionId: historical.roleDefinitionId, title: "Changed", isPrimary: true, order: 7 }],
      ownedMemberIds: ["member-retired"],
      activeOwnedMemberIds: [],
      roles,
    })).toThrow(/inactive member assignments are readonly/i);
  });

  it("rejects a new active-role assignment for an inactive local member", () => {
    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: [],
      desired: [{ memberId: "member-retired", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 }],
      ownedMemberIds: ["member-retired"],
      activeOwnedMemberIds: [],
      roles,
    })).toThrow(/new assignment member must be active/i);
  });

  describe("K3.1: a departed (inactive) holder does not block the Assignments page", () => {
    const departed = { id: "designation-departed", chapterId: "chapter-a", memberId: "member-departed", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 } as const;
    const departedKeep = { id: departed.id, memberId: departed.memberId, roleDefinitionId: departed.roleDefinitionId, title: null, isPrimary: true, order: 0 };
    const owned = { ownedMemberIds: ["member-departed", "member-a", "member-b"], activeOwnedMemberIds: ["member-a", "member-b"] };

    it("SC2 remove: an admin can remove the inactive holder, with a REMOVE event", () => {
      const plan = reconcileChapterDesignations({
        scope: { kind: "CHAPTER", chapterId: "chapter-a" },
        existing: [departed],
        desired: [],
        ...owned,
        roles,
      });

      expect(plan.removals).toEqual([departed]);
      expect(plan.events).toEqual([expect.objectContaining({ type: "REMOVE", designationId: departed.id, memberId: "member-departed" })]);
    });

    it("SC2 replace: the inactive holder can be replaced by an active member in one save", () => {
      const plan = reconcileChapterDesignations({
        scope: { kind: "CHAPTER", chapterId: "chapter-a" },
        existing: [departed],
        desired: [{ memberId: "member-a", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 }],
        ...owned,
        roles,
      });

      expect(plan.removals).toEqual([departed]);
      expect(plan.creates).toEqual([expect.objectContaining({ memberId: "member-a", roleDefinitionId: "role-president" })]);
      expect(plan.events.map((event) => [event.type, event.memberId]).sort()).toEqual([
        ["ADD", "member-a"],
        ["REMOVE", "member-departed"],
      ]);
    });

    it("SC1/SC3: saving other roles with the inactive holder unchanged succeeds and leaves that row alone", () => {
      const plan = reconcileChapterDesignations({
        scope: { kind: "CHAPTER", chapterId: "chapter-a" },
        existing: [departed, rows[1]],
        desired: [
          departedKeep,
          { id: rows[1].id, memberId: rows[1].memberId, roleDefinitionId: rows[1].roleDefinitionId, title: "Growth and Retention", isPrimary: false, order: 0 },
        ],
        ...owned,
        roles,
      });

      expect(plan.unchanged).toEqual([departed]);
      expect(plan.updates.map((update) => update.id)).toEqual([rows[1].id]);
      expect(plan.events).toHaveLength(1);
      expect(plan.events[0]).toMatchObject({ type: "UPDATE", designationId: rows[1].id });
    });
  });

  it("keeps the chapter membership guard for an unchanged assignment", () => {
    const foreignHolder = { id: "designation-foreign-holder", chapterId: "chapter-a", memberId: "member-foreign", roleDefinitionId: "role-president", title: null, isPrimary: true, order: 0 } as const;

    expect(() => reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: [foreignHolder],
      desired: [{ id: foreignHolder.id, memberId: foreignHolder.memberId, roleDefinitionId: foreignHolder.roleDefinitionId, title: foreignHolder.title, isPrimary: foreignHolder.isPrimary, order: foreignHolder.order }],
      ownedMemberIds: ["member-a"],
      activeOwnedMemberIds: ["member-a"],
      roles,
    })).toThrow(/member must belong to the selected chapter/i);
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
      desired: [{ id: "designation-legacy", memberId: "member-retired", roleDefinitionId: inactiveRole.id, title: "Historical", isPrimary: false, order: 8 }],
      ownedMemberIds: ["member-retired"],
      activeOwnedMemberIds: [],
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
      activeOwnedMemberIds: [],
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
      desired: [{ id: "designation-legacy", memberId: "member-retired", roleDefinitionId: inactiveRole.id, title: "Changed", isPrimary: false, order: 8 }],
      ownedMemberIds: ["member-retired"],
      activeOwnedMemberIds: ["member-retired"],
      roles: [inactiveRole],
    })).toThrow(/inactive role.*readonly/i);
  });

  it("retains title-distinct sub-roles for the same member and role by their exact IDs", () => {
    const subRoleRows = [
      { id: "designation-growth", chapterId: "chapter-a", memberId: "member-a", roleDefinitionId: "role-vp", title: "Growth", isPrimary: false, order: 1 },
      { id: "designation-education", chapterId: "chapter-a", memberId: "member-a", roleDefinitionId: "role-vp", title: "Education", isPrimary: false, order: 2 },
    ] as const;

    const plan = reconcileChapterDesignations({
      scope: { kind: "MEMBER", chapterId: "chapter-a", memberId: "member-a" },
      existing: subRoleRows,
      desired: subRoleRows.map(({ id, memberId, roleDefinitionId, title, isPrimary, order }) => ({ id, memberId, roleDefinitionId, title, isPrimary, order })),
      ownedMemberIds: ["member-a"],
      activeOwnedMemberIds: ["member-a"],
      roles,
    });

    expect(plan.unchanged.map((row) => row.id)).toEqual(["designation-growth", "designation-education"]);
    expect(plan.events).toEqual([]);
  });

  it("maps an unambiguous legacy full tuple to its existing ID but refuses an id-less title change", () => {
    const existing = [{ id: "designation-growth", chapterId: "chapter-a", memberId: "member-a", roleDefinitionId: "role-vp", title: "Growth", isPrimary: false, order: 1 }] as const;

    const legacyPlan = reconcileChapterDesignations({
      scope: { kind: "MEMBER", chapterId: "chapter-a", memberId: "member-a" },
      existing,
      desired: [{ memberId: "member-a", roleDefinitionId: "role-vp", title: "Growth", isPrimary: true, order: 2 }],
      ownedMemberIds: ["member-a"],
      activeOwnedMemberIds: ["member-a"],
      roles,
    });
    expect(legacyPlan.updates).toEqual([expect.objectContaining({ id: "designation-growth", after: expect.objectContaining({ isPrimary: true, order: 2 }) })]);

    expect(() => reconcileChapterDesignations({
      scope: { kind: "MEMBER", chapterId: "chapter-a", memberId: "member-a" },
      existing,
      desired: [{ memberId: "member-a", roleDefinitionId: "role-vp", title: "Education", isPrimary: false, order: 1 }],
      ownedMemberIds: ["member-a"],
      activeOwnedMemberIds: ["member-a"],
      roles,
    })).toThrow(/title change.*id/i);
  });

  it("rejects an ambiguous legacy full tuple without selecting or replacing either row", () => {
    const duplicateLegacyRows = [
      { id: "designation-growth-a", chapterId: "chapter-a", memberId: "member-a", roleDefinitionId: "role-vp", title: "Growth", isPrimary: false, order: 1 },
      { id: "designation-growth-b", chapterId: "chapter-a", memberId: "member-a", roleDefinitionId: "role-vp", title: "Growth", isPrimary: false, order: 2 },
    ] as const;

    expect(() => reconcileChapterDesignations({
      scope: { kind: "MEMBER", chapterId: "chapter-a", memberId: "member-a" },
      existing: duplicateLegacyRows,
      desired: [{ memberId: "member-a", roleDefinitionId: "role-vp", title: "Growth", isPrimary: true, order: 3 }],
      ownedMemberIds: ["member-a"],
      activeOwnedMemberIds: ["member-a"],
      roles,
    })).toThrow(/legacy designation matching is ambiguous/i);
  });

  it("creates, updates and removes only selected chapter rows with role snapshots for append-only events", () => {
    const plan = reconcileChapterDesignations({
      scope: { kind: "CHAPTER", chapterId: "chapter-a" },
      existing: rows,
      desired: [
        { id: "designation-pres", memberId: "member-a", roleDefinitionId: "role-president", title: "Chair", isPrimary: true, order: 0 },
        { memberId: "member-a", roleDefinitionId: "role-vp", title: null, isPrimary: false, order: 1 },
      ],
      ownedMemberIds: ["member-a", "member-b"],
      activeOwnedMemberIds: ["member-a", "member-b"],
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
