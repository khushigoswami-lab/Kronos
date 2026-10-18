import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  ensurePrivateLayoutAssetCopy,
  privateLayoutAssetRoot,
  privateLayoutAssetUrl,
  resolvePrivateLayoutAssetPath,
} from "@/lib/ppt/private-layout-assets";

const PPT_SERVICE_URL = process.env.PPT_SERVICE_URL ??
  (process.env.NODE_ENV === "production" ? "http://ppt-service:5051" : "http://127.0.0.1:5051");
const MAX_RENDERED_BYTES = 100 * 1024 * 1024;
const rendererFilename = /^countdown_[a-f0-9]{8}\.mp4$/;

const requestSchema = z.object({
  assetId: z.string().uuid(),
  duration: z.number().int().min(5).max(120),
  timerStyle: z.enum(["countdown", "countup"]),
  timerPosition: z.enum(["top-left", "top-right", "bottom-left", "bottom-right"]),
  timerSize: z.enum(["small", "medium", "large"]),
  timerBar: z.boolean(),
  timerShape: z.enum(["rectangle", "circle", "rounded", "none"]),
}).strict();

type RouteParams = { params: Promise<{ chapterId: string }> };

function privateAsset(asset: { id: string; chapterId: string }) {
  return { ...asset, url: privateLayoutAssetUrl(asset.chapterId, asset.id) };
}
function sourceMime(asset: { mimeType: string; originalName: string }): string {
  return asset.mimeType || (asset.originalName.toLowerCase().endsWith(".mp4") ? "video/mp4" : "application/octet-stream");
}

/**
 * Render a bounded countdown from an already-managed, chapter-owned source.
 * The renderer is reached only on the server; its temporary static output is
 * immediately copied, hash-addressed, and represented as a new private asset.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { chapterId } = await params;
  const session = await auth();
  let authorization = await authorizeChapterAction(session, chapterId, "chapter.manage");
  if (!authorization.ok && authorization.response.status === 403) {
    authorization = await authorizeChapterAction(session, chapterId, "ppt.edit");
  }
  if (!authorization.ok) return authorization.response;

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid countdown options" }, { status: 400 });

  const source = await prisma.layoutAsset.findFirst({
    where: { id: parsed.data.assetId, chapterId },
    select: { id: true, chapterId: true, filename: true, originalName: true, mimeType: true, sha256: true },
  });
  if (!source) return new NextResponse(null, { status: 404 });

  let sourceBytes: Buffer;
  try {
    const copy = await ensurePrivateLayoutAssetCopy(source);
    sourceBytes = await readFile(copy.destinationPath);
  } catch {
    return new NextResponse(null, { status: 404 });
  }

  let renderedFilename: string;
  try {
    const form = new FormData();
    const sourceBlob = Uint8Array.from(sourceBytes).buffer;
    form.append("file", new Blob([sourceBlob], { type: sourceMime(source) }), source.originalName);
    form.append("duration", String(parsed.data.duration));
    form.append("timer_style", parsed.data.timerStyle);
    form.append("timer_position", parsed.data.timerPosition);
    form.append("timer_size", parsed.data.timerSize);
    form.append("timer_bar", parsed.data.timerBar ? "yes" : "no");
    form.append("timer_shape", parsed.data.timerShape);
    form.append("timer_boxsize", "big");

    const rendered = await fetch(`${PPT_SERVICE_URL}/countdown-video`, {
      method: "POST", body: form, cache: "no-store",
    });
    if (!rendered.ok) return NextResponse.json({ error: "Countdown rendering failed" }, { status: 502 });
    const result = await rendered.json() as { filename?: unknown };
    if (typeof result.filename !== "string" || !rendererFilename.test(result.filename)) {
      return NextResponse.json({ error: "Countdown renderer returned an invalid artifact" }, { status: 502 });
    }
    renderedFilename = result.filename;
  } catch {
    return NextResponse.json({ error: "Countdown renderer is unavailable" }, { status: 502 });
  }

  let renderedBytes: Buffer;
  try {
    const artifact = await fetch(`${PPT_SERVICE_URL}/static/uploads/${renderedFilename}`, { cache: "no-store" });
    const length = Number(artifact.headers.get("content-length") ?? "0");
    if (!artifact.ok || (Number.isFinite(length) && length > MAX_RENDERED_BYTES)) {
      return NextResponse.json({ error: "Countdown renderer artifact is unavailable" }, { status: 502 });
    }
    renderedBytes = Buffer.from(await artifact.arrayBuffer());
    if (renderedBytes.length === 0 || renderedBytes.length > MAX_RENDERED_BYTES) {
      return NextResponse.json({ error: "Countdown renderer artifact is invalid" }, { status: 502 });
    }
  } catch {
    return NextResponse.json({ error: "Countdown renderer artifact is unavailable" }, { status: 502 });
  }

  const sha256 = createHash("sha256").update(renderedBytes).digest("hex");
  const filename = `${sha256}.mp4`;
  const existing = await prisma.layoutAsset.findUnique({ where: { chapterId_sha256: { chapterId, sha256 } } });
  if (existing) return NextResponse.json({ asset: privateAsset(existing), deduped: true });

  try {
    await mkdir(privateLayoutAssetRoot({}, chapterId), { recursive: true });
    await writeFile(resolvePrivateLayoutAssetPath({}, chapterId, filename), renderedBytes, { flag: "wx" });
    const asset = await prisma.layoutAsset.create({
      data: {
        chapterId,
        filename,
        originalName: `countdown-${source.originalName.replace(/[^A-Za-z0-9._-]/g, "_")}`,
        mimeType: "video/mp4",
        width: 1920,
        height: 1080,
        sizeBytes: renderedBytes.length,
        sha256,
        tags: ["countdown-video"],
        createdBy: authorization.actor.userId,
      },
    });
    return NextResponse.json({ asset: privateAsset(asset), deduped: false }, { status: 201 });
  } catch (error) {
    // A same-content concurrent render may create the only safe asset record.
    const fresh = await prisma.layoutAsset.findUnique({ where: { chapterId_sha256: { chapterId, sha256 } } });
    if (fresh) return NextResponse.json({ asset: privateAsset(fresh), deduped: true });
    console.error("[countdown-video] private asset persistence failed", error);
    return NextResponse.json({ error: "Unable to retain countdown video" }, { status: 500 });
  }
}
