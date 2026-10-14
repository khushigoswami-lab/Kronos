import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncRosterMember, shouldSkipDeactivation } from "../roster-sync";
import type { Prisma } from "@prisma/client";

describe("S2.2 roster override", () => {
  let row: { id: string; status: "ACTIVE" | "INACTIVE" | "ON_LEAVE"; waitingForBni: boolean; removedByAdminAt: Date | null };
  const log = vi.fn();
  const updateMany = vi.fn();
  const findFirst = vi.fn();
  const client = { member: { updateMany, findFirst } } as unknown as Pick<Prisma.TransactionClient, "member">;
  beforeEach(() => {
    vi.clearAllMocks();
    row = { id: "fixture", status: "INACTIVE", waitingForBni: true, removedByAdminAt: null };
    findFirst.mockImplementation(async () => ({ removedByAdminAt: row.removedByAdminAt }));
    updateMany.mockImplementation(async ({ where, data }) => {
      if (where.removedByAdminAt === null && row.removedByAdminAt !== null) return { count: 0 };
      Object.assign(row, data); return { count: 1 };
    });
  });
  function sync(isMatched = true, skipDeactivation = false) {
    return syncRosterMember(client, { ...row }, { chapterId: "chapter", isMatched, skipDeactivation, log });
  }
  it("keeps a matched removed member inactive and logs the skip without clearing waitingForBni", async () => {
    row.removedByAdminAt = new Date();
    expect(await sync()).toBe("skipped-admin");
    expect(row.status).toBe("INACTIVE");
    expect(row.waitingForBni).toBe(true);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("fixture"));
    expect(updateMany).not.toHaveBeenCalled();
  });
  it("Undo permits the next match to reactivate and clear waitingForBni", async () => {
    expect(await sync()).toBe("activated");
    expect(row).toMatchObject({ status: "ACTIVE", waitingForBni: false });
  });
  it("cannot reactivate from a stale snapshot after an admin removal", async () => {
    const snapshot = { ...row };
    row.removedByAdminAt = new Date();
    await syncRosterMember(client, snapshot, { chapterId: "chapter", isMatched: true, skipDeactivation: false, log });
    expect(row.status).toBe("INACTIVE");
    expect(row.waitingForBni).toBe(true);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("fixture"));
  });
  it("clears waitingForBni for an already-active matched member", async () => {
    row.status = "ACTIVE";
    expect(await sync()).toBe("updated");
    expect(row.waitingForBni).toBe(false);
  });
  it("does not deactivate an unmatched hand-added member", async () => {
    row.status = "ACTIVE";
    expect(await sync(false)).toBe("unchanged");
    expect(row.status).toBe("ACTIVE");
  });
  it("deactivates an unmatched active member only when G50 permits", async () => {
    row.status = "ACTIVE"; row.waitingForBni = false;
    expect(await sync(false, true)).toBe("unchanged");
    expect(row.status).toBe("ACTIVE");
    expect(await sync(false, false)).toBe("deactivated");
    expect(row.status).toBe("INACTIVE");
  });
  it.each([[5, 0, false], [6, 2, true], [6, 3, false], [10, 4, true], [10, 5, false]] as const)(
    "preserves G50 boundary (%i active, %i matched)", (active, matched, expected) => {
      expect(shouldSkipDeactivation(active, matched)).toBe(expected);
    });
});
