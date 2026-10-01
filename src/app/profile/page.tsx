import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export default async function ProfileRootPage() {
  const chapter = await prisma.chapter.findFirst({
    where: {
      OR: [
        { isReferenceChapter: true },
        { slug: "test-kronos" },
        { slug: "kronos" },
        { slug: "kronos1" },
        { status: "ACTIVE" },
      ],
    },
    orderBy: [
      { isReferenceChapter: "desc" },
      { createdAt: "asc" },
    ],
    select: { slug: true, isReferenceChapter: true },
  });

  if (chapter) {
    if (chapter.isReferenceChapter || chapter.slug === "test-kronos") {
      redirect("/profile/kronos1");
    }
    redirect(`/profile/${chapter.slug}`);
  }

  redirect("/profile/kronos1");
}
