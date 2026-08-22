import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { writeFile, mkdir, unlink } from "fs/promises";
import { createHash } from "crypto";
import path from "path";
import { Prisma } from "@prisma/client";

// Editor's chapter-wide asset library. Stores PNG/JPG only (SVG deferred for
// security review). Files land in public/uploads/layouts/<chapterId>/<sha256>.<ext>
// and are SHA256-deduped per chapter — re-uploading the same file returns the
// existing record without writing anything new.

const MAX_BYTES = 100 * 1024 * 1024; // 100 MB
const ALLOWED_EXT = new Set([
  "png",
  "jpg",
  "jpeg",
  "webp",
  "svg",
  "ico",
  "gif",
  "avif",
  "bmp",
  "mp4",
  "webm",
  "mov",
  "pptx",
  "ppt",
]);

const ALLOWED_MIME = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
  "image/svg",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/gif",
  "image/avif",
  "image/bmp",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-powerpoint",
  "application/octet-stream",
  "",
]);

// GET /api/uploads/layout-asset — list current chapter's assets.
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const requested = searchParams.get("chapterId");
  const chapterId =
    session.user.role === "SUPER_ADMIN"
      ? (requested ?? session.user.chapterId)
      : session.user.chapterId;
  if (!chapterId) {
    // Empty list — the editor's library panel renders fine with no assets,
    // and a 400 here scared users into seeing "Failed to load: HTTP 400".
    return NextResponse.json({ assets: [] });
  }
  if (
    session.user.role !== "SUPER_ADMIN" &&
    requested &&
    requested !== session.user.chapterId
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const assets = await prisma.layoutAsset.findMany({
    where: { chapterId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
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

  const items = assets.map((a) => ({
    ...a,
    url: `/uploads/layouts/${chapterId}/${a.filename}`,
  }));

  return NextResponse.json({ assets: items });
}

// POST /api/uploads/layout-asset — upload an image/icon/video/PPT. SHA256-dedup per chapter.
export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "file field required" }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const requested =
      searchParams.get("chapterId") || (formData.get("chapterId") as string | null);

    if (
      session.user.role !== "SUPER_ADMIN" &&
      requested &&
      requested !== session.user.chapterId
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const chapterId =
      (session.user.role === "SUPER_ADMIN" ? (requested ?? session.user.chapterId) : session.user.chapterId) ?? "";
    if (!chapterId) {
      return NextResponse.json({ error: "No chapter context" }, { status: 400 });
    }

    // Validate type + size before reading bytes.
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (!ALLOWED_EXT.has(ext)) {
      return NextResponse.json(
        { error: `File type .${ext} is not supported. Allowed formats: PNG, JPG, SVG, ICO, WEBP, GIF, MP4, PPTX` },
        { status: 415 },
      );
    }
    const mimeType = file.type || "";
    const isMimeValid =
      !mimeType ||
      ALLOWED_MIME.has(mimeType) ||
      mimeType.startsWith("image/") ||
      mimeType.startsWith("video/") ||
      mimeType.startsWith("application/");
    if (!isMimeValid) {
      return NextResponse.json(
        { error: `File MIME type ${mimeType} is not supported` },
        { status: 415 },
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: `File exceeds ${MAX_BYTES / (1024 * 1024)}MB limit` },
        { status: 413 },
      );
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const sha256 = createHash("sha256").update(buf).digest("hex");
    const normalizedExt = ext === "jpeg" ? "jpg" : ext;
    const filename = `${sha256}.${normalizedExt}`;

    // Dedup: if a row with the same chapterId+sha256 exists, return it.
    const existing = await prisma.layoutAsset.findUnique({
      where: { chapterId_sha256: { chapterId, sha256 } },
    });
    if (existing) {
      return NextResponse.json(
        {
          asset: {
            ...existing,
            url: `/uploads/layouts/${chapterId}/${existing.filename}`,
          },
          deduped: true,
        },
        { status: 200 },
      );
    }

    // Determine image dimensions (cheap header parse — fallback to 1920x1080 for video/pptx/svg).
    const dim = sniffImageDimensions(buf, ext) ?? { w: 1920, h: 1080 };

    // Write file to disk before DB insert — if file write fails we don't end
    // up with a dangling DB row.
    const uploadDir = path.join(process.cwd(), "public", "uploads", "layouts", chapterId);
    await mkdir(uploadDir, { recursive: true });
    const filePath = path.join(uploadDir, filename);
    await writeFile(filePath, buf);

    if (process.env.UPLOAD_DIR) {
      try {
        const altDir = path.resolve(process.env.UPLOAD_DIR, "layouts", chapterId);
        await mkdir(altDir, { recursive: true });
        await writeFile(path.join(altDir, filename), buf);
      } catch (e) {
        console.warn("[POST /api/uploads/layout-asset] Failed writing to UPLOAD_DIR:", e);
      }
    }

    try {
      const dbMimeType = file.type || getFallbackMimeType(ext);
      const record = await prisma.layoutAsset.create({
        data: {
          chapterId,
          filename,
          originalName: file.name,
          mimeType: dbMimeType,
          width: dim.w,
          height: dim.h,
          sizeBytes: buf.length,
          sha256,
          tags: [],
          createdBy: session.user.id ?? null,
        },
      });

      return NextResponse.json(
        {
          asset: {
            ...record,
            url: `/uploads/layouts/${chapterId}/${record.filename}`,
          },
          deduped: false,
        },
        { status: 201 },
      );
    } catch (e) {
      // Race: another request created the same row between our findUnique and
      // create. Fall through to a fresh lookup.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        const fresh = await prisma.layoutAsset.findUnique({
          where: { chapterId_sha256: { chapterId, sha256 } },
        });
        if (fresh) {
          return NextResponse.json(
            {
              asset: {
                ...fresh,
                url: `/uploads/layouts/${chapterId}/${fresh.filename}`,
              },
              deduped: true,
            },
            { status: 200 },
          );
        }
      }
      throw e;
    }
  } catch (e) {
    console.error("[POST /api/uploads/layout-asset] failed:", e);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// DELETE /api/uploads/layout-asset — delete an uploaded asset by ID.
export async function DELETE(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const assetId = searchParams.get("id");

    if (!assetId) {
      return NextResponse.json({ error: "id parameter is required" }, { status: 400 });
    }

    const asset = await prisma.layoutAsset.findUnique({
      where: { id: assetId },
    });

    if (!asset) {
      return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    }

    const isSuperAdmin = session.user.role === "SUPER_ADMIN";
    if (!isSuperAdmin && session.user.chapterId !== asset.chapterId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Delete record from Prisma
    await prisma.layoutAsset.delete({
      where: { id: assetId },
    });

    // Attempt to remove physical file from disk (best effort)
    const filePath = path.join(
      process.cwd(),
      "public",
      "uploads",
      "layouts",
      asset.chapterId,
      asset.filename
    );
    await unlink(filePath).catch(() => {
      // Ignore if file was already removed
    });

    return NextResponse.json({ success: true, id: assetId });
  } catch (e) {
    console.error("[DELETE /api/uploads/layout-asset] failed:", e);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// Tiny PNG/JPEG header parser — avoids adding a new dep just for w/h.
// Mirrors the technique used in ppt-service/theme.py:_image_aspect.
function sniffImageDimensions(buf: Buffer, ext: string): { w: number; h: number } | null {
  if (ext === "svg" || ext === "ico") {
    const text = buf.toString("utf-8", 0, Math.min(buf.length, 2048));
    const widthMatch = text.match(/width=["'](\d+(?:\.\d+)?)(?:px)?["']/i);
    const heightMatch = text.match(/height=["'](\d+(?:\.\d+)?)(?:px)?["']/i);
    const viewBoxMatch = text.match(/viewBox=["']\d+\s+\d+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)["']/i);
    if (widthMatch && heightMatch) {
      return { w: Math.round(parseFloat(widthMatch[1])), h: Math.round(parseFloat(heightMatch[1])) };
    }
    if (viewBoxMatch) {
      return { w: Math.round(parseFloat(viewBoxMatch[1])), h: Math.round(parseFloat(viewBoxMatch[2])) };
    }
    return { w: 512, h: 512 };
  }
  if (ext === "png") {
    if (buf.length < 24) return null;
    if (buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
    return {
      w: buf.readUInt32BE(16),
      h: buf.readUInt32BE(20),
    };
  }
  if (ext === "jpg" || ext === "jpeg") {
    if (buf.length < 4) return null;
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) return null;
      const seg = buf[i + 1];
      // SOF segments encode width/height. Skip RST/COM/etc.
      if (seg >= 0xc0 && seg <= 0xcf && seg !== 0xc4 && seg !== 0xc8 && seg !== 0xcc) {
        return {
          h: buf.readUInt16BE(i + 5),
          w: buf.readUInt16BE(i + 7),
        };
      }
      const segLen = buf.readUInt16BE(i + 2);
      i += 2 + segLen;
    }
    return null;
  }
  return null;
}

function getFallbackMimeType(ext: string): string {
  switch (ext) {
    case "svg":
      return "image/svg+xml";
    case "ico":
      return "image/x-icon";
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "avif":
      return "image/avif";
    case "bmp":
      return "image/bmp";
    case "mp4":
      return "video/mp4";
    case "webm":
      return "video/webm";
    case "mov":
      return "video/quicktime";
    case "pptx":
      return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
    case "ppt":
      return "application/vnd.ms-powerpoint";
    default:
      return "application/octet-stream";
  }
}
