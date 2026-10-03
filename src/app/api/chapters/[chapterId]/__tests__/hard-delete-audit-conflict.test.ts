import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  findUnique: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    chapter: { findUnique: mocks.findUnique },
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

describe("DELETE /api/chapters/[chapterId]?hard=true retained permission audit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ user: { id: "platform-admin", role: "SUPER_ADMIN" } });
    mocks.findUnique.mockResolvedValue({ id: chapterId, slug: "audit-retained" });
  });

  it("returns an actionable conflict when immutable permission history blocks the purge", async () => {
    mocks.transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("retained audit", {
      code: "P2003",
      clientVersion: "test",
      meta: { field_name: "ChapterPermissionAudit_actorUserId_fkey (index)" },
    }));

    const response = await DELETE(hardDeleteRequest(), params);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: "Chapter cannot be permanently deleted while retained permission audit history exists",
    });
  });

  it("does not relabel an unrelated foreign-key failure as retained permission history", async () => {
    mocks.transaction.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("unrelated", {
      code: "P2003",
      clientVersion: "test",
      meta: { field_name: "Unrelated_child_fkey (index)" },
    }));

    const response = await DELETE(hardDeleteRequest(), params);

    expect(response.status).toBe(500);
  });
});
