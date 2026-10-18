import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findUnique: vi.fn(),
  findUser: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: mocks.findUnique },
    user: { findUnique: mocks.findUser },
    $transaction: mocks.transaction,
  },
}));

import { DELETE } from "../route";

const chapterId = "audit-retained-chapter";
const params = { params: Promise.resolve({ chapterId }) };

function hardDeleteRequest() {
  return new NextRequest(`http://localhost/api/chapters/${chapterId}?hard=true`, {
    method: "DELETE",
  });
}

describe("DELETE /api/chapters/[chapterId]?hard=true retained stats history", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "platform-admin", role: "SUPER_ADMIN" } });
    // Keep the real live guard; the audit-conflict domain fixture supplies
    // current actor/chapter facts instead of relying on session role claims.
    mocks.findUser.mockResolvedValue({
      id: "platform-admin", role: "SUPER_ADMIN", status: "ACTIVE",
      activationPending: false, chapterId: null, memberId: null,
      allowedPages: [], updatedAt: new Date("2026-10-03T00:00:00Z"),
    });
    mocks.findUnique.mockResolvedValue({
      id: chapterId, slug: "audit-retained", status: "ACTIVE", settings: {},
      updatedAt: new Date("2026-10-03T00:00:00Z"),
    });
  });

  it("returns an actionable conflict when immutable stats history blocks the purge", async () => {
    mocks.transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("retained audit", {
      code: "P2003",
      clientVersion: "test",
      meta: { field_name: "StatsChangeHistory_chapterId_fkey (index)" },
    }));

    const response = await DELETE(hardDeleteRequest(), params);

    expect(mocks.findUser).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "platform-admin" } }));
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      code: 'STATS_HISTORY_RETAINED',
      error: "Chapter cannot be permanently deleted while retained stats history exists",
    });
  });

  it("does not relabel an unrelated foreign-key failure as retained permission history", async () => {
    mocks.transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("unrelated", {
      code: "P2003",
      clientVersion: "test",
      meta: { field_name: "Unrelated_child_fkey (index)" },
    }));

    const response = await DELETE(hardDeleteRequest(), params);

    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(500);
  });
  it("denies a currently inactive actor despite stale super-admin claims before the purge", async () => {
    mocks.findUser.mockResolvedValue({ id: "platform-admin", role: "SUPER_ADMIN", status: "INACTIVE", activationPending: false });
    expect((await DELETE(hardDeleteRequest(), params)).status).toBe(403);
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it("retains the live super-admin-only purge rule for a current chapter admin", async () => {
    mocks.findUser.mockResolvedValue({ id: "platform-admin", role: "CHAPTER_ADMIN", status: "ACTIVE", activationPending: false, chapterId, memberId: null, allowedPages: [], updatedAt: new Date() });
    expect((await DELETE(hardDeleteRequest(), params)).status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });});
