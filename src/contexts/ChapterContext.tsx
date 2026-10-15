"use client";

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  ReactNode,
} from "react";
import { useSession } from "next-auth/react";
import { useParams, usePathname, useRouter } from "next/navigation";
import type { Chapter } from "@/hooks/useChapters";
import { selectedChapterStorageKey } from "@/lib/authorization/cache-scope";
import { chapterRedirectPath } from "@/lib/chapter-landing";

interface ChapterContextValue {
  selectedChapter: Chapter | null;
  selectedChapterId: string | null;
  setSelectedChapter: (chapter: Chapter | null) => void;
  isLoading: boolean;
  isSuperAdmin: boolean;
  chapterError: string | null;
  retryChapter: () => void;
}
const ChapterContext = createContext<ChapterContextValue | undefined>(
  undefined,
);
type Resolution = {
  scope: string;
  chapter: Chapter | null;
  loading: boolean;
  error: string | null;
};
class ChapterLookupError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function ChapterProvider({ children }: { children: ReactNode }) {
  const { data: session, status, update } = useSession();
  const params = useParams();
  const pathname = usePathname();
  const { replace } = useRouter();
  const routeSlug =
    typeof params?.chapterSlug === "string"
      ? params.chapterSlug.toLowerCase()
      : null;
  const userId = session?.user?.id ?? null;
  const storageKey = userId ? selectedChapterStorageKey(userId) : null;
  const role = session?.user?.role;
  const permissionRevision = session?.user?.permissionRevision ?? "unknown";
  const sessionChapterId = session?.user?.chapterId ?? null;
  const isSuperAdmin = role === "SUPER_ADMIN";
  const isChapterAdmin = role === "CHAPTER_ADMIN";
  const scope = userId
    ? JSON.stringify([
        userId,
        role,
        permissionRevision,
        routeSlug ?? [isSuperAdmin ? "default" : sessionChapterId, pathname],
      ])
    : "anonymous";
  const [resolution, setResolution] = useState<Resolution>({
    scope: "",
    chapter: null,
    loading: true,
    error: null,
  });
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const pendingSwitch = useRef<{ from: string; to: string } | null>(null);
  const sessionUpdate = useRef(update);

  // next-auth creates a new update callback for every session poll. Keep the
  // latest callback without treating its identity as a new chapter selection.
  useEffect(() => {
    sessionUpdate.current = update;
  }, [update]);

