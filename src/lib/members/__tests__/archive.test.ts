import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  isMemberArchived,
  isRecentlyRemoved,
  archiveStaleInactiveMembers,
  getThirtyDaysAgo,
  ARCHIVE_THRESHOLD_DAYS,
} from "../archive";
import { prisma } from "@/lib/prisma";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    member: {
      updateMany: vi.fn(),
      update: vi.fn(),
    },
  },
}));

describe("S7.1 Member Archival Rules", () => {
  const now = new Date("2026-10-17T12:00:00.000Z");
  const twentyDaysAgo = new Date("2026-09-27T12:00:00.000Z");
  const thirtyOneDaysAgo = new Date("2026-09-16T12:00:00.000Z");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("isMemberArchived", () => {
    it("SC1: active member is not archived", () => {
      expect(isMemberArchived({ status: "ACTIVE" }, now)).toBe(false);
    });

    it("SC1: inactive member dropped within 30 days is NOT archived (Recently removed)", () => {
      const member = {
        status: "INACTIVE",
        droppedAt: twentyDaysAgo,
        isArchived: false,
        waitingForBni: false,
      };
      expect(isMemberArchived(member, now)).toBe(false);
      expect(isRecentlyRemoved(member, now)).toBe(true);
    });

    it("SC2: inactive member dropped > 30 days ago IS archived", () => {
      const member = {
        status: "INACTIVE",
        droppedAt: thirtyOneDaysAgo,
        isArchived: false,
        waitingForBni: false,
      };
      expect(isMemberArchived(member, now)).toBe(true);
      expect(isRecentlyRemoved(member, now)).toBe(false);
    });

    it("SC2: member with isArchived=true is always archived", () => {
      const member = {
        status: "INACTIVE",
        droppedAt: twentyDaysAgo,
        isArchived: true,
      };
      expect(isMemberArchived(member, now)).toBe(true);
    });

    it("SC3: waiting member (waitingForBni=true) is NEVER archived even if dropped > 30 days ago", () => {
      const waitingMember = {
        status: "INACTIVE",
        droppedAt: thirtyOneDaysAgo,
        waitingForBni: true,
        isArchived: false,
      };
      expect(isMemberArchived(waitingMember, now)).toBe(false);
    });
  });

  describe("archiveStaleInactiveMembers batch worker", () => {
    it("SC2 & SC3: updates stale inactive members while strictly excluding waitingForBni=true", async () => {
      vi.mocked(prisma.member.updateMany).mockResolvedValue({ count: 5 });

      const res = await archiveStaleInactiveMembers({ chapterId: "ch-1", now });

      expect(res.count).toBe(5);
      expect(prisma.member.updateMany).toHaveBeenCalledWith({
        where: {
          chapterId: "ch-1",
          status: "INACTIVE",
          isArchived: false,
          waitingForBni: false,
          droppedAt: {
            lte: getThirtyDaysAgo(now),
          },
        },
        data: {
          isArchived: true,
          archivedAt: now,
        },
      });
    });
  });
});
