"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

export const STALE_LAYOUT_MESSAGE = "Slide Manager changed elsewhere. Reload to see the latest, then redo your change.";
type LayoutChange = { id: string; displayOrder: number; isEnabled?: boolean; section?: string };
type SaveState = { chapterId: string | null; ready: boolean; isPending: boolean; isStale: boolean; error: string | null };

/** A draft's revision is private to this editor, never a background query's
 * latest revision. In particular a 409 must not rebase the draft automatically.
 */
export function useSlideLayoutSave(chapterId: string | null) {
  const queryClient = useQueryClient();
  const currentChapter = useRef(chapterId);
  currentChapter.current = chapterId;
  const generation = useRef(0);
  const baseline = useRef<{ chapterId: string; revision: string } | null>(null);
  const busy = useRef(false);
  const [state, setState] = useState<SaveState>({ chapterId, ready: false, isPending: false, isStale: false, error: null });

  const readRevision = useCallback(async () => {
    const response = await fetch(`/api/chapters/${encodeURIComponent(chapterId!)}/slide-definitions/layout`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok || typeof body.revision !== "string") throw new Error("Failed to load slide layout. Reload to try again.");
    return body.revision as string;
  }, [chapterId]);

  const loadBaseline = useCallback(async (token: number) => {
    // A standalone revision GET could bless an older cached slide list. Bracket
    // the actual cache refresh with revision reads and accept only a stable pair.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const before = await readRevision();
      await queryClient.refetchQueries({
        predicate: query => (query.queryKey[0] === "slide-definitions" || query.queryKey[0] === "slide-sections") && query.queryKey[1] === chapterId,
      }, { throwOnError: true });
      const after = await readRevision();
      if (token !== generation.current || currentChapter.current !== chapterId) throw new Error("Chapter changed while loading layout");
      if (before === after) {
        baseline.current = { chapterId: chapterId!, revision: after };
        setState({ chapterId, ready: true, isPending: false, isStale: false, error: null });
        return;
      }
    }
    throw new Error(STALE_LAYOUT_MESSAGE);
  }, [chapterId, queryClient, readRevision]);

  const reload = useCallback(async () => {
    if (!chapterId || busy.current) throw new Error("Layout is busy");
    const token = ++generation.current;
    busy.current = true;
    baseline.current = null;
    setState(previous => ({ ...previous, chapterId, ready: false, isPending: true }));
    try {
      await loadBaseline(token);
    } catch (error) {
      if (token === generation.current && currentChapter.current === chapterId) {
        setState(previous => ({ ...previous, ready: false, isPending: false, error: error instanceof Error ? error.message : "Failed to reload slide layout" }));
      }
      throw error;
    } finally {
      if (token === generation.current) busy.current = false;
    }
  }, [chapterId, loadBaseline]);

  useEffect(() => {
    busy.current = false;
    baseline.current = null;
    setState({ chapterId, ready: false, isPending: false, isStale: false, error: null });
    if (chapterId) void reload().catch(() => undefined);
    return () => { generation.current += 1; };
  }, [chapterId, reload]);

  const withImmediateLayoutWrite = useCallback(async <T,>(write: () => Promise<T>): Promise<T> => {
    if (!chapterId || busy.current) throw new Error("Layout is busy");
    const expected = baseline.current;
    const token = ++generation.current;
    busy.current = true;
    setState(previous => ({ ...previous, isPending: true }));
    try {
      const before = await readRevision();
      if (token !== generation.current || currentChapter.current !== chapterId) throw new Error("Chapter changed before writing layout");
      if (expected?.chapterId !== chapterId) throw new Error("Reload the slide layout before saving.");
      if (before !== expected.revision) {
        // Preserve the held baseline and the user's draft. The immediate
        // writer cannot safely proceed; the next Save still receives 409.
        setState(previous => ({ ...previous, error: STALE_LAYOUT_MESSAGE }));
        throw new Error(STALE_LAYOUT_MESSAGE);
      }
      const result = await write();
      const after = await readRevision().catch(() => null);
      if (token === generation.current && currentChapter.current === chapterId) {
        // Never bless a foreign change already visible before our write. The
        // unchanged baseline makes the next atomic Save reject that draft.
        if (expected?.chapterId === chapterId && before === expected.revision) {
          // Legacy immediate endpoints do not return a revision under their
          // lock. A foreign write between this pre-check and post-fetch can
          // still be absorbed, especially between our write and the post-fetch.
          // This narrow window needs server-side expectedRevision on those
          // writers to close; do not claim these three requests are atomic.
          baseline.current = after ? { chapterId, revision: after } : null;
          if (!after) setState(previous => ({ ...previous, ready: false, error: "Change saved, but revision refresh failed. Reload to see the latest layout." }));
        }
      }
      // A failed revision refresh must never make an already committed toggle
      // look like a failed write or roll its optimistic value back.
      return result;
    } finally {
      if (token === generation.current && currentChapter.current === chapterId) {
        busy.current = false;
        setState(previous => ({ ...previous, isPending: false }));
      }
    }
  }, [chapterId, readRevision]);

  const save = useCallback(async (changes: LayoutChange[], sections?: string[]) => {
    const expected = baseline.current;
    if (!chapterId || expected?.chapterId !== chapterId || busy.current || !state.ready || state.isStale) {
      throw new Error(state.isStale ? STALE_LAYOUT_MESSAGE : "Reload the slide layout before saving.");
    }
    const token = ++generation.current;
    busy.current = true;
    setState(previous => ({ ...previous, isPending: true, error: null }));
    let committed = false;
    try {
      const response = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/slide-definitions/layout`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedRevision: expected.revision, changes, ...(sections ? { sections } : {}) }),
      });
      const body = await response.json();
      if (token !== generation.current || currentChapter.current !== chapterId) throw new Error("Chapter changed while saving layout");
      if (response.status === 409 && body.code === "STALE_LAYOUT") {
        setState(previous => ({ ...previous, isStale: true, error: STALE_LAYOUT_MESSAGE }));
        throw new Error(STALE_LAYOUT_MESSAGE);
      }
      if (!response.ok) throw new Error(body.error || "Failed to save slide changes");
      committed = true;
      await loadBaseline(token);
    } catch (error) {
      const message = committed ? "Slide changes saved, but refresh failed. Reload to see the latest layout." : error instanceof Error ? error.message : "Failed to save slide changes";
      if (token === generation.current && currentChapter.current === chapterId) {
        if (committed) baseline.current = null;
        setState(previous => ({ ...previous, ...(committed ? { ready: false } : {}), error: message }));
      }
      throw new Error(message);
    } finally {
      if (token === generation.current && currentChapter.current === chapterId) {
        busy.current = false;
        setState(previous => ({ ...previous, isPending: false }));
      }
    }
  }, [chapterId, loadBaseline, state.ready, state.isStale]);

  const matchingChapter = state.chapterId === chapterId;
  return { ...state, ready: matchingChapter && state.ready, isPending: matchingChapter && state.isPending, save, reload, withImmediateLayoutWrite };
}
