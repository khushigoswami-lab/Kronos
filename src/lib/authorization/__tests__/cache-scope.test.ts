import { describe, expect, it } from "vitest";
import { actorCacheScope, selectedChapterStorageKey } from "../cache-scope";

describe("actor cache scope", () => {
  it("changes when a later login has a different actor or permission revision", () => {
    const adminA = actorCacheScope({
      id: "admin-a",
      role: "SUPER_ADMIN",
      chapterId: "chapter-a",
      permissionRevision: "rev-1",
    });
    const memberB = actorCacheScope({
      id: "member-b",
      role: "LT_MEMBER",
      chapterId: "chapter-b",
      permissionRevision: "rev-2",
    });

    expect(adminA).not.toBe(memberB);
    expect(actorCacheScope({ ...{ id: "admin-a", role: "SUPER_ADMIN", chapterId: "chapter-a" }, permissionRevision: "rev-2" })).not.toBe(adminA);
  });

  it("never stores an actor's chapter selection under a shared browser key", () => {
    expect(selectedChapterStorageKey("admin-a")).toBe("selectedChapterId:admin-a");
    expect(selectedChapterStorageKey("member-b")).toBe("selectedChapterId:member-b");
  });

  it("changes when one Super Admin changes their explicit chapter context", () => {
    const actor = {
      id: "admin-a",
      role: "SUPER_ADMIN",
      chapterId: null,
      permissionRevision: "rev-1",
    };

    expect(actorCacheScope(actor, "chapter-a")).not.toBe(actorCacheScope(actor, "chapter-b"));
  });
});
