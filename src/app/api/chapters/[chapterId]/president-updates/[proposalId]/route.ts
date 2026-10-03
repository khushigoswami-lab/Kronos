import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  authorizeChapterAction,
  type ChapterActionActor,
} from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  applyApprovedChange,
  assertTargetInChapter,
  validateChangeForTarget,
} from "@/lib/showrunner/proposal-apply";
import { reviewPresidentUpdateProposalSchema } from "@/lib/validations/showrunner";
import type { PresidentUpdateStatus } from "@prisma/client";

type RouteParams = {
  params: Promise<{ chapterId: string; proposalId: string }>;
};

function canApproveProposal(actor: ChapterActionActor): boolean {
  return actor.role === "SUPER_ADMIN" || actor.memberId === null || actor.isPresident === true;
}

// PATCH /api/chapters/:chapterId/president-updates/:proposalId
// President review: APPROVED applies the suggested change to the target in
// the same transaction as the status flip; REJECTED leaves all data untouched.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId, proposalId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "meeting.build.read");
    if (!authorization.ok) return authorization.response;
    if (!canApproveProposal(authorization.actor)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    const parsed = reviewPresidentUpdateProposalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const existing = await prisma.presidentUpdateProposal.findFirst({
      where: { id: proposalId, chapterId },
      select: {
        id: true,
        status: true,
        targetType: true,
        targetId: true,
        suggestedChanges: true,
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Proposal not found" }, { status: 404 });
    }
    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: `Proposal already ${existing.status}` },
        { status: 409 },
      );
    }

    const change = validateChangeForTarget(
      existing.targetType,
      existing.suggestedChanges as {
        action: "create" | "update" | "complete" | "uncomplete";
        title?: string;
        notes?: string | null;
        visibility?: "ALL_MEMBERS" | "ROLE_HOLDERS";
        content?: string;
      },
      existing.targetId,
    );

    const now = new Date();
    const status: PresidentUpdateStatus = parsed.data.status;

    let result;
    if (status === "APPROVED") {
      try {
        result = await prisma.$transaction(async (tx) => {
          if (existing.targetId) {
            await assertTargetInChapter(tx, existing.targetType, existing.targetId, chapterId);
          }
          await applyApprovedChange(
            tx,
            existing.targetType,
            existing.targetId,
            change,
            chapterId,
            authorization.actor.userId,
          );
          return tx.presidentUpdateProposal.update({
            where: { id: proposalId },
            data: {
              status: "APPROVED",
              reviewedBy: authorization.actor.userId,
              reviewedAt: now,
              reviewNote: parsed.data.reviewNote ?? null,
            },
            select: {
              id: true,
              targetType: true,
              targetId: true,
              title: true,
              description: true,
              suggestedChanges: true,
              status: true,
              submittedBy: true,
              submittedAt: true,
              reviewedBy: true,
              reviewedAt: true,
              reviewNote: true,
            },
          });
        });
      } catch (err) {
        if (err instanceof Error && err.message.includes("not found")) {
          return NextResponse.json({ error: err.message }, { status: 404 });
        }
        throw err;
      }
    } else {
      result = await prisma.presidentUpdateProposal.update({
        where: { id: proposalId },
        data: {
          status: "REJECTED",
          reviewedBy: authorization.actor.userId,
          reviewedAt: now,
          reviewNote: parsed.data.reviewNote ?? null,
        },
        select: {
          id: true,
          targetType: true,
          targetId: true,
          title: true,
          description: true,
          suggestedChanges: true,
          status: true,
          submittedBy: true,
          submittedAt: true,
          reviewedBy: true,
          reviewedAt: true,
          reviewNote: true,
        },
      });
    }

    return NextResponse.json({
      data: {
        ...result,
        submittedAt: result.submittedAt.toISOString(),
        reviewedAt: result.reviewedAt?.toISOString() ?? null,
        suggestedChanges: result.suggestedChanges,
      },
    });
  } catch (error) {
    console.error("Error reviewing president update proposal:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
