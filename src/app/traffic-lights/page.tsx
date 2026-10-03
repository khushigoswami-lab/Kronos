import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export default async function TrafficLightsRedirectPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const session = await auth();
  const { period } = await searchParams;

  if (!session?.user) {
    redirect("/login");
  }

  // 1. Direct slug from session
  let slug: string | null = session.user.chapterSlug ?? null;

  // 2. Query user's assigned chapter from database
  if (!slug && session.user.id) {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { chapter: { select: { slug: true } } },
    });
    slug = user?.chapter?.slug ?? null;
  }

  // 3. Query by chapterId if user.chapter was null but chapterId exists
  if (!slug && session.user.chapterId) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: session.user.chapterId },
      select: { slug: true },
    });
    slug = chapter?.slug ?? null;
  }

  // 4. For super admin, dynamically find first active chapter
  if (!slug && session.user.role === "SUPER_ADMIN") {
    const firstChapter = await prisma.chapter.findFirst({
      select: { slug: true },
      orderBy: { createdAt: "asc" },
    });
    slug = firstChapter?.slug ?? null;
  }

  // 5. If the user still has no associated chapter, redirect to onboarding/purchase
  if (!slug) {
    if (session.user.role === "SUPER_ADMIN") {
      redirect("/admin");
    }
    redirect("/onboarding/purchase");
  }

  const query = period ? `?period=${encodeURIComponent(period)}` : "";
  redirect(`/${slug}/traffic-lights${query}`);
}
