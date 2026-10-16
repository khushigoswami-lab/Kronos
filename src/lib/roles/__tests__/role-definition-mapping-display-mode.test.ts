// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { ChapterActionActor } from "../../authorization/chapter-action";

const mocks = vi.hoisted(() => ({ lock: vi.fn(), validate: vi.fn(), replace: vi.fn() }));
vi.mock("../../prisma", () => ({ prisma: {} }));
vi.mock("../../ppt/role-slide-mapping-service", () => ({
  lockOwnedRoles: mocks.lock,
  validateOperations: mocks.validate,
  replaceValidatedMappings: mocks.replace,
}));

import { createRoleDefinition, replaceRoleSlideMappings, updateRoleDefinition } from "../role-definition-mutations";

const chapterId = "chapter-a";
const actor = { userId: "actor", role: "SUPER_ADMIN", memberId: null, chapterId, capabilities: ["roles.manage", "ppt.edit"], permissionRevision: "r" } as unknown as ChapterActionActor;
const link = { slideId: "slide_67_vp_announcement", displayOrder: 0, templateKey: "single_person" };

function fakeDb(role: Record<string, unknown>, liveActor: ChapterActionActor = actor) {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: chapterId, status: "ACTIVE" }]),
    user: { findUnique: vi.fn().mockResolvedValue({ ...liveActor, status: "ACTIVE", activationPending: false, memberId: "member-a", allowedPages: [] }) },
    member: { findFirst: vi.fn().mockResolvedValue({ id: "member-a" }) },
    chapterDesignation: { count: vi.fn().mockResolvedValue(1) },
    chapter: { findUniqueOrThrow: vi.fn().mockResolvedValue({ settings: {} }) },
    roleDefinition: {
      aggregate: vi.fn().mockResolvedValue({ _max: { displayOrder: 0 } }),
      create: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ displayMode: "COMPANY_INFO", ...role, ...data, slideMappings: [] })),
      update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...role, ...data, slideMappings: [] })),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ ...role, slideMappings: [] }),
    },
    roleSlideMapping: { findMany: vi.fn().mockResolvedValue([]) },
    roleAssignmentEvent: { create: vi.fn() },
  };
  return { db: { $transaction: (callback: (t: typeof tx) => unknown) => callback(tx) } as unknown as PrismaClient, tx };
}
const mappedModes = () => (mocks.replace.mock.calls[0][3] as { mappings: { displayMode: string }[] }[])[0].mappings.map((row) => row.displayMode);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.validate.mockResolvedValue(undefined);
  mocks.replace.mockResolvedValue(undefined);
});

describe("new role links default to the role's subtitle mode", () => {
  it("create: a link without a mode stores the new role's mode", async () => {
    const { db } = fakeDb({ id: "role-1", name: "Vice President", slideMappings: [] });
    await createRoleDefinition(chapterId, actor, { name: "Vice President", frequency: "TENURE", allowMultiple: false, displayMode: "MEMBER_NAME", mappings: [link] }, db);
    expect(mappedModes()).toEqual(["MEMBER_NAME"]);
  });

  it("create without a role mode falls back to the database default COMPANY_INFO", async () => {
    const { db } = fakeDb({ id: "role-1", name: "Vice President", slideMappings: [] });
    await createRoleDefinition(chapterId, actor, { name: "Vice President", frequency: "TENURE", allowMultiple: false, mappings: [link] }, db);
    expect(mappedModes()).toEqual(["COMPANY_INFO"]);
  });

  it("update: uses the role's new mode when metadata changes, else its stored mode; an explicit link mode still wins", async () => {
    const stored = { id: "role-1", name: "Vice President", displayMode: "COMPANY_ONLY", mappingRevision: 0, isActive: true, slideMappings: [] };
    mocks.lock.mockResolvedValue([stored]);
    const first = fakeDb(stored);
    await updateRoleDefinition(chapterId, "role-1", actor, { displayMode: "BLANK", mappings: [link] }, first.db);
    expect(mappedModes()).toEqual(["BLANK"]);
    mocks.replace.mockClear();
    const second = fakeDb(stored);
    await updateRoleDefinition(chapterId, "role-1", actor, { mappings: [link, { ...link, slideId: "slide_21c_one_plus", templateKey: "multi_person", displayMode: "ROLE_TITLE" }] }, second.db);
    expect(mappedModes()).toEqual(["COMPANY_ONLY", "ROLE_TITLE"]);
  });

  it("mapping-only replace uses the stored role mode", async () => {
    const stored = { id: "role-1", name: "Vice President", displayMode: "MEMBER_NAME", mappingRevision: 0, isActive: true, slideMappings: [] };
    mocks.lock.mockResolvedValue([stored]);
    const { db } = fakeDb(stored);
    await replaceRoleSlideMappings(chapterId, "role-1", actor, { mappings: [link] }, db);
    expect(mappedModes()).toEqual(["MEMBER_NAME"]);
  });
});

