"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePathname } from "next/navigation";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { ChapterSelector } from "@/components/layout/ChapterSelector";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BniConnectBanner } from "@/components/bni-automation";
import { OverdueBanner } from "@/components/dashboard/OverdueBanner";
import { SeatLimitWarningBanner } from "@/components/dashboard/SeatLimitWarningBanner";
import { SeatLimitSessionGuard } from "@/components/account/SeatLimitSessionGuard";
import { useChapterContext } from "@/contexts/ChapterContext";
import { HeaderToolbarProvider } from "@/contexts/HeaderToolbarContext";
import { resolveDashboardPageTitle } from "@/lib/dashboard-page-title";
import { cn } from "@/lib/utils";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { selectedChapterId, isLoading, chapterError, retryChapter, isSuperAdmin } =
    useChapterContext();
  const { data: session } = useSession();
  const pathname = usePathname();
  const [chooserOpen, setChooserOpen] = useState(false);
  const recoveryScope = JSON.stringify([session?.user?.id, session?.user?.permissionRevision, pathname, chapterError, isLoading]);
  const [recovery, setRecovery] = useState<{ scope: string; chapter: { name: string; slug: string } | null } | null>(null);
  const recoveryReady = recovery?.scope === recoveryScope;
  const recoveryChapter = recoveryReady ? recovery?.chapter : null;
  const recoveryHref = recoveryChapter
    ? `/${encodeURIComponent(recoveryChapter.slug)}/traffic-lights`
    : isSuperAdmin ? "/admin/chapters" : "/traffic-lights";

  useEffect(() => {
    if (!chapterError || isLoading) return;
    let cancelled = false;
    const controller = new AbortController();
    void fetch("/api/chapters/resolve-landing", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const json = response.ok ? await response.json() : { data: null };
        if (!cancelled) setRecovery({ scope: recoveryScope, chapter: json.data?.slug && json.data?.name ? json.data : null });
      })
      .catch(() => { if (!cancelled) setRecovery({ scope: recoveryScope, chapter: null }); });
    return () => { cancelled = true; controller.abort(); };
  }, [chapterError, isLoading, recoveryScope]);
  const isFullBleed = pathname?.includes("/seating");
  const pageTitle = resolveDashboardPageTitle(pathname);

  return (
    <HeaderToolbarProvider>
      <div className="flex h-full overflow-hidden bg-background transition-colors">
        <SeatLimitSessionGuard />
        {/* Desktop Sidebar */}
        <div className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0">
          <Sidebar />
        </div>

        {/* Mobile Sidebar Overlay */}
        <div className="lg:hidden">
          <div
            className={cn(
              "fixed inset-0 z-40 bg-black/50 transition-opacity duration-300 ease-in-out",
              sidebarOpen
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none",
            )}
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-sidebar"
            className={cn(
              "fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-300 ease-in-out",
              sidebarOpen ? "translate-x-0" : "-translate-x-full",
            )}
          >
            <Sidebar onClose={() => setSidebarOpen(false)} />
          </div>
        </div>

        <div className="flex flex-col flex-1 min-h-0 lg:pl-64">
          <Header
            title={pageTitle}
            onMenuClick={() => setSidebarOpen((open) => !open)}
            isSidebarOpen={sidebarOpen}
          />
          <main
            className={cn(
              "flex-1 min-h-0",
              isFullBleed
                ? "overflow-hidden p-0 flex flex-col"
                : "overflow-y-auto p-4 lg:p-6 space-y-3",
            )}
          >
            <SeatLimitWarningBanner />
            <OverdueBanner />
            <BniConnectBanner chapterId={selectedChapterId} />
            {isLoading ? (
              <div
                role="status"
                className="flex min-h-64 items-center justify-center gap-2 text-muted-foreground"
              >
                <Loader2 className="h-5 w-5 animate-spin" />
                Loading chapter...
              </div>
            ) : chapterError ? (
              <div role="alert" className="m-4 rounded-lg border bg-card p-4">
                <p className="font-medium">Unable to load this chapter</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {chapterError}
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  {recoveryReady && <Button asChild>
                    <Link href={recoveryHref}>
                      {recoveryChapter ? `Go to ${recoveryChapter.name}` : isSuperAdmin ? "Go to chapter administration" : "Go to your chapter"}
                    </Link>
                  </Button>}
                  <Button variant="outline" onClick={() => setChooserOpen(true)}>Choose a chapter</Button>
                  <Button variant="outline" onClick={retryChapter}>Retry loading chapter</Button>
                </div>
                <Dialog open={chooserOpen} onOpenChange={setChooserOpen}>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Choose a chapter</DialogTitle>
                      <DialogDescription>Select an available chapter to continue.</DialogDescription>
                    </DialogHeader>
                    <ChapterSelector />
                    {recoveryReady && <Button asChild variant="outline"><Link href={isSuperAdmin ? "/admin/chapters" : recoveryHref}>
                      {isSuperAdmin ? "Go to chapter administration" : "Go to your chapter"}
                    </Link></Button>}
                  </DialogContent>
                </Dialog>
              </div>
            ) : (
              <Fragment key={selectedChapterId}>{children}</Fragment>
            )}
          </main>
        </div>
      </div>
    </HeaderToolbarProvider>
  );
}
