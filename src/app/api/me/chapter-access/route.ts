import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  ensurePrimaryChapterAccess,
  listAccessibleChapters,
  copyBniCredentialsIfMissing,
  copyModuleSubscriptionsIfMissing,
  healAllSupportingChaptersForUser,
} from "@/lib/chapter-access";
import { seedDefaultRoles, seedDefaultSlides } from "@/lib/seedRoleDefaults";

/**
 * GET /api/me/chapter-access — list primary + supporting chapters for the current user.
 * POST /api/me/chapter-access — add a supporting chapter by id or slug.
 */

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role === "SUPER_ADMIN") {
      return NextResponse.json({
        data: [],
        meta: { note: "Super admins use the global chapter picker" },
      });
    }

    if (session.user.role !== "CHAPTER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // PRIMARY is always User.chapterId (home), not the JWT active chapter after a switch
    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { chapterId: true },
    });
    if (dbUser?.chapterId) {
      await ensurePrimaryChapterAccess(session.user.id, dbUser.chapterId);
      // Repair supporting chapters linked before modules/creds copy existed
      await healAllSupportingChaptersForUser(session.user.id, dbUser.chapterId);
    }

    const chapters = await listAccessibleChapters(
      session.user.id,
      session.user.chapterId,
    );

    return NextResponse.json({ data: chapters });
  } catch (error) {
    console.error("Error listing chapter access:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (session.user.role !== "CHAPTER_ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const raw =
      typeof body.chapterId === "string"
        ? body.chapterId.trim()
        : typeof body.slug === "string"
          ? body.slug.trim()
          : "";

    if (!raw) {
      return NextResponse.json(
        { error: "Provide chapterId or slug" },
        { status: 400 },
      );
    }

    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        raw,
      );

    const target = await prisma.chapter.findFirst({
      where: isUuid ? { id: raw } : { slug: raw },
      select: { id: true, name: true, slug: true, status: true },
    });

    if (!target) {
      return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
    }

    if (target.status !== "ACTIVE") {
      return NextResponse.json(
        { error: "Chapter is not active" },
        { status: 400 },
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { chapterId: true },
    });

    if (dbUser?.chapterId === target.id) {
      return NextResponse.json(
        { error: "That is already your primary chapter" },
        { status: 400 },
      );
    }

    const existing = await prisma.userChapterAccess.findUnique({
      where: {
        userId_chapterId: { userId: session.user.id, chapterId: target.id },
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "Chapter already linked" },
        { status: 409 },
      );
    }

    // Block hijacking chapters that already have a different CHAPTER_ADMIN home
    const otherAdmin = await prisma.user.findFirst({
      where: {
        chapterId: target.id,
        role: "CHAPTER_ADMIN",
        status: "ACTIVE",
        NOT: { id: session.user.id },
      },
      select: { id: true, email: true },
    });
    if (otherAdmin) {
      return NextResponse.json(
        {
          error:
            "This chapter already has a chapter admin. Ask a Super Admin to link it.",
        },
        { status: 403 },
      );
    }

    if (dbUser?.chapterId) {
      await ensurePrimaryChapterAccess(session.user.id, dbUser.chapterId);
    }

    const row = await prisma.userChapterAccess.create({
      data: {
        userId: session.user.id,
        chapterId: target.id,
        kind: "SUPPORTING",
      },
      include: {
        chapter: {
          select: { id: true, name: true, slug: true, status: true },
        },
      },
    });

    let copiedBniCredentials = false;
    let copiedModules = false;
    if (dbUser?.chapterId) {
      copiedBniCredentials = await copyBniCredentialsIfMissing(
        dbUser.chapterId,
        target.id,
        session.user.id,
      );
      // Always try module copy (credentials helper also does this, but only
      // when creds were missing — modules may still be absent).
      copiedModules = await copyModuleSubscriptionsIfMissing(
        dbUser.chapterId,
        target.id,
      );

      const roleCount = await prisma.roleDefinition.count({
        where: { chapterId: target.id },
      });
      if (roleCount === 0) {
        await seedDefaultRoles(prisma, target.id);
        await seedDefaultSlides(prisma, target.id);
      }
    }

    return NextResponse.json(
      {
        data: {
          id: row.chapter.id,
          name: row.chapter.name,
          slug: row.chapter.slug,
          status: row.chapter.status,
          kind: row.kind,
          isActive: false,
          copiedBniCredentials,
          copiedModules,
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error adding supporting chapter:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
