import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {
  authorizeChapterAction,
  type ChapterActionActor,
} from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { validateChangeForTarget } from "@/lib/showrunner/proposal-apply";
import { createPresidentUpdateProposalSchema } from "@/lib/validations/showrunner";

type RouteParams = { params: Promise<{ chapterId: string }> };

const PROPOSAL_SELECT = {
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
} as const;

function serializeProposal(proposal: {
  submittedAt: Date;
  reviewedAt: Date | null;
  suggestedChanges: unknown;
  [key: string]: unknown;
}) {
  return {
    ...proposal,
    submittedAt: proposal.submittedAt.toISOString(),
    reviewedAt: proposal.reviewedAt?.toISOString() ?? null,
    suggestedChanges: proposal.suggestedChanges,
  };
}

function canApproveProposal(actor: ChapterActionActor): boolean {
  return actor.role === "SUPER_ADMIN" || actor.memberId === null || actor.isPresident === true;
}

// GET /api/chapters/:chapterId/president-updates
// Proposals are coordination between the Showrunner (submitter) and the
// President (approver) — plain member logins get 403.
// POST — submit a proposal (Showrunner only).
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "meeting.build.read");
    if (!authorization.ok) return authorization.response;
    const canManage = authorization.actor.capabilities.includes("meeting.build.edit");
    const isApprover = canApproveProposal(authorization.actor);
    if (!canManage && !isApprover) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const proposals = await prisma.presidentUpdateProposal.findMany({
      where: { chapterId },
      orderBy: [{ status: "asc" }, { submittedAt: "desc" }],
      take: 50,
      select: PROPOSAL_SELECT,
    });

    return NextResponse.json({
      data: proposals.map((p) =>
        serializeProposal(p as Parameters<typeof serializeProposal>[0]),
      ),
      canManage,
      isPresident: isApprover,
    });
  } catch (error) {
    console.error("Error fetching president update proposals:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;
    const authorization = await authorizeChapterAction(session, chapterId, "meeting.build.edit");
    if (!authorization.ok) return authorization.response;

    const body = await request.json().catch(() => null);
    const parsed = createPresidentUpdateProposalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Validate the change shape up-front so illegal combinations are rejected
    // at submit time, not at approval time.
    try {
      validateChangeForTarget(
        parsed.data.targetType,
        parsed.data.suggestedChanges,
        parsed.data.targetId ?? null,
      );
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Invalid suggested change" },
        { status: 400 },
      );
    }

    const proposal = await prisma.presidentUpdateProposal.create({
      data: {
        chapterId,
        targetType: parsed.data.targetType,
        targetId: parsed.data.targetId ?? null,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        suggestedChanges: parsed.data.suggestedChanges as object,
        submittedBy: authorization.actor.userId,
      },
      select: PROPOSAL_SELECT,
    });

    return NextResponse.json(
      { data: serializeProposal(proposal as Parameters<typeof serializeProposal>[0]) },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error submitting president update proposal:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
