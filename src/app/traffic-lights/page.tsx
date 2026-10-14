"use client";

import { Suspense, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useChapterContext } from "@/contexts/ChapterContext";

function LoadingChapter() {
  return <div role="status" className="flex min-h-64 items-center justify-center gap-2 text-muted-foreground">
    <Loader2 className="h-5 w-5 animate-spin" /> Loading chapter...
  </div>;
}

function TrafficLightsLanding() {
  const { data: session, status } = useSession();
  const { selectedChapter, isLoading, chapterError, retryChapter } = useChapterContext();
  const router = useRouter();
  const query = useSearchParams().toString();
  const slug = selectedChapter?.slug;
  const role = session?.user?.role;

  useEffect(() => {
    if (status === "loading") return;
    if (!session?.user) { router.replace("/login"); return; }
    if (isLoading || chapterError) return;
    if (slug) {
      router.replace(`/${encodeURIComponent(slug)}/traffic-lights${query ? `?${query}` : ""}`);
    } else {
      router.replace(role === "SUPER_ADMIN" ? "/admin/chapters" : "/onboarding/purchase");
    }
  }, [status, session?.user, role, isLoading, chapterError, slug, query, router]);

  if (chapterError) return <div role="alert" className="m-4 rounded-lg border bg-card p-4">
    <p className="font-medium">Unable to load this chapter</p>
    <p className="mt-1 text-sm text-muted-foreground">{chapterError}</p>
    <div className="mt-3 flex flex-wrap gap-3">
      <Button variant="outline" onClick={retryChapter}>Retry loading chapter</Button>
      {role === "SUPER_ADMIN" && <Button asChild><Link href="/admin/chapters">Go to chapter administration</Link></Button>}
    </div>
  </div>;
  return <LoadingChapter />;
}

export default function TrafficLightsRedirectPage() {
  return <Suspense fallback={<LoadingChapter />}><TrafficLightsLanding /></Suspense>;
}
