import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export default async function SlideManagerRedirectPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  let slug: string | null = session.user.chapterSlug ?? null;

  if (!slug && session.user.id) {
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { chapter: { select: { slug: true } } },
    });
    slug = user?.chapter?.slug ?? null;
  }

  if (!slug && session.user.chapterId) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: session.user.chapterId },
      select: { slug: true },
    });
    slug = chapter?.slug ?? null;
  }

  if (!slug && session.user.role === "SUPER_ADMIN") {
    const firstChapter = await prisma.chapter.findFirst({
      where: { status: "ACTIVE" },
      select: { slug: true },
      orderBy: { createdAt: "asc" },
    });
    slug = firstChapter?.slug ?? null;
  }

  if (!slug) {
    if (session.user.role === "SUPER_ADMIN") {
      redirect("/admin");
    }
    redirect("/onboarding/purchase");
  }

  redirect(`/${slug}/slide-manager`);
}
