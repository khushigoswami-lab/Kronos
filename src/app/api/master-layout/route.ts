import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import { createMasterLayoutSchema } from "@/lib/validations/master-layout";
import { defaultLayoutDocument, defaultLayoutName } from "@/lib/ppt/layout-defaults";
import { masterLayoutDocumentSchema } from "@/lib/ppt/master-layout";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";

// The list response deliberately omits the potentially large document JSON.
// MasterLayout has no scalar template-key column, so select it only long enough
// to derive validated metadata and strip it before serializing the response.
const masterLayoutListSelect = {
  id: true,
  chapterId: true,
  name: true,
  description: true,
  document: true,
  thumbnailUrl: true,
  schemaVersion: true,
  isArchived: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MasterLayoutSelect;

type MasterLayoutListRow = Prisma.MasterLayoutGetPayload<{
  select: typeof masterLayoutListSelect;
}>;

function validatedTemplateKey(document: unknown): TemplateKey | null {
  const parsed = masterLayoutDocumentSchema.safeParse(document);
  const templateKey = parsed.success ? parsed.data.templateKey : undefined;
  return templateKey && (TEMPLATE_KEYS as readonly string[]).includes(templateKey)
    ? (templateKey as TemplateKey)
    : null;
}

function toMasterLayoutListEntry({ document, ...layout }: MasterLayoutListRow) {
  return {
    ...layout,
    templateKey: validatedTemplateKey(document),
  };
}

// GET /api/master-layout — list MasterLayouts for the current user's chapter.
// SUPER_ADMIN can pass `?chapterId=...` to read another chapter's library.
// Returns the list (without the heavy `document` JSON) plus a `needsBootstrap`
// flag the editor uses to invite the admin to seed the 26 factory defaults.
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const includeArchived = searchParams.get("includeArchived") === "true";
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.read");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }

    let layouts = await prisma.masterLayout.findMany({
      where: {
        chapterId,
        ...(includeArchived ? {} : { isArchived: false }),
      },
      select: masterLayoutListSelect,
      orderBy: [{ isArchived: "asc" }, { updatedAt: "desc" }],
    });

    // Auto-bootstrap default master layouts if none exist for this chapter yet
    if (layouts.length === 0) {
      for (const templateKey of TEMPLATE_KEYS) {
        const name = defaultLayoutName(templateKey);
        try {
          await prisma.masterLayout.create({
            data: {
              chapterId,
              name,
              description: `Default layout for ${templateKey}`,
              document: defaultLayoutDocument(templateKey),
              createdBy: authorization.actor.userId,
              updatedBy: authorization.actor.userId,
            },
          });
        } catch {
          // ignore unique constraint collisions
        }
      }

      layouts = await prisma.masterLayout.findMany({
        where: {
          chapterId,
          ...(includeArchived ? {} : { isArchived: false }),
        },
        select: masterLayoutListSelect,
        orderBy: [{ isArchived: "asc" }, { updatedAt: "desc" }],
      });
    }

    return NextResponse.json({
      layouts: layouts.map(toMasterLayoutListEntry),
      needsBootstrap: layouts.length === 0,
    });
  } catch (err) {
    console.error("[GET /api/master-layout] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// POST /api/master-layout — create a new layout for the current chapter.
// Body: { name, description?, templateKey?, document? }.
// Provide `templateKey` to seed from the factory default, or `document` to
// supply a full layout (for the "Copy" button — clones an existing layout
// document and saves under a new name).
//
// Permissions: CHAPTER_ADMIN of the chapter (or SUPER_ADMIN). Returns 409 if
// (chapterId, name) collides. Document is Zod-validated before insert.
export async function POST(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedChapterId = searchParams.get("chapterId");
    const authorization = await authorizeChapterAction(await auth(), requestedChapterId, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) {
      return NextResponse.json({ error: "An explicit chapter context is required" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = createMasterLayoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const input = parsed.data;

    // Document priority: explicit `document` wins over `templateKey`.
    // The schema's refine() guarantees at least one is present.
    const document =
      input.document ?? defaultLayoutDocument(input.templateKey!);

    try {
      const layout = await prisma.masterLayout.create({
        data: {
          chapterId,
          name: input.name,
          description: input.description ?? null,
          document,
          createdBy: authorization.actor.userId,
          updatedBy: authorization.actor.userId,
        },
      });
      return NextResponse.json({ layout }, { status: 201 });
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
    console.error("[POST /api/master-layout] failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
