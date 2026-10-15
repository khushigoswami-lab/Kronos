"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useChapters } from "@/hooks/useChapters";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Building2, Loader2 } from "lucide-react";
import { useRouter, usePathname, useParams } from "next/navigation";
import { toast } from "sonner";

type AccessChapter = {
  id: string;
  name: string;
  slug: string;
  kind: "PRIMARY" | "SUPPORTING";
};

export function ChapterSelector() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const currentSlug = params?.chapterSlug as string;
  const {
    selectedChapter,
    setSelectedChapter,
    isSuperAdmin,
    isLoading,
    retryChapter,
  } = useChapterContext();
  const { data: session, update, status } = useSession();
  const { data: chaptersData, isLoading: isLoadingChapters } = useChapters(
    { status: "ACTIVE", limit: 100 },
    { enabled: isSuperAdmin },
  );

  const [accessChapters, setAccessChapters] = useState<AccessChapter[]>([]);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [switching, setSwitching] = useState(false);

  const isChapterAdmin = session?.user?.role === "CHAPTER_ADMIN";

  const loadAccess = useCallback(async () => {
    if (!isChapterAdmin) return;
    setLoadingAccess(true);
    try {
      const res = await fetch("/api/me/chapter-access");
      if (!res.ok) return;
      const json = await res.json();
      setAccessChapters(json.data ?? []);
    } catch {
      // ignore — selector stays hidden if load fails with <2 chapters
    } finally {
      setLoadingAccess(false);
    }
  }, [isChapterAdmin]);

  useEffect(() => {
    if (status === "authenticated" && isChapterAdmin) {
      void loadAccess();
    }
  }, [status, isChapterAdmin, loadAccess, session?.user?.chapterId]);

  const multiChapterAdmin = isChapterAdmin && accessChapters.length > 1;

  // Super-admin global picker
  if (isSuperAdmin) {
    const chapters = chaptersData?.data || [];

    if (isLoading || isLoadingChapters) {
      return (
        <div className="px-4 py-3 border-b border-sidebar-border">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading chapters...
          </div>
        </div>
      );
    }

    return (
      <div className="px-4 py-3 border-b border-sidebar-border">
        <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">
          Viewing Chapter
        </label>
        <Select
          value={selectedChapter?.id || ""}
          onValueChange={(chapterId) => {
            const chapter = chapters.find((c) => c.id === chapterId);
            setSelectedChapter(chapter || null);
            if (chapter) {
              if (currentSlug) {
                const newPathname = pathname.replace(
                  `/${currentSlug}`,
                  `/${chapter.slug}`,
                );
                router.push(newPathname);
              } else {
                router.push(`/${chapter.slug}/slide-manager`);
              }
            }
          }}
        >
          <SelectTrigger className="w-full" aria-label="Choose a chapter">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground" />
              <SelectValue placeholder="Select a chapter" />
            </div>
          </SelectTrigger>
          <SelectContent>
            {chapters.length === 0 ? (
              <div className="px-2 py-4 text-sm text-muted-foreground text-center">
                No chapters available
              </div>
            ) : (
              chapters.map((chapter) => (
                <SelectItem key={chapter.id} value={chapter.id}>
                  {chapter.name}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      </div>
    );
  }

  // Chapter admin with supporting chapters
  if (!multiChapterAdmin) {
    if (isChapterAdmin && (loadingAccess || isLoading)) {
      return (
        <div className="px-4 py-3 border-b border-sidebar-border">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading chapters...
          </div>
        </div>
      );
    }
    return null;
  }

  if (isLoading)
    return (
      <div className="px-4 py-3 border-b border-sidebar-border text-sm text-muted-foreground">
        Loading chapter...
      </div>
    );
  const activeId = selectedChapter?.id || "";

  return (
    <div className="px-4 py-3 border-b border-sidebar-border">
      <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide block mb-2">
        Your Chapters
      </label>
      <Select
        value={activeId}
        disabled={switching}
        onValueChange={async (chapterId) => {
          const chapter = accessChapters.find((c) => c.id === chapterId);
          if (!chapter || chapter.id === activeId) return;
          const targetChapter = {
            id: chapter.id,
            name: chapter.name,
            slug: chapter.slug,
          } as never;
          // Mark the intended chapter before changing the JWT. The provider
          // then keeps the old URL/session from publishing stale data while
          // this switch is in flight.
          setSelectedChapter(targetChapter);
          setSwitching(true);
          try {
            const res = await fetch("/api/me/chapter-access/switch", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ chapterId }),
            });
            if (!res.ok) {
              const body = await res.json().catch(() => ({}));
              throw new Error(body.error || "Could not switch chapter");
            }
            const updatedSession = await update({ chapterId });
            if (updatedSession?.user?.chapterId !== chapterId) {
              throw new Error("Could not activate the selected chapter.");
            }
            if (currentSlug) {
              router.push(
                pathname.replace(`/${currentSlug}`, `/${chapter.slug}`),
              );
            } else {
              router.push(`/${chapter.slug}/slide-manager`);
            }
          } catch (error) {
            toast.error(
              error instanceof Error
                ? error.message
                : "Could not switch chapter",
            );
            retryChapter();
          } finally {
            setSwitching(false);
          }
        }}
      >
        <SelectTrigger className="w-full">
          <div className="flex items-center gap-2">
            {switching ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : (
              <Building2 className="h-4 w-4 text-muted-foreground" />
            )}
            <SelectValue placeholder="Select a chapter" />
          </div>
        </SelectTrigger>
        <SelectContent>
          {accessChapters.map((chapter) => (
            <SelectItem key={chapter.id} value={chapter.id}>
              {chapter.name}
              {chapter.kind === "PRIMARY" ? " (Primary)" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