  useEffect(() => {
    const requestGeneration = ++generation.current;
    const controller = new AbortController();
    let cancelled = false;
    const current = () =>
      !cancelled && generation.current === requestGeneration;
    const cleanup = () => {
      cancelled = true;
      controller.abort();
    };
    if (status === "loading") return cleanup;
    if (!userId) {
      setResolution({ scope, chapter: null, loading: false, error: null });
      return cleanup;
    }
    setResolution({ scope, chapter: null, loading: true, error: null });
    if (pendingSwitch.current) {
      if (routeSlug === pendingSwitch.current.from) return cleanup;
      pendingSwitch.current = null;
    }
    const request = async (url: string) => {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: "no-store",
      });
      const json = await response.json();
      if (!response.ok)
        throw new ChapterLookupError(
          json.error ?? "Unable to load this chapter.",
          response.status,
        );
      return json;
    };
    const lookup = async (identifier: string): Promise<Chapter> => {
      const json = await request(
        "/api/chapters/" + encodeURIComponent(identifier),
      );
      if (!json.data?.id || !json.data?.slug)
        throw new Error(
          "The chapter response is incomplete. Retry loading this chapter.",
        );
      return json.data;
    };
    const load = async () => {
      try {
        let chapter: Chapter | null;
        if (routeSlug) {
          let aliasResolved = false;
          try {
            chapter = await lookup(routeSlug);
            if (chapter.status !== "ACTIVE")
              throw new ChapterLookupError("Chapter not found", 404);
          } catch (error) {
            if (!current()) return;
            if (!(error instanceof ChapterLookupError) || error.status !== 404) throw error;
            const json = await request(`/api/chapters/resolve-landing?slug=${encodeURIComponent(routeSlug)}`);
            if (!json.data?.id || !json.data?.slug || json.data.status !== "ACTIVE")
              throw new Error("Chapter not found");
            chapter = json.data;
            aliasResolved = true;
          }
          if (!current()) return;
          if (aliasResolved && chapter && chapter.slug !== routeSlug) {
            const target = pathname && chapterRedirectPath(pathname, routeSlug, chapter.slug, window.location.search);
            if (!target) throw new Error("Unable to redirect this chapter link safely.");
            if (!isSuperAdmin) {
              // The browser cookie can still pin middleware to the retired
              // slug. Wait for live target authorization and cookie refresh
              // before navigating, for both CA and LT sessions.
              const synced = await sessionUpdate.current({ chapterId: chapter.id });
              if (!current()) return;
              if (synced?.user?.chapterId !== chapter.id || synced.user.chapterSlug !== chapter.slug)
                throw new Error("Could not activate this chapter. Retry loading it.");
            }
            replace(target + window.location.hash);
            return;
          }
          if (!chapter || chapter.slug !== routeSlug)
            throw new Error(
              "The returned chapter does not match the URL. Retry loading this chapter.",
            );
        } else if (!isSuperAdmin) {
          if (!sessionChapterId)
            throw new Error("Your account has no assigned chapter.");
          chapter = await lookup(sessionChapterId);
        } else {
          const storedId = storageKey ? sessionStorage.getItem(storageKey) : null;
          const lastId = storedId ?? sessionChapterId;
          const query = lastId ? `?chapterId=${encodeURIComponent(lastId)}` : "";
          const json = await request(`/api/chapters/resolve-landing${query}`);
          chapter = json.data ?? null;
          if (chapter && (!chapter.id || !chapter.slug || chapter.status !== "ACTIVE"))
            throw new Error("The chapter response is incomplete. Retry loading this chapter.");
        }
        if (!current()) return;
        // Wait for chapter-specific session permissions before exposing data or writes.
        if (chapter && isChapterAdmin && routeSlug && chapter.id !== sessionChapterId) {
          const synced = await sessionUpdate.current({ chapterId: chapter.id });
          if (!current()) return;
          if (synced?.user?.chapterId !== chapter.id)
            throw new Error(
              "Could not activate this chapter. Retry loading it.",
            );
        }
        if (!current()) return;
        if (storageKey) {
          if (chapter) sessionStorage.setItem(storageKey, chapter.id);
          else sessionStorage.removeItem(storageKey);
        }
        setResolution({ scope, chapter, loading: false, error: null });
      } catch (error) {
        if (!current()) return;
        setResolution({
          scope,
          chapter: null,
          loading: false,
          error:
            error instanceof Error
              ? error.message
              : "Unable to load this chapter.",
        });
      }
    };
    void load();
    return cleanup;
  }, [
    scope,
    userId,
    status,
    isSuperAdmin,
    isChapterAdmin,
    routeSlug,
    sessionChapterId,
    storageKey,
    retry,
    pathname,
    replace,
  ]);

  // Derive the public value from the current URL/actor before effects run.
  const currentResolution =
    resolution.scope === scope && status === "authenticated";
  const chapter =
    currentResolution && (!routeSlug || resolution.chapter?.slug === routeSlug)
      ? resolution.chapter
      : null;
  const sessionReady =
    !isChapterAdmin ||
    !routeSlug ||
    !chapter ||
    chapter.id === sessionChapterId;
  const selectedChapter = sessionReady ? chapter : null;
  const chapterError = currentResolution ? resolution.error : null;
  const isLoading =
    status === "loading" ||
    (status === "authenticated" &&
      (!currentResolution || resolution.loading || !sessionReady));
  const setSelectedChapter = (next: Chapter | null) => {
    if (storageKey) {
      if (next) sessionStorage.setItem(storageKey, next.id);
      else sessionStorage.removeItem(storageKey);
    }
    generation.current++;
    if (routeSlug && next?.slug !== routeSlug) {
      pendingSwitch.current = next ? { from: routeSlug, to: next.slug } : null;
      setResolution({ scope, chapter: null, loading: true, error: null });
      return;
    }
    const wasSwitching = pendingSwitch.current !== null;
    pendingSwitch.current = null;
    setResolution({ scope, chapter: next, loading: false, error: null });
    if (wasSwitching) setRetry((value) => value + 1);
  };
  return (
    <ChapterContext.Provider
      value={{
        selectedChapter,
        selectedChapterId: selectedChapter?.id ?? null,
        setSelectedChapter,
        isLoading,
        isSuperAdmin,
        chapterError,
        retryChapter: () => {
          pendingSwitch.current = null;
          setRetry((value) => value + 1);
        },
      }}
    >
      {children}
    </ChapterContext.Provider>
  );
}
export function useChapterContext() {
  const context = useContext(ChapterContext);
  if (context === undefined)
    throw new Error("useChapterContext must be used within a ChapterProvider");
  return context;
}