describe("Showrunner protected role boundary", () => {
  const showrunner = { ...actor, role: "LT_MEMBER", capabilities: ["assignments.manage", "ppt.edit"] } as ChapterActionActor;
  const ordinary = { id: "role-1", chapterId, name: "Presenter", slug: "presenter", displayMode: "MEMBER_NAME", mappingRevision: 0, isActive: true, slideMappings: [] };
  it("creates an ordinary role using assignment capability", async () => {
    const { db, tx } = fakeDb(ordinary, showrunner);
    await createRoleDefinition(chapterId, showrunner, { name: "Presenter", frequency: "WEEKLY", allowMultiple: false }, db);
    expect(tx.roleDefinition.create).toHaveBeenCalledTimes(1);
  });
  it.each(["Showrunner", "President", "VP", "Vice President"])("denies creation of reserved role %s", async name => {
    const { db, tx } = fakeDb(ordinary, showrunner);
    await expect(createRoleDefinition(chapterId, showrunner, { name, frequency: "TENURE", allowMultiple: false }, db)).rejects.toMatchObject({ status: 403 });
    expect(tx.roleDefinition.create).not.toHaveBeenCalled();
  });
  it.each(["showrunner", "president", "vp", "vice-president"])("denies rename and deactivation based on stored %s slug", async slug => {
    const stored = { ...ordinary, slug };
    mocks.lock.mockResolvedValue([stored]);
    for (const input of [{ name: "Changed Role" }, { isActive: false }]) {
      const { db, tx } = fakeDb(stored, showrunner);
      await expect(updateRoleDefinition(chapterId, stored.id, showrunner, input, db)).rejects.toMatchObject({ status: 403 });
      expect(tx.roleDefinition.update).not.toHaveBeenCalled();
    }
  });
  it.each(["Showrunner", "President", "VP", "Vice-President"])("denies renaming an ordinary role to %s", async name => {
    mocks.lock.mockResolvedValue([ordinary]);
    const { db, tx } = fakeDb(ordinary, showrunner);
    await expect(updateRoleDefinition(chapterId, ordinary.id, showrunner, { name }, db)).rejects.toMatchObject({ status: 403 });
    expect(tx.roleDefinition.update).not.toHaveBeenCalled();
  });
  it("lets Showrunner edit ordinary roles and link slides", async () => {
    mocks.lock.mockResolvedValue([ordinary]);
    const { db, tx } = fakeDb(ordinary, showrunner);
    await updateRoleDefinition(chapterId, ordinary.id, showrunner, { name: "Weekly Presenter" }, db);
    expect(tx.roleDefinition.update).toHaveBeenCalledTimes(1);
    await replaceRoleSlideMappings(chapterId, ordinary.id, showrunner, { mappings: [link] }, db);
    expect(mappedModes()).toEqual(["MEMBER_NAME"]);
  });
  it("preserves admin protected role rename", async () => {
    const stored = { ...ordinary, slug: "president" }; mocks.lock.mockResolvedValue([stored]);
    const { db, tx } = fakeDb(stored);
    await updateRoleDefinition(chapterId, stored.id, { ...actor, role: "CHAPTER_ADMIN" }, { name: "Chapter President" }, db);
    expect(tx.roleDefinition.update).toHaveBeenCalledTimes(1);
  });
});

describe("locked assignment actor authority", () => {
  const ordinary = { id: "role-1", chapterId, name: "Presenter", slug: "presenter", displayMode: "MEMBER_NAME", mappingRevision: 0, isActive: true, slideMappings: [] };
  it("rejects an old admin proof after demotion to ordinary LT", async () => {
    const { db, tx } = fakeDb(ordinary, { ...actor, role: "LT_MEMBER" });
    tx.chapterDesignation.count.mockResolvedValue(0);
    await expect(createRoleDefinition(chapterId, actor, { name: "President", frequency: "TENURE", allowMultiple: false }, db)).rejects.toMatchObject({ status: 403 });
    expect(tx.roleDefinition.create).not.toHaveBeenCalled();
  });
  it("rejects a revoked Showrunner proof before an ordinary role write", async () => {
    const showrunner = { ...actor, role: "LT_MEMBER", capabilities: ["assignments.manage", "ppt.edit"] } as ChapterActionActor;
    const { db, tx } = fakeDb(ordinary, showrunner);
    tx.chapterDesignation.count.mockResolvedValue(0);
    await expect(createRoleDefinition(chapterId, showrunner, { name: "Presenter", frequency: "WEEKLY", allowMultiple: false }, db)).rejects.toMatchObject({ status: 403 });
    expect(tx.roleDefinition.create).not.toHaveBeenCalled();
  });
  it("does not let Showrunner reactivate protected authority", async () => {
    const showrunner = { ...actor, role: "LT_MEMBER", capabilities: ["assignments.manage", "ppt.edit"] } as ChapterActionActor;
    const stored = { ...ordinary, slug: "president", isActive: false }; mocks.lock.mockResolvedValue([stored]);
    const { db, tx } = fakeDb(stored, showrunner);
    await expect(updateRoleDefinition(chapterId, stored.id, showrunner, { isActive: true }, db)).rejects.toMatchObject({ status: 403 });
    expect(tx.roleDefinition.update).not.toHaveBeenCalled();
  });
});
