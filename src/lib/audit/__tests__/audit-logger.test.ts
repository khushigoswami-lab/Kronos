import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuditLog } = vi.hoisted(() => ({
  mockAuditLog: {
    create: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    findUnique: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    auditLog: mockAuditLog,
  },
}));

import {
  recordAuditLog,
  getAuditLogs,
  getAuditLogById,
} from "../audit-logger";

describe("S7.2 Unified Audit Logger Service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("recordAuditLog", () => {
    it("creates an audit log entry with structured details", async () => {
      const entry = {
        id: "log-1",
        createdAt: new Date(),
        actorUserId: "user-1",
        actorEmail: "admin@example.com",
        actorRole: "SUPER_ADMIN",
        chapterId: "chapter-1",
        entityType: "MEMBER",
        entityId: "member-1",
        action: "MEMBER_ARCHIVE",
        details: { reason: "Inactive > 30 days" },
        ipAddress: "192.168.1.1",
        userAgent: "TestAgent/1.0",
      };
      mockAuditLog.create.mockResolvedValue(entry);

      const result = await recordAuditLog({
        actorUserId: "user-1",
        actorEmail: "admin@example.com",
        actorRole: "SUPER_ADMIN",
        chapterId: "chapter-1",
        entityType: "MEMBER",
        entityId: "member-1",
        action: "MEMBER_ARCHIVE",
        details: { reason: "Inactive > 30 days" },
        ipAddress: "192.168.1.1",
        userAgent: "TestAgent/1.0",
      });

      expect(mockAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          actorUserId: "user-1",
          actorEmail: "admin@example.com",
          actorRole: "SUPER_ADMIN",
          chapterId: "chapter-1",
          entityType: "MEMBER",
          entityId: "member-1",
          action: "MEMBER_ARCHIVE",
          details: { reason: "Inactive > 30 days" },
          ipAddress: "192.168.1.1",
          userAgent: "TestAgent/1.0",
        }),
      });
      expect(result).toEqual(entry);
    });

    it("catches errors safely and returns null without throwing", async () => {
      mockAuditLog.create.mockRejectedValue(new Error("Database error"));

      const result = await recordAuditLog({
        entityType: "SETTINGS",
        action: "SETTINGS_UPDATE",
      });

      expect(result).toBeNull();
    });
  });

  describe("getAuditLogs", () => {
    it("queries audit logs with pagination and filters", async () => {
      const entries = [
        { id: "log-1", entityType: "MEMBER", action: "MEMBER_UPDATE" },
      ];
      mockAuditLog.count.mockResolvedValue(1);
      mockAuditLog.findMany.mockResolvedValue(entries);

      const result = await getAuditLogs({
        chapterId: "chapter-1",
        entityType: "MEMBER",
        page: 1,
        limit: 10,
      });

      expect(mockAuditLog.count).toHaveBeenCalledWith({
        where: {
          chapterId: "chapter-1",
          entityType: "MEMBER",
        },
      });
      expect(mockAuditLog.findMany).toHaveBeenCalledWith({
        where: {
          chapterId: "chapter-1",
          entityType: "MEMBER",
        },
        orderBy: { createdAt: "desc" },
        skip: 0,
        take: 10,
      });
      expect(result.data).toEqual(entries);
      expect(result.total).toBe(1);
      expect(result.totalPages).toBe(1);
    });
  });

  describe("getAuditLogById", () => {
    it("retrieves a single log by id", async () => {
      const entry = { id: "log-1", action: "TEST" };
      mockAuditLog.findUnique.mockResolvedValue(entry);

      const result = await getAuditLogById("log-1");
      expect(mockAuditLog.findUnique).toHaveBeenCalledWith({
        where: { id: "log-1" },
      });
      expect(result).toEqual(entry);
    });
  });
});
