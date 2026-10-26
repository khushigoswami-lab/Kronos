import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeChapterAction, authorizePlatformAction } from "@/lib/authorization/chapter-action";
import { canAccessPublicChapter, verifyPublicPinCookie } from "@/lib/public-pin";

/** Keep legacy no-PIN profile media usable without opening private upload roots. */
export async function mayReadUploadedMedia(request: NextRequest, segments: string[]): Promise<boolean> {
  if (["layouts", "rnt-swap"].includes(segments[0]?.toLowerCase())) return false;
  const urls = [...new Set([`/uploads/${segments.join("/")}`, `/uploads/${segments.map(encodeURIComponent).join("/")}`])];
  const references = urls.flatMap(url => [{ memberPhotoUrl: url }, { companyLogoUrl: url }, { productServiceVideo: url }, { productPhotos: { array_contains: [url] } }]);
  const canonical = segments.length >= 3 && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(segments[0]);
  if (canonical) {
    const chapter = await prisma.chapter.findUnique({ where: { id: segments[0] }, select: { id: true, status: true, settings: true } });
    if (chapter?.status === "ACTIVE" && canAccessPublicChapter(request, chapter)) {
      if (await prisma.memberProfile.findFirst({
        where: { memberId: segments[1], member: { chapterId: chapter.id }, OR: references }, select: { id: true },
      })) return true;
      if (await prisma.profileSubmission?.findFirst?.({
        where: { memberId: segments[1], member: { chapterId: chapter.id }, status: "PENDING" },
        select: { id: true, submittedData: true },
      }).then(submission => {
        if (!submission?.submittedData) return false;
        const subStr = JSON.stringify(submission.submittedData);
        return urls.some(url => subStr.includes(url));
      })) return true;
      if (await prisma.profileDraft?.findFirst?.({
        where: { memberId: segments[1], member: { chapterId: chapter.id } },
        select: { id: true, draftData: true },
      }).then(draft => {
        if (!draft?.draftData) return false;
        const draftStr = JSON.stringify(draft.draftData);
        return urls.some(url => draftStr.includes(url));
      })) return true;
    }
  }
  const scopes = new Set<string>();
  const sessionScopes = new Set<string>();
  for (const cookie of request.cookies.getAll()) {
    if (!cookie.name.startsWith("public_pin_auth_")) continue;
    const id = cookie.name.slice("public_pin_auth_".length);
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(id) || !verifyPublicPinCookie(cookie.value, id)) continue;
    const chapter = await prisma.chapter.findUnique({ where: { id }, select: { id: true, settings: true } });
    if (chapter && canAccessPublicChapter(request, chapter, { requireConfiguredPin: true })) scopes.add(id);
    if (scopes.size > 20) return false;
  }
  if (!scopes.size || request.cookies.getAll().some(c => c.name.includes("authjs.session-token"))) {
    const session = await auth();
    if (session?.user) {
      const platform = await authorizePlatformAction(session, "chapters.read");
      if (platform.ok) return true;
      const targetChapterId = canonical ? segments[0] : session.user.chapterId;
      if (segments[0] === "slide-content" && segments[1] && (await authorizeChapterAction(session, segments[1], "ppt.generate")).ok) return true;
      if (targetChapterId && (await authorizeChapterAction(session, targetChapterId, "member.read")).ok) { scopes.add(targetChapterId); sessionScopes.add(targetChapterId); }
    }
  }
  if (segments.length >= 3 && scopes.has(segments[0])) {
    return Boolean(await prisma.member.findFirst({ where: { id: segments[1], chapterId: segments[0] }, select: { id: true } }));
  }
  // Imported photos encode the owning member id in the filename. Only logged-in
  // chapter readers (never PIN-only visitors) may read a member's historical import.
  const imported = sessionScopes.size && segments.length === 3 && segments[0] === "imported-photos" && /^[\w-]{1,80}$/.test(segments[1])
    ? /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-[0-9a-f]{16}\.(?:jpe?g|png|webp)$/i.exec(segments[2]) : null;
  if (imported && await prisma.member.findFirst({ where: { id: imported[1], chapterId: { in: [...sessionScopes] } }, select: { id: true } })) return true;
  // Never infer canonical ownership from another chapter's profile reference.
  if (canonical) return false;
  if (scopes.size && await prisma.memberProfile.findFirst({
    where: {
      member: { chapterId: { in: [...scopes] } },
      OR: references,
    },
    select: { id: true },
  })) return true;
  // Only the retained flat member/product media roots lack canonical owners.
  // Never apply this compatibility path to slide-content/import/private files.
  if (segments.length !== 2 || !["members", "products"].includes(segments[0])) return false;
  // Flat legacy filenames have no chapter in their path. Require an exact
  // published profile URL and access to EVERY chapter referencing those bytes;
  // copying a protected URL into an open chapter must not unlock it.
  const chapters = await prisma.chapter.findMany({
    where: { members: { some: { profile: { is: { OR: references } } } } },
    select: { id: true, status: true, settings: true }, take: 21,
  });
  return chapters.length > 0 && chapters.length <= 20 && chapters.every(chapter => chapter.status === "ACTIVE" && canAccessPublicChapter(request, chapter));
}
