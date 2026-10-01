import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function ProfileReviewItemRedirectPage({ params }: Props) {
  const { id } = await params;
  const session = await auth();

  if (!session?.user) {
    redirect(`/login?callbackUrl=/profile-reviews/${id}`);
  }

  // 1. Try to find the chapter slug directly from the submission if possible
  const submission = await prisma.profileSubmission.findUnique({
    where: { id },
    select: { member: { select: { chapter: { select: { slug: true } } } } },
  });

  if (submission?.member?.chapter?.slug) {
    redirect(`/${submission.member.chapter.slug}/profile-reviews/${id}`);
  }

  // 2. Otherwise fall back to user's chapter
  let slug: string | null = session.user.chapterSlug ?? null;

  if (!slug && session.user.chapterId) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: session.user.chapterId },
      select: { slug: true },
    });
    slug = chapter?.slug ?? null;
  }

  if (!slug && session.user.role === "SUPER_ADMIN") {
    const firstChapter = await prisma.chapter.findFirst({
      select: { slug: true },
      orderBy: { createdAt: "asc" },
    });
    slug = firstChapter?.slug ?? null;
  }

  if (slug) {
    redirect(`/${slug}/profile-reviews/${id}`);
  }

  redirect("/login");
}
