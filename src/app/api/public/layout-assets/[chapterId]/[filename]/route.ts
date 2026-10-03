import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  PublicLayoutAssetPathError,
  resolvePublicLayoutAssetPath,
} from "@/lib/ppt/public-layout-assets";

type RouteParams = { params: Promise<{ chapterId: string; filename: string }> };

/**
 * Internal target for the protected legacy `/uploads/layouts/...` rewrite.
 * It exists solely to keep approved public branding URLs byte-identical while
 * private PPT assets use the authenticated chapter asset route.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { chapterId, filename } = await params;
  const asset = await prisma.layoutAsset.findFirst({
    where: {
      chapterId,
      filename,
      publishingScope: {
        in: ["PUBLIC_CHAPTER_BRANDING", "PUBLIC_APPROVED_MEDIA"],
      },
    },
    select: {
      id: true,
      chapterId: true,
      filename: true,
      mimeType: true,
      sha256: true,
      publishingScope: true,
    },
  });
  if (!asset) return new NextResponse(null, { status: 404 });

  try {
    const filePath = resolvePublicLayoutAssetPath(chapterId, filename);
    const body = await readFile(filePath);
    const actualHash = createHash("sha256").update(body).digest("hex");
    if (actualHash !== asset.sha256) return new NextResponse(null, { status: 404 });
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": asset.mimeType || "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (!(error instanceof PublicLayoutAssetPathError)) {
      console.error("[public layout asset] read failed", error);
    }
    return new NextResponse(null, { status: 404 });
  }
}
