import type { Viewport } from "next";
import { resolveChapterByToken } from "@/lib/public-token";
import { PublicPinGate } from "@/components/public/PublicPinGate";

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
  const settings = chapter?.settings as Record<string, any> | undefined;
  const pinRequired = Boolean(settings?.publicPin);

  return (
    <div className="min-h-screen bg-background text-foreground antialiased selection:bg-primary/10 selection:text-primary">
      <main className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
        <PublicPinGate
          pinRequired={pinRequired}
          token={token}
          chapterName={chapter?.name ?? "Chapter"}
        >
          {children}
        </PublicPinGate>
      </main>
    </div>
  );
}
