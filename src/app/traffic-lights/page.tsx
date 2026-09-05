import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export default async function TrafficLightsRedirectPage() {
  const session = await auth();

  let slug: string | null = session?.user?.chapterSlug ?? null;

  if (!slug && session?.user?.chapterId) {
    const chapter = await prisma.chapter.findUnique({
      where: { id: session.user.chapterId },
      select: { slug: true },
    });
    slug = chapter?.slug ?? null;
  }

  if (!slug) {
    const chapter = await prisma.chapter.findFirst({
      select: { slug: true },
      orderBy: { createdAt: "asc" },
    });
    slug = chapter?.slug ?? "kronos";
  }

  redirect(`/${slug}/traffic-lights`);
}
