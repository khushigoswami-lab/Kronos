"use client";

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

export function ChapterSelector() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const currentSlug = params?.chapterSlug as string;
  const { selectedChapter, setSelectedChapter, isSuperAdmin, isLoading } =
    useChapterContext();
  const { data: chaptersData, isLoading: isLoadingChapters } = useChapters(
    {
      status: "ACTIVE",
      limit: 100,
    },
    { enabled: isSuperAdmin }
  );

  // Only show for super admins
  if (!isSuperAdmin) {
    return null;
  }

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
              // Re-construct the pathname with the new slug
              const newPathname = pathname.replace(`/${currentSlug}`, `/${chapter.slug}`);
              router.push(newPathname);
            } else {
              // From /admin or root route, navigate directly to chapter's slide-manager
              router.push(`/${chapter.slug}/slide-manager`);
            }
          }
        }}
      >
        <SelectTrigger className="w-full">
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
