import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { authorizeChapterAction } from "@/lib/authorization/chapter-action";
import { prisma } from "@/lib/prisma";
import {
  ensurePrivateLayoutAssetCopy,
  PrivateLayoutAssetError,
} from "@/lib/ppt/private-layout-assets";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ chapterId: string; assetId: string }> },
) {
  const { chapterId, assetId } = await params;
  const authorization = await authorizeChapterAction(await auth(), chapterId, "ppt.read");
  if (!authorization.ok) return authorization.response;

  const asset = await prisma.layoutAsset.findFirst({
    where: { id: assetId, chapterId },
    select: {
      id: true,
      chapterId: true,
      filename: true,
      mimeType: true,
      sha256: true,
    },
  });
  if (!asset) return new NextResponse(null, { status: 404 });

  try {
    const copy = await ensurePrivateLayoutAssetCopy(asset);
    const body = await readFile(copy.destinationPath);
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": asset.mimeType || "application/octet-stream",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof PrivateLayoutAssetError) {
      // A missing, malformed, or hash-invalid stored file must not disclose
      // asset metadata to an otherwise-authorized caller.
      return new NextResponse(null, { status: 404 });
    }
    console.error("[ppt private asset] read failed", error);
    return new NextResponse(null, { status: 500 });
  }
}
