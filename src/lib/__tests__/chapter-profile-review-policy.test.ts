import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";

const { mockPrisma, mockTx } = vi.hoisted(() => ({
  mockPrisma: { $transaction: vi.fn() },
  mockTx: {
    $queryRaw: vi.fn(),
    chapter: { update: vi.fn() },
    chapterPermissionAudit: { create: vi.fn() },
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));

import { updateProfileReviewApprovalPolicy } from "@/lib/chapter-profile-review-policy";

describe("updateProfileReviewApprovalPolicy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx));
    mockTx.$queryRaw.mockResolvedValue([
      {
        settings: {
          requireProfileOtp: true,
          permissions: { profileApprovalRoles: ["vp"], unrelatedLegacyFlag: true },
          profileReviewApprovalRoles: ["vp"],
        },
      },
    ]);
    mockTx.chapter.update.mockResolvedValue({
      settings: {
        requireProfileOtp: true,
        permissions: { profileApprovalRoles: ["vp"], unrelatedLegacyFlag: true },
        profileReviewApprovalRoles: ["showrunner"],
      },
    });
    mockTx.chapterPermissionAudit.create.mockResolvedValue({ id: "audit-1" });
  });

  it("locks the chapter then changes only the canonical policy and records an atomic audit", async () => {
    const result = await updateProfileReviewApprovalPolicy({
      chapterId: "chapter-a",
      actorUserId: "admin-a",
      profileReviewApprovalRoles: ["showrunner"],
    });

    expect(mockTx.chapter.update).toHaveBeenCalledWith({
      where: { id: "chapter-a" },
      data: {
        settings: {
          requireProfileOtp: true,
          permissions: { profileApprovalRoles: ["vp"], unrelatedLegacyFlag: true },
          profileReviewApprovalRoles: ["showrunner"],
        },
      },
      select: { settings: true },
    });
    expect(mockTx.chapterPermissionAudit.create).toHaveBeenCalledWith({
      data: {
        chapterId: "chapter-a",
        actorUserId: "admin-a",
        permissionKey: "profile.review.approve",
        beforeJson: { profileReviewApprovalRoles: ["vp"] },
        afterJson: { profileReviewApprovalRoles: ["showrunner"] },
      },
    });
    expect(result).toEqual({
      requireProfileOtp: true,
      permissions: { profileApprovalRoles: ["vp"], unrelatedLegacyFlag: true },
      profileReviewApprovalRoles: ["showrunner"],
    });
  });

  it("retries a PostgreSQL serialization failure surfaced from the raw row lock", async () => {
    mockPrisma.$transaction
      .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("serialization", {
        code: "P2010",
        clientVersion: "fixture",
        meta: { code: "40001" },
      }))
      .mockImplementationOnce(async (callback: (tx: typeof mockTx) => unknown) => callback(mockTx));

    await expect(updateProfileReviewApprovalPolicy({
      chapterId: "chapter-a",
      actorUserId: "admin-a",
      profileReviewApprovalRoles: ["vp"],
    })).resolves.toEqual(expect.objectContaining({ profileReviewApprovalRoles: ["showrunner"] }));
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(2);
  });
});
