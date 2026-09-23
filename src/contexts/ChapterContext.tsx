"use client";

import { createContext, useContext, useState, useEffect, useRef, ReactNode } from "react";
import { useSession } from "next-auth/react";
import { useParams } from "next/navigation";
import { Chapter } from "@/hooks/useChapters";

interface ChapterContextValue {
  selectedChapter: Chapter | null;
  selectedChapterId: string | null;
  setSelectedChapter: (chapter: Chapter | null) => void;
  isLoading: boolean;
  isSuperAdmin: boolean;
}

const ChapterContext = createContext<ChapterContextValue | undefined>(undefined);

const STORAGE_KEY = "selectedChapterId";

export function ChapterProvider({ children }: { children: ReactNode }) {
  const { data: session, status, update } = useSession();
  const params = useParams();
  const routeSlug = params?.chapterSlug as string | undefined;
  const [selectedChapter, setSelectedChapterState] = useState<Chapter | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const syncingSessionRef = useRef<string | null>(null);

  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN";
  const isChapterAdmin = session?.user?.role === "CHAPTER_ADMIN";

  // Helper function to fetch and auto-select the first active chapter
  const selectFirstActiveChapter = async () => {
    try {
      const response = await fetch("/api/chapters?limit=1");
      if (!response.ok) {
        setIsLoading(false);
        return;
      }

      const data = await response.json();
      if (data.data && data.data.length > 0) {
        const firstChapter = data.data[0];
        setSelectedChapterState(firstChapter);
        sessionStorage.setItem(STORAGE_KEY, firstChapter.id);
      }
    } catch (error) {
      console.error("Failed to auto-select chapter:", error);
    } finally {
      setIsLoading(false);
    }
  };

  // Initialize chapter from route, session or storage
  useEffect(() => {
    if (status === "loading") return;

    if (!session?.user) {
      setIsLoading(false);
      return;
    }

    // URL slug is authoritative — never show another chapter's data on /{slug}/...
    if (routeSlug) {
      if (selectedChapter?.slug === routeSlug) {
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setSelectedChapterState(null);

      fetch(`/api/chapters/${encodeURIComponent(routeSlug)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then(async (data) => {
          if (!data?.data) return;
          setSelectedChapterState(data.data);
          sessionStorage.setItem(STORAGE_KEY, data.data.id);

          // Keep JWT active chapter in sync with the URL (supporting chapters)
          if (
            isChapterAdmin &&
            data.data.id !== session.user.chapterId &&
            syncingSessionRef.current !== data.data.id
          ) {
            syncingSessionRef.current = data.data.id;
            try {
              await update({ chapterId: data.data.id });
            } catch (err) {
              console.error("Failed to sync active chapter session:", err);
            }
          }
        })
        .catch(console.error)
        .finally(() => setIsLoading(false));
      return;
    }

    // For chapter admins, use their assigned chapter ID
    if (!isSuperAdmin && session.user.chapterId) {
      fetch(`/api/chapters/${session.user.chapterId}`)
        .then((res) => {
          if (!res.ok) return null;
          return res.json();
        })
        .then((data) => {
          if (data?.data) {
            setSelectedChapterState(data.data);
          }
        })
        .catch(console.error)
        .finally(() => setIsLoading(false));
      return;
    }

    // For super admins, restore from session storage or auto-select first active chapter
    if (isSuperAdmin) {
      const storedChapterId = sessionStorage.getItem(STORAGE_KEY);
      if (storedChapterId) {
        fetch(`/api/chapters/${storedChapterId}`)
          .then((res) => {
            if (!res.ok) return null;
            return res.json();
          })
          .then((data) => {
            if (data?.data) {
              setSelectedChapterState(data.data);
              setIsLoading(false);
            } else {
              sessionStorage.removeItem(STORAGE_KEY);
              selectFirstActiveChapter();
            }
          })
          .catch((error) => {
            console.error("Failed to restore chapter:", error);
            sessionStorage.removeItem(STORAGE_KEY);
            selectFirstActiveChapter();
          });
      } else {
        selectFirstActiveChapter();
      }
    }
  }, [session, status, isSuperAdmin, isChapterAdmin, routeSlug, update]);

  const setSelectedChapter = (chapter: Chapter | null) => {
    setSelectedChapterState(chapter);
    if (chapter) {
      sessionStorage.setItem(STORAGE_KEY, chapter.id);
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  };

  const selectedChapterId = routeSlug
    ? selectedChapter?.slug === routeSlug
      ? selectedChapter.id
      : null
    : selectedChapter?.id ?? session?.user?.chapterId ?? null;

  const value: ChapterContextValue = {
    selectedChapter,
    selectedChapterId,
    setSelectedChapter,
    isLoading: isLoading || status === "loading",
    isSuperAdmin,
  };

  return (
    <ChapterContext.Provider value={value}>
      {children}
    </ChapterContext.Provider>
  );
}

export function useChapterContext() {
  const context = useContext(ChapterContext);
  if (context === undefined) {
    throw new Error("useChapterContext must be used within a ChapterProvider");
  }
  return context;
}
