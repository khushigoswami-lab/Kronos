"use client";

import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { useSession } from "next-auth/react";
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
  const { data: session, status } = useSession();
  const [selectedChapter, setSelectedChapterState] = useState<Chapter | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN";

  // Initialize chapter from session or storage
  useEffect(() => {
    if (status === "loading") return;

    if (!session?.user) {
      setIsLoading(false);
      return;
    }

    // For chapter admins, use their assigned chapter ID
    if (!isSuperAdmin && session.user.chapterId) {
      // Fetch chapter details
      fetch(`/api/chapters/${session.user.chapterId}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.data) {
            setSelectedChapterState(data.data);
          }
        })
        .catch(console.error)
        .finally(() => setIsLoading(false));
      return;
    }

    // For super admins, restore from session storage
    if (isSuperAdmin) {
      const storedChapterId = sessionStorage.getItem(STORAGE_KEY);
      if (storedChapterId) {
        fetch(`/api/chapters/${storedChapterId}`)
          .then((res) => res.json())
          .then((data) => {
            if (data.data) {
              setSelectedChapterState(data.data);
            }
          })
          .catch(console.error)
          .finally(() => setIsLoading(false));
      } else {
        setIsLoading(false);
      }
    }
  }, [session, status, isSuperAdmin]);

  const setSelectedChapter = (chapter: Chapter | null) => {
    setSelectedChapterState(chapter);
    if (chapter) {
      sessionStorage.setItem(STORAGE_KEY, chapter.id);
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  };

  const value: ChapterContextValue = {
    selectedChapter,
    selectedChapterId: selectedChapter?.id ?? session?.user?.chapterId ?? null,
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
