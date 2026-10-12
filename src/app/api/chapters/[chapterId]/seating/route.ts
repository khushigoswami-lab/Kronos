import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { mapSeatingOrder, resolvedOrderInclude } from "@/lib/seating/api-contract";
import { createDraftAssignments, replaceDraftAssignments, SeatingError } from "@/lib/seating/draft-store";
import type { SeatAssignmentInput } from "@/lib/validations/seating";
import { loadSeatingDeckImpact } from "@/lib/seating/deck-impact";

type RouteParams = { params: Promise<{ chapterId: string }> };

async function checkAccess(chapterId: string, editing = false) {
  const session = await auth();
  const access = await authorizeChapterAction(session, chapterId, editing ? "seating.edit" : "ppt.read");
  if (!access.ok) return access.response;
  if (!(await prisma.chapter.findUnique({ where: { id: chapterId }, select: { id: true } }))) return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
  return null;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const denied = await checkAccess(chapterId);
    if (denied) return denied;
    const [draft, published] = await Promise.all([
      prisma.seatingOrder.findFirst({ where: { chapterId, status: "DRAFT" }, orderBy: { createdAt: "desc" }, include: resolvedOrderInclude }),
      prisma.seatingOrder.findFirst({ where: { chapterId, status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, include: resolvedOrderInclude }),
    ]);
    const deckImpact = await loadSeatingDeckImpact(chapterId, draft, published);
    return NextResponse.json({ draft: draft ? mapSeatingOrder(draft) : null, published: published ? mapSeatingOrder(published) : null, deckImpact });
  } catch (error) {
    console.error("Error fetching seating orders:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// Create an empty draft, or clone a published order into a version-guarded draft.
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { chapterId } = await params;
    const denied = await checkAccess(chapterId, true);
    if (denied) return denied;
    const from = request.nextUrl.searchParams.get("from");
    const body = await request.json().catch(() => ({})) as { expectedUpdatedAt?: string };
    const existing = await prisma.seatingOrder.findFirst({ where: { chapterId, status: "DRAFT" }, orderBy: { createdAt: "desc" }, select: { id: true } });
    if (!from) {
      if (existing) return NextResponse.json({ error: "A draft already exists. Reset it before creating a new one." }, { status: 409 });
      return NextResponse.json({ data: await createDraftAssignments({ chapterId, assignments: [] }) }, { status: 201 });
    }
    const source = from === "published"
      ? await prisma.seatingOrder.findFirst({ where: { chapterId, status: "PUBLISHED" }, orderBy: { publishedAt: "desc" }, include: resolvedOrderInclude })
      : await prisma.seatingOrder.findUnique({ where: { id: from, chapterId, status: "PUBLISHED" }, include: resolvedOrderInclude });
    if (!source) return NextResponse.json({ error: "Source published order not found" }, { status: 404 });
    const assignments: SeatAssignmentInput[] = source.assignments
      .filter((assignment) => assignment.memberId !== null || assignment.assignmentType === "ROLE_LOCKED")
      .map((assignment) => ({
        seatNumber: assignment.seatNumber, assignmentType: assignment.assignmentType,
        memberId: assignment.memberId, roleDefinitionId: assignment.assignmentType === "ROLE_LOCKED" ? assignment.roleDefinitionId : null,
        isVisitorAnchor: false,
      }));
    const data = existing
      ? await replaceDraftAssignments({ chapterId, orderId: existing.id, expectedUpdatedAt: body.expectedUpdatedAt ?? "", assignments, monthLabel: source.monthLabel, sourcePublishedOrderId: source.id })
      : await createDraftAssignments({ chapterId, assignments, monthLabel: source.monthLabel, sourcePublishedOrderId: source.id });
    return NextResponse.json({ data }, { status: existing ? 200 : 201 });
  } catch (error) {
    if (error instanceof SeatingError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Error creating seating order:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
