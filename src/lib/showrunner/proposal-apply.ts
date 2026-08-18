import { prisma } from "@/lib/prisma";
import type { PresidentUpdateTargetType } from "@prisma/client";

// ============================================================================
// President update proposal application.
//
// A proposal only mutates its target when the President APPROVES it. The
// `suggestedChanges` payload is re-validated here against the target type so
// the stored JSON can never drift into a shape that silently does something
// different later. Every mutation runs inside one transaction together with
// the proposal status flip — either the change lands and the proposal is
// APPROVED, or nothing happens.
//
// Supported `suggestedChanges` shapes (validated via zod in
// src/lib/validations/showrunner.ts):
//
//   PRESIDENT_TODO:
//     { action: "create", title, notes?, visibility? }
//     { action: "update", title?, notes?, visibility? }       (targetId = todo)
//     { action: "complete" }                                   (targetId = todo)
//     { action: "uncomplete" }                                 (targetId = todo)
//   MEETING_SCRIPT:
//     { action: "create", title, content }
//     { action: "update", title?, content? }                   (targetId = script)
// ============================================================================

export interface SuggestedChange {
  action: "create" | "update" | "complete" | "uncomplete";
  title?: string;
  notes?: string | null;
  visibility?: "ALL_MEMBERS" | "ROLE_HOLDERS";
  content?: string;
}

/**
 * Validate that the change shape is legal for the target type. Returns the
 * normalized change or throws for illegal combinations.
 */
export function validateChangeForTarget(
  targetType: PresidentUpdateTargetType,
  change: SuggestedChange,
  targetId: string | null,
): SuggestedChange {
  const legal: Record<PresidentUpdateTargetType, Set<SuggestedChange["action"]>> = {
    PRESIDENT_TODO: new Set(["create", "update", "complete", "uncomplete"]),
    MEETING_SCRIPT: new Set(["create", "update"]),
  };
  if (!legal[targetType].has(change.action)) {
    throw new Error(`Action "${change.action}" is not supported for ${targetType}`);
  }
  if (change.action === "create") {
    if (targetId) {
      throw new Error("Create proposals must not carry a targetId");
    }
  } else if (!targetId) {
    throw new Error(`Action "${change.action}" requires a targetId`);
  }
  if (change.action === "create" || change.action === "update") {
    if (targetType === "MEETING_SCRIPT") {
      if (change.action === "create" && (!change.title || !change.content)) {
        throw new Error("Meeting script create requires title and content");
      }
    }
  }
  return change;
}

/** Apply an approved change to the target row (inside the proposal's transaction). */
export async function applyApprovedChange(
  tx: Pick<typeof prisma, "presidentTodo" | "meetingScript">,
  targetType: PresidentUpdateTargetType,
  targetId: string | null,
  change: SuggestedChange,
  chapterId: string,
  reviewerUserId: string,
): Promise<void> {
  if (targetType === "PRESIDENT_TODO") {
    const todos = tx.presidentTodo as typeof prisma.presidentTodo;
    switch (change.action) {
      case "create": {
        const last = await todos.findFirst({
          where: { chapterId },
          orderBy: { displayOrder: "desc" },
          select: { displayOrder: true },
        });
        await todos.create({
          data: {
            chapterId,
            title: change.title as string,
            notes: change.notes ?? null,
            visibility: change.visibility ?? "ALL_MEMBERS",
            displayOrder: (last?.displayOrder ?? 0) + 1,
          },
        });
        return;
      }
      case "update": {
        await todos.update({
          where: { id: targetId as string },
          data: {
            title: change.title,
            notes: change.notes,
            visibility: change.visibility,
          },
        });
        return;
      }
      case "complete": {
        await todos.update({
          where: { id: targetId as string },
          data: {
            isCompleted: true,
            completedAt: new Date(),
            completedBy: reviewerUserId,
          },
        });
        return;
      }
      case "uncomplete": {
        await todos.update({
          where: { id: targetId as string },
          data: {
            isCompleted: false,
            completedAt: null,
            completedBy: null,
          },
        });
        return;
      }
    }
  }

  const scripts = tx.meetingScript as typeof prisma.meetingScript;
  switch (change.action) {
    case "create": {
      await scripts.create({
        data: {
          chapterId,
          title: change.title as string,
          content: change.content as string,
          createdBy: reviewerUserId,
        },
      });
      return;
    }
    case "update": {
      await scripts.update({
        where: { id: targetId as string },
        data: {
          title: change.title,
          content: change.content,
          updatedBy: reviewerUserId,
        },
      });
      return;
    }
  }
}

/**
 * Ensure the target row exists in this chapter before mutating it. Throws
 * when the targetId is missing or belongs to another chapter — this runs
 * first inside the approval transaction so an approval can never touch
 * another chapter's data.
 */
export async function assertTargetInChapter(
  tx: Pick<typeof prisma, "presidentTodo" | "meetingScript">,
  targetType: PresidentUpdateTargetType,
  targetId: string,
  chapterId: string,
): Promise<void> {
  const model = targetType === "PRESIDENT_TODO" ? tx.presidentTodo : tx.meetingScript;
  const row = await (model as typeof prisma.presidentTodo).findUnique({
    where: { id: targetId },
    select: { chapterId: true },
  });
  if (!row || row.chapterId !== chapterId) {
    throw new Error("Target not found in this chapter");
  }
}
