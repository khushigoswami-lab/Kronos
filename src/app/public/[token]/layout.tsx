import type { Viewport } from "next";
import { resolveChapterByToken } from "@/lib/public-token";
import { resolveChapterPublicLogoUrl } from "@/lib/chapter-public-logo";
import { PublicPinGate } from "@/components/public/PublicPinGate";
import { PublicHeader } from "@/components/public/PublicHeader";
import { PublicFooter } from "@/components/public/PublicFooter";

import { cookies } from "next/headers";
import { getChapterPin, isPublicPinVerified } from "@/lib/public-pin";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function PublicLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const chapter = await resolveChapterByToken(token);
  const pinConfigured = Boolean(getChapterPin(chapter?.settings));
  const cookieStore = await cookies();
  const isVerified = chapter ? isPublicPinVerified(cookieStore, chapter.id) : false;
  const pinRequired = pinConfigured && !isVerified;

  const chapterLogoUrl = chapter
    ? await resolveChapterPublicLogoUrl({
        id: chapter.id,
        slug: chapter.slug,
        isReferenceChapter: chapter.isReferenceChapter,
      })
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground antialiased selection:bg-primary/10 selection:text-primary">
      <PublicHeader
        chapterName={chapter?.name ?? "Chapter"}
        token={token}
        slug={chapter?.slug}
        chapterLogoUrl={chapterLogoUrl}
      />
      <main className="flex-1 mx-auto max-w-7xl w-full px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
        <PublicPinGate
          pinRequired={pinRequired}
          token={token}
          chapterName={chapter?.name ?? "Chapter"}
          chapterLogoUrl={chapterLogoUrl}
        >
          {children}
        </PublicPinGate>
      </main>
      <PublicFooter />
    </div>
  );
}
