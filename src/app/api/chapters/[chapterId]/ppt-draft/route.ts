import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";

import { statsCardsWarning } from '@/lib/central-stats-resolver';

function draftWarnings(payload: unknown) {
  const slides = (payload as { slides?: Record<string, unknown> } | null)?.slides ?? {};
  const warning = statsCardsWarning(Object.entries(slides).map(([slideKey,config]) => ({slideKey,config})));
  if (warning) console.warn(warning);
  return warning ? [warning] : [];
}

export const runtime = "nodejs";

type RouteParams = { params: Promise<{ chapterId: string }> };

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
const jsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string().max(20_000),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValue).max(500),
    z.record(z.string().min(1).max(160), jsonValue),
  ]),
);

const payloadSchema = z.object({
  slides: z.record(z.string().min(1).max(160), z.record(z.string().min(1).max(160), jsonValue)),
  enabled: z.record(z.string().min(1).max(160), z.boolean()),
}).strict();

const putSchema = z.object({
  revision: z.number().int().min(0),
  payload: payloadSchema,
}).strict();

const emptyPayload = { slides: {}, enabled: {} };
const privateAssetUrl = /^\/api\/chapters\/([^/?#]+)\/ppt-assets\/([^/?#]+)$/;

function assetIdsIn(value: JsonValue, chapterId: string, ids = new Set<string>()): Set<string> {
  if (typeof value === "string") {
    const match = privateAssetUrl.exec(value);
    if (match) {
      if (decodeURIComponent(match[1]) !== chapterId) {
        throw new Error("Draft cannot reference an asset outside its chapter");
      }
      ids.add(decodeURIComponent(match[2]));
    }
    return ids;
  }
  if (Array.isArray(value)) {
    value.forEach((item) => assetIdsIn(item, chapterId, ids));
  } else if (value && typeof value === "object") {
    Object.values(value).forEach((item) => assetIdsIn(item, chapterId, ids));
  }
  return ids;
}

async function validateOwnedAssets(payload: z.infer<typeof payloadSchema>, chapterId: string): Promise<boolean> {
  let ids: Set<string>;
  try {
    ids = assetIdsIn(payload, chapterId);
  } catch {
    return false;
  }
  if (ids.size === 0) return true;
  const assets = await prisma.layoutAsset.findMany({
    where: { chapterId, id: { in: [...ids] } },
    select: { id: true },
  });
  return assets.length === ids.size;
}

async function authorizeDraft(chapterId: string, capability: "ppt.read" | "ppt.edit") {
  const session = await auth();
  const manager = await authorizeChapterAction(session, chapterId, "chapter.manage");
  if (manager.ok || manager.response.status !== 403) return manager;
  return authorizeChapterAction(session, chapterId, capability);
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const authorization = await authorizeDraft(chapterId, "ppt.read");
  if (!authorization.ok) return authorization.response;

  const draft = await prisma.chapterPptDraft.findUnique({
    where: { chapterId },
    select: { payloadJson: true, revision: true, updatedAt: true },
  });
  return NextResponse.json({
    payload: draft?.payloadJson ?? emptyPayload,
    warnings: draftWarnings(draft?.payloadJson),
    revision: draft?.revision ?? 0,
    updatedAt: draft?.updatedAt?.toISOString() ?? null,
  });
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const authorization = await authorizeDraft(chapterId, "ppt.edit");
  if (!authorization.ok) return authorization.response;

  const parsed = putSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid PPT draft payload" }, { status: 400 });
  if (!(await validateOwnedAssets(parsed.data.payload, chapterId))) {
    return NextResponse.json({ error: "Draft references an invalid chapter asset" }, { status: 400 });
  }

  const update = await prisma.chapterPptDraft.updateMany({
    where: { chapterId, revision: parsed.data.revision },
    data: {
      payloadJson: parsed.data.payload,
      revision: { increment: 1 },
      updatedByUserId: authorization.actor.userId,
    },
  });
  if (update.count === 1) {
    return NextResponse.json({
      payload: parsed.data.payload,
      warnings: draftWarnings(parsed.data.payload),
      revision: parsed.data.revision + 1,
    });
  }

  if (parsed.data.revision !== 0) {
    return NextResponse.json({ error: "PPT draft changed. Reload before saving." }, { status: 409 });
  }

  try {
    const draft = await prisma.chapterPptDraft.create({
      data: {
        chapterId,
        payloadJson: parsed.data.payload,
        revision: 1,
        updatedByUserId: authorization.actor.userId,
      },
      select: { payloadJson: true, revision: true, updatedAt: true },
    });
    return NextResponse.json({
      payload: draft.payloadJson,
      warnings: draftWarnings(draft.payloadJson),
      revision: draft.revision,
      updatedAt: draft.updatedAt.toISOString(),
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "PPT draft changed. Reload before saving." }, { status: 409 });
    }
    console.error("[chapter ppt draft] save failed", error);
    return NextResponse.json({ error: "Unable to save PPT draft" }, { status: 500 });
  }
}
