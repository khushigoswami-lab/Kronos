import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export type AuditEntityType =
  | "MEMBER"
  | "PROFILE"
  | "SETTINGS"
  | "SEATING"
  | "CHAPTER"
  | "USER";

export interface CreateAuditLogInput {
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  chapterId?: string | null;
  entityType: string;
  entityId?: string | null;
  action: string;
  details?: Record<string, unknown> | Prisma.InputJsonValue | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface GetAuditLogsParams {
  chapterId?: string | null;
  entityType?: string | null;
  action?: string | null;
  actorUserId?: string | null;
  page?: number;
  limit?: number;
}

export async function recordAuditLog(input: CreateAuditLogInput) {
  try {
    if (!prisma?.auditLog) {
      return null;
    }

    const log = await prisma.auditLog.create({
      data: {
        actorUserId: input.actorUserId ?? null,
        actorEmail: input.actorEmail ?? null,
        actorRole: input.actorRole ?? null,
        chapterId: input.chapterId ?? null,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        action: input.action,
        details: (input.details as Prisma.InputJsonValue) ?? undefined,
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });

    return log;
  } catch (error) {
    console.error("[AuditLogger] Failed to write audit log:", error);
    return null;
  }
}

export async function getAuditLogs(params: GetAuditLogsParams = {}) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 25));
  const skip = (page - 1) * limit;

  const where: Prisma.AuditLogWhereInput = {};

  if (params.chapterId) {
    where.chapterId = params.chapterId;
  }
  if (params.entityType) {
    where.entityType = params.entityType;
  }
  if (params.action) {
    where.action = params.action;
  }
  if (params.actorUserId) {
    where.actorUserId = params.actorUserId;
  }

  if (!prisma?.auditLog) {
    return { data: [], total: 0, page, limit, totalPages: 0 };
  }

  const [total, data] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
  ]);

  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

export async function getAuditLogById(id: string) {
  if (!prisma?.auditLog) {
    return null;
  }

  return prisma.auditLog.findUnique({
    where: { id },
  });
}
