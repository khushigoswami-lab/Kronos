import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import mime from "mime-types";

/**
 * GET /api/uploads/[...path]
 *
 * Serve member-uploaded media. Two on-disk roots are searched in order:
 *
 *   1. <UPLOAD_DIR>/<path>                  New MediaPreviewCard uploads.
 *      e.g. /uploads/c/m/photo-v1.jpg → /app/uploads/c/m/photo-v1.jpg
 *
 *   2. <UPLOAD_DIR>/../public/uploads/<path>   Legacy fallback.
 *      e.g. /uploads/members/kinnari-soni.jpg
 *           → /app/public/uploads/members/kinnari-soni.jpg
 *
 * Why root 2: 102 prod members in MemberProfile.memberPhotoUrl still point at
 * /uploads/members/<file>, but the underlying files live on the legacy
 * `member_photos` Docker volume mounted at /app/public/uploads/members. Without
 * the fallback, every legacy member's form preview is a broken image.
 *
 * Each root is validated with a path-traversal guard so a `..` segment can't
 * escape its root. UPLOAD_DIR is read per-request so test env stubs work and a
 * runtime config change is picked up without rebuild.
 */
function getRoots(): Array<{ root: string }> {
  const uploadDir = process.env.UPLOAD_DIR || "./uploads";
  const newRoot = path.resolve(uploadDir);
  // Legacy: sibling `public/uploads/` next to UPLOAD_DIR (so /app/uploads
  // and /app/public/uploads/ both work in the prod container layout).
  const legacyRoot = path.resolve(path.join(uploadDir, "..", "public", "uploads"));
  return [{ root: newRoot }, { root: legacyRoot }];
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await params;
  // LayoutAsset bytes are private PPT media. Their legacy public URL is
  // handled separately by the publishing-scope route during the migration;
  // this generic upload fallback must never become a bypass.
  if (segments[0] === "layouts") {
    return new NextResponse("Not found", { status: 404 });
  }
  const relativePath = segments.join("/");

  let resolvedFile: string | null = null;
  let traversalRejected = false;

  for (const { root } of getRoots()) {
    const candidate = path.resolve(root, relativePath);
    if (!candidate.startsWith(root)) {
      // Out-of-root for this candidate. Track it so an attacker still gets
      // a 403 if the path also doesn't match anywhere legitimately.
      traversalRejected = true;
      continue;
    }
    if (fs.existsSync(candidate) && !fs.statSync(candidate).isDirectory()) {
      resolvedFile = candidate;
      break;
    }
  }

  if (!resolvedFile) {
    if (traversalRejected) {
      return new NextResponse("Forbidden", { status: 403 });
    }
    return new NextResponse("Not found", { status: 404 });
  }

  const fileBuffer = fs.readFileSync(resolvedFile);
  const contentType = mime.lookup(resolvedFile) || "application/octet-stream";

  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
