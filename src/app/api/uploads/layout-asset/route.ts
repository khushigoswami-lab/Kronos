import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { authorizeChapterAction, type ChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  privateLayoutAssetUrl,
  privateLayoutAssetRoot,
  resolvePrivateLayoutAssetPath,
} from "@/lib/ppt/private-layout-assets";

const MAX_BYTES = 100 * 1024 * 1024;
const ALLOWED_EXT = new Set([
  "png", "jpg", "jpeg", "webp", "svg", "ico", "gif", "avif", "bmp",
  "mp4", "webm", "mov", "pptx", "ppt",
]);
const ALLOWED_MIME = new Set([
  "image/png", "image/jpeg", "image/webp", "image/svg+xml", "image/svg",
  "image/x-icon", "image/vnd.microsoft.icon", "image/gif", "image/avif",
  "image/bmp", "video/mp4", "video/webm", "video/quicktime",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-powerpoint", "application/octet-stream", "",
]);

function requestedChapterId(request: NextRequest): string | null {
  return request.nextUrl.searchParams.get("chapterId")?.trim() || null;
}

async function authorizeRequest(
  request: NextRequest,
  capability: ChapterAction,
) {
  return authorizeChapterAction(await auth(), requestedChapterId(request), capability);
}

function privateAsset(asset: { id: string; chapterId: string }) {
  return { ...asset, url: privateLayoutAssetUrl(asset.chapterId, asset.id) };
}

// GET /api/uploads/layout-asset — list managed chapter assets through their
// authorized private route. A chapter context is required for every actor.
export async function GET(request: NextRequest) {
  const authorization = await authorizeRequest(request, "ppt.read");
  if (!authorization.ok) return authorization.response;
  const chapterId = authorization.actor.chapterId;
  if (!chapterId) return NextResponse.json({ error: "Chapter context is required" }, { status: 400 });

  const assets = await prisma.layoutAsset.findMany({
    where: { chapterId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      chapterId: true,
      filename: true,
      originalName: true,
      mimeType: true,
      width: true,
      height: true,
      sizeBytes: true,
      sha256: true,
      tags: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ assets: assets.map(privateAsset) });
}

// POST /api/uploads/layout-asset — create a private PPT layout asset. The
// public namespace is intentionally never written by this route.
export async function POST(request: NextRequest) {
  try {
    const authorization = await authorizeRequest(request, "ppt.edit");
    if (!authorization.ok) return authorization.response;
    const chapterId = authorization.actor.chapterId;
    if (!chapterId) return NextResponse.json({ error: "Chapter context is required" }, { status: 400 });

    const formData = await request.formData();
    const formChapterId = formData.get("chapterId");
    if (typeof formChapterId === "string" && formChapterId.trim() && formChapterId.trim() !== chapterId) {
      return NextResponse.json({ error: "chapterId must match the route context" }, { status: 400 });
    }
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "file field required" }, { status: 400 });
    }

    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!ALLOWED_EXT.has(ext)) {
      return NextResponse.json({ error: "Unsupported layout asset type" }, { status: 415 });
    }
    const mimeType = file.type || "";
    if (!mimeType || (!ALLOWED_MIME.has(mimeType) && !mimeType.startsWith("image/") && !mimeType.startsWith("video/") && !mimeType.startsWith("application/"))) {
      return NextResponse.json({ error: "Unsupported layout asset MIME type" }, { status: 415 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: "Layout asset exceeds 100MB" }, { status: 413 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const normalizedExt = ext === "jpeg" ? "jpg" : ext;
    const filename = `${sha256}.${normalizedExt}`;
    const existing = await prisma.layoutAsset.findUnique({
      where: { chapterId_sha256: { chapterId, sha256 } },
    });
    if (existing) {
      return NextResponse.json({ asset: privateAsset(existing), deduped: true });
    }

    const dimensions = sniffImageDimensions(buf, ext) ?? { w: 1920, h: 1080 };
    const destinationPath = resolvePrivateLayoutAssetPath({}, chapterId, filename);
    await mkdir(privateLayoutAssetRoot({}, chapterId), { recursive: true });
    await writeFile(destinationPath, buf);

    try {
      const record = await prisma.layoutAsset.create({
        data: {
          chapterId,
          filename,
          originalName: file.name,
          mimeType: file.type || getFallbackMimeType(ext),
          width: dimensions.w,
          height: dimensions.h,
          sizeBytes: buf.length,
          sha256,
          tags: [],
          createdBy: authorization.actor.userId,
        },
      });
      return NextResponse.json({ asset: privateAsset(record), deduped: false }, { status: 201 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const fresh = await prisma.layoutAsset.findUnique({
          where: { chapterId_sha256: { chapterId, sha256 } },
        });
        if (fresh) return NextResponse.json({ asset: privateAsset(fresh), deduped: true });
      }
      throw error;
    }
  } catch (error) {
    console.error("[layout-asset] private upload failed", error);
    return NextResponse.json({ error: "Unable to store layout asset" }, { status: 500 });
  }
}

// Existing managed bytes are retained for migration/rollback evidence. A
// subsequent asset lifecycle contract may add a reference-safe deletion path.
export async function DELETE(request: NextRequest) {
  const authorization = await authorizeRequest(request, "ppt.edit");
  if (!authorization.ok) return authorization.response;
  return NextResponse.json({ error: "Managed layout assets are retained" }, { status: 409 });
}

function sniffImageDimensions(buf: Buffer, ext: string): { w: number; h: number } | null {
  if (ext === "svg" || ext === "ico") {
    const text = buf.toString("utf-8", 0, Math.min(buf.length, 2048));
    const widthMatch = text.match(/width=["'](\d+(?:\.\d+)?)(?:px)?["']/i);
    const heightMatch = text.match(/height=["'](\d+(?:\.\d+)?)(?:px)?["']/i);
    const viewBoxMatch = text.match(/viewBox=["']\d+\s+\d+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)["']/i);
    if (widthMatch && heightMatch) return { w: Math.round(parseFloat(widthMatch[1])), h: Math.round(parseFloat(heightMatch[1])) };
    if (viewBoxMatch) return { w: Math.round(parseFloat(viewBoxMatch[1])), h: Math.round(parseFloat(viewBoxMatch[2])) };
    return { w: 512, h: 512 };
  }
  if (ext === "png") {
    if (buf.length < 24 || buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (ext === "jpg" || ext === "jpeg") {
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let index = 2;
    while (index + 9 < buf.length) {
      if (buf[index] !== 0xff) return null;
      const marker = buf[index + 1];
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { h: buf.readUInt16BE(index + 5), w: buf.readUInt16BE(index + 7) };
      }
      index += 2 + buf.readUInt16BE(index + 2);
    }
  }
  return null;
}

function getFallbackMimeType(ext: string): string {
  const byExtension: Record<string, string> = {
    svg: "image/svg+xml", ico: "image/x-icon", png: "image/png", jpg: "image/jpeg",
    jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif",
    bmp: "image/bmp", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ppt: "application/vnd.ms-powerpoint",
  };
  return byExtension[ext] ?? "application/octet-stream";
}
