import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { createMemberSchema, memberQuerySchema } from "@/lib/validations/member";
import { Prisma } from "@prisma/client";
import { normalizeRosterName } from "@/lib/import/roster-matcher";

type RouteParams = { params: Promise<{ chapterId: string }> };

// GET /api/chapters/:chapterId/members - List members
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "member.read");
    if (!authorization.ok) return authorization.response;

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    if (searchParams.get("bniReview") === "1") {
      const admin = await authorizeChapterAction(session, chapterId, "chapter.manage");
      if (!admin.ok) return admin.response;
      const latest = await Promise.all(["PALMS_BNI_", "SLIPS_AUDIT_"].map(prefix =>
        prisma.importBatch.findFirst({ where: { chapterId, fileName: { startsWith: prefix } },
          orderBy: [{ importedAt: "desc" }, { id: "desc" }], select: { errors: true } })));
      const review = new Map<string, Set<string>>();
      const spellingHints = new Map<string, { name: string; memberId: string; candidates: Set<string> }>();
      for (const batch of latest) {
        if (!Array.isArray(batch?.errors)) continue;
        for (const error of batch.errors) {
          if (!error || typeof error !== "object" || Array.isArray(error)
            || typeof error.name !== "string") continue;
          const informational = error.kind === "BNI_NAME_SPELLING_HINT" && typeof error.memberId === "string";
          if (error.kind !== "BNI_NAME_REVIEW" && !informational) continue;
          const hintKey = `${error.name}\0${error.memberId}`;
          const candidates = (informational ? spellingHints.get(hintKey)?.candidates : review.get(error.name)) ?? new Set<string>();
          if (Array.isArray(error.suggestions)) for (const suggestion of error.suggestions) {
            if (suggestion && typeof suggestion === "object" && !Array.isArray(suggestion)
              && typeof suggestion.memberName === "string") candidates.add(suggestion.memberName);
          }
          if (informational) spellingHints.set(hintKey, { name: error.name, memberId: error.memberId as string, candidates });
          else review.set(error.name, candidates);
        }
      }
      return NextResponse.json({
        review: [...review].map(([name, candidates]) => ({ name, candidates: [...candidates] })),
        spellingHints: [...spellingHints.values()].map(hint => ({ ...hint, candidates: [...hint.candidates] })),
      });
    }
    const query = memberQuerySchema.parse({
      status: searchParams.get("status") || undefined,
      search: searchParams.get("search") || undefined,
      page: searchParams.get("page") || 1,
      limit: searchParams.get("limit") || 20,
    });

    const where: Record<string, unknown> = { chapterId };

    if (query.status) {
      where.status = query.status;
    }

    if (query.search) {
      where.OR = [
        { firstName: { contains: query.search, mode: "insensitive" } },
        { lastName: { contains: query.search, mode: "insensitive" } },
        { email: { contains: query.search, mode: "insensitive" } },
        { company: { contains: query.search, mode: "insensitive" } },
      ];
    }

    const [members, total] = await Promise.all([
      prisma.member.findMany({
        where,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.member.count({ where }),
    ]);

    return NextResponse.json({
      data: authorization.actor.capabilities?.includes("chapter.manage") ? members : members.map(member => {
        const { removedByAdminReason: _privateReason, ...publicMember } = member;
        return publicMember;
      }),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }
    console.error("Error fetching members:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// POST /api/chapters/:chapterId/members - Add member
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await auth();
    const { chapterId } = await params;

    const authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
    if (!authorization.ok) return authorization.response;

    // Verify chapter exists
    const chapter = await prisma.chapter.findUnique({
      where: { id: chapterId },
    });

    if (!chapter) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    const body = await request.json();
    const data = createMemberSchema.parse(body);

    return await prisma.$transaction(async tx => {
      // Share the roster-import lock so a hand-add cannot race an exact-name
      // import into two identities with different email addresses.
      await tx.$executeRaw(Prisma.sql`SELECT 1 FROM "Chapter" WHERE "id" = ${chapterId} FOR UPDATE`);

      const existingMember = await tx.member.findUnique({
        where: {
          chapterId_email: {
            chapterId,
            email: data.email,
          },
        },
      });

      if (existingMember) {
        return NextResponse.json(
          { error: "A member with this email already exists in this chapter" },
          { status: 409 }
        );
      }

      const sameName = normalizeRosterName;
      const name = sameName(`${data.firstName} ${data.lastName}`);
      const chapterMembers = await tx.member.findMany({ where: { chapterId },
        select: { id: true, firstName: true, lastName: true } });
      if (chapterMembers.some(member => sameName(`${member.firstName} ${member.lastName}`) === name)) {
        return NextResponse.json({ error: "A member with this exact name already exists in this chapter. Review the existing member." }, { status: 409 });
      }

      const member = await tx.member.create({
        data: {
          chapterId,
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          company: data.company,
          category: data.category,
          joinDate: data.joinDate,
          bniConnectId: data.bniConnectId,
          waitingForBni: true,
        },
      });

      return NextResponse.json({ data: member }, { status: 201 });
    }, { maxWait: 15_000, timeout: 60_000 });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation error", details: error },
        { status: 400 }
      );
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "A member with this email already exists in this chapter" }, { status: 409 });
    }

    console.error("Error creating member:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
