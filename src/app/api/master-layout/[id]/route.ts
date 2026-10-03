import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { updateMasterLayoutSchema } from "@/lib/validations/master-layout";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import { parseTemplateKeyFromName } from "@/app/layouts/lib/template-key-parse";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/master-layout/[id] â€” full MasterLayout including the JSON document.
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const requestedChapterId = new URL(request.url).searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }
    const layout = await prisma.masterLayout.findFirst({
      where: { id, chapterId },
    });
    if (!layout) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

    // Auto-upgrade legacy empty document to rich canonical BNI layout
    const doc = layout.document as any;
    if (!doc?.slots || doc.slots.length === 0) {
      const templateKey = (doc?.templateKey ?? parseTemplateKeyFromName(layout.name)) as TemplateKey | undefined;
      const effectiveKey = (templateKey && (TEMPLATE_KEYS as readonly string[]).includes(templateKey))
        ? templateKey
        : ("single_person" as TemplateKey);
      const upgradedDoc = defaultLayoutDocument(effectiveKey);
      await prisma.masterLayout.update({
        where: { id: layout.id },
        data: { document: upgradedDoc as any },
      });
      layout.document = upgradedDoc as any;
    }

    return NextResponse.json({ layout });
  } catch (err) {
    console.error("[GET /api/master-layout/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// PATCH /api/master-layout/[id] â€” update name / description / document /
// archive flag. Optimistic locking: if `expectedUpdatedAt` is supplied and
// doesn't match the current row, returns 409 with the current snapshot so
// the editor can warn the admin and let them merge. Document is
// Zod-validated before persist.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const requestedChapterId = new URL(request.url).searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }
    const existing = await prisma.masterLayout.findFirst({
      where: { id, chapterId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const parsed = updateMasterLayoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const input = parsed.data;

    if (input.expectedUpdatedAt) {
      const expected = new Date(input.expectedUpdatedAt).getTime();
      const actual = existing.updatedAt.getTime();
      if (!isNaN(expected) && Math.abs(expected - actual) > 2000) {
        return NextResponse.json(
          {
            error: "Layout was modified by another session â€” refresh to see latest",
            current: existing,
          },
          { status: 409 },
        );
      }
    }

    const data: Prisma.MasterLayoutUpdateInput = { updatedBy: authorization.actor.userId };
    if (input.name !== undefined) data.name = input.name;
    if (input.description !== undefined) data.description = input.description;
    if (input.document !== undefined) data.document = input.document;
    if (input.isArchived !== undefined) data.isArchived = input.isArchived;

    try {
      const layout = await prisma.masterLayout.update({ where: { id }, data });
      return NextResponse.json({ layout });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return NextResponse.json(
          { error: `A layout named "${input.name}" already exists in this chapter` },
          { status: 409 },
        );
      }
      throw err;
    }
  } catch (err) {
    console.error("[PATCH /api/master-layout/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// DELETE /api/master-layout/[id] â€” soft-delete (archives the row). Hard
// delete is intentionally not exposed: SlideDefinition.masterLayoutId
// references this row and we don't want to orphan slides silently.
// Use PATCH { isArchived: false } to restore.
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const requestedChapterId = new URL(request.url).searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }
    const existing = await prisma.masterLayout.findFirst({
      where: { id, chapterId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }

    const layout = await prisma.masterLayout.update({
      where: { id },
      data: { isArchived: true, updatedBy: authorization.actor.userId },
    });
    return NextResponse.json({ layout });
  } catch (err) {
    console.error("[DELETE /api/master-layout/[id]] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
