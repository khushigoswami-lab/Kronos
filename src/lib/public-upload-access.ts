import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction, authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { canAccessPublicChapter, verifyPublicPinCookie } from "@/lib/public-pin";

/** Serve media only within a chapter whose signed PIN or live account authority is proven. */
export async function mayReadUploadedMedia(request: NextRequest, segments: string[]): Promise<boolean> {
  const scopes = new Set<string>();
  for (const cookie of request.cookies.getAll()) {
    if (!cookie.name.startsWith("public_pin_auth_")) continue;
    const id = cookie.name.slice("public_pin_auth_".length);
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !verifyPublicPinCookie(cookie.value, id)) continue;
    const chapter = await prisma.chapter.findUnique({ where: { id }, select: { id: true, settings: true } });
    if (chapter && canAccessPublicChapter(request, chapter)) scopes.add(id);
    if (scopes.size > 20) return false;
  }
  if (!scopes.size || request.cookies.getAll().some(c => c.name.includes("authjs.session-token"))) {
    const session = await auth();
    if (session?.user) {
      const platform = await authorizePlatformAction(session, "chapters.read");
      if (platform.ok) return true;
      const id = session.user.chapterId;
      if (segments[0] === "slide-content" && segments[1] && (await authorizeChapterAction(session, segments[1], "ppt.generate")).ok) return true;
      if (id && (await authorizeChapterAction(session, id, "member.read")).ok) scopes.add(id);
    }
  }
  if (!scopes.size) return false;
  if (segments.length >= 3 && scopes.has(segments[0])) {
    return Boolean(await prisma.member.findFirst({ where: { id: segments[1], chapterId: segments[0] }, select: { id: true } }));
  }
  const urls = [...new Set([`/uploads/${segments.join("/")}`, `/uploads/${segments.map(encodeURIComponent).join("/")}`])];
  return Boolean(await prisma.memberProfile.findFirst({
    where: {
      member: { chapterId: { in: [...scopes] } },
      OR: urls.flatMap(url => [{ memberPhotoUrl: url }, { companyLogoUrl: url }, { productServiceVideo: url }, { productPhotos: { array_contains: [url] } }]),
    },
    select: { id: true },
  }));
}
