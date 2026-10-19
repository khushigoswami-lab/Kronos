"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { SlideDefinition } from "./useSlideDefinitions";

export const STALE_LAYOUT_MESSAGE = "Slide Manager changed elsewhere. Reload to see the latest, then redo your change.";
type LayoutChange = { id: string; displayOrder: number; isEnabled?: boolean; section?: string };
export type LayoutSnapshot = {
  revision: string;
  definitions: { id: string; displayOrder: number; isEnabled: boolean; section: string }[];
  sections: { id: string; order: number; name: string }[];
};
type SaveState = { chapterId: string | null; layout: LayoutSnapshot | null; metadata?: SlideDefinition[]; ready: boolean; isPending: boolean; isStale: boolean; error: string | null };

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
  const [state, setState] = useState<SaveState>({ chapterId, layout: null, ready: false, isPending: false, isStale: false, error: null });

  const loadBaseline = useCallback(async (token: number, refreshMetadata = true, preserveBaseline = false) => {
    // Metadata (labels, content, numbering) has a separate read path. Its layout
    // fields are never a baseline: content hashes can return A -> B -> A.
    await queryClient.refetchQueries({
      // Mount already has a metadata observer. Do not supersede its read (or
      // a shared READY refresh) just to acquire the independent layout baseline.
      predicate: query => query.queryKey[0] === "slide-definitions" && query.queryKey[1] === chapterId &&
        (refreshMetadata || query.state.data === undefined || query.state.fetchStatus === "fetching"),
    }, { throwOnError: true, cancelRefetch: false });
    const response = await fetch(`/api/chapters/${encodeURIComponent(chapterId!)}/slide-definitions/layout`, { cache: "no-store" });
    const body = await response.json();
    if (!response.ok || typeof body.revision !== "string" || !Array.isArray(body.definitions) || !Array.isArray(body.sections)) {
      throw new Error("Failed to load slide layout. Reload to try again.");
    }
    if (token !== generation.current || currentChapter.current !== chapterId) throw new Error("Chapter changed while loading layout");
    // A concurrently created slide may be absent from the earlier metadata
    // response. Never enable Save with a partially rendered layout.
    const metadataKey = ["slide-definitions", chapterId, false, false];
    const readMetadata = () => queryClient.fetchQuery<{ data: { id: string }[] }>({
      queryKey: metadataKey,
      queryFn: async () => {
        const response = await fetch(`/api/chapters/${encodeURIComponent(chapterId!)}/slide-definitions?enabledOnly=false&includeArchived=false`);
        if (!response.ok) throw new Error("Failed to fetch slide definitions");
        return response.json();
      },
      staleTime: 0, retry: false,
    });
    let metadata = queryClient.getQueryData<{ data: { id: string }[] }>(metadataKey) ?? await readMetadata();
    for (let attempt = 0; ; attempt++) {
      if (Array.isArray(metadata?.data) && body.definitions.every((row: { id: string }) => metadata.data.some(slide => slide.id === row.id))) break;
      if (attempt === 2) throw new Error("Slide list changed while loading. Reload to see the latest layout.");
      metadata = await readMetadata();
    }
    if (token !== generation.current || currentChapter.current !== chapterId) throw new Error("Chapter changed while loading layout");
    if (!preserveBaseline) baseline.current = { chapterId: chapterId!, revision: body.revision };
    setState({ chapterId, layout: body, metadata: metadata.data as SlideDefinition[], ready: true, isPending: false, isStale: false, error: null });
    return body as LayoutSnapshot;
  }, [chapterId, queryClient]);

  const reload = useCallback(async (refreshMetadata = true) => {
    if (!chapterId || busy.current) throw new Error("Layout is busy");
    const token = ++generation.current;
    busy.current = true;
    baseline.current = null;
    setState(previous => ({ ...previous, chapterId, ready: false, isPending: true }));
    try {
      await loadBaseline(token, refreshMetadata);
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
    setState({ chapterId, layout: null, ready: false, isPending: false, isStale: false, error: null });
    if (chapterId) void reload(false).catch(() => undefined);
    return () => { generation.current += 1; };
  }, [chapterId, reload]);

  // Structural routes cannot revision-check a held draft. Normally pair fresh
  // layout data with a new revision; reversible archive/Undo can retain a draft
  // only by retaining its old revision too, so a later Save still checks it.
  const withStructuralLayoutWrite = useCallback(async <T,>(write: () => Promise<T>, preserveDraft = false, consume?: (snapshot: LayoutSnapshot) => void): Promise<T> => {
    if (!chapterId || busy.current) throw new Error("Layout is busy");
    const token = ++generation.current;
    busy.current = true;
    setState(previous => ({ ...previous, isPending: true }));
    let committed = false;
    try {
      const result = await write();
      committed = true;
      // Reversible archive/Undo may run over a held custom-slide draft. Keep
      // its revision: a fresh GET must never bless an unrelated foreign write.
      const snapshot = await loadBaseline(token, true, preserveDraft);
      if (token === generation.current && currentChapter.current === chapterId) consume?.(snapshot);
      return result;
    } catch (error) {
      if (token === generation.current && currentChapter.current === chapterId && committed) {
        baseline.current = null;
        setState(previous => ({ ...previous, ready: false, error: "Change saved, but refresh failed. Reload to see the latest layout." }));
      }
      throw error;
    } finally {
      if (token === generation.current && currentChapter.current === chapterId) {
        busy.current = false;
        setState(previous => ({ ...previous, isPending: false }));
      }
    }
  }, [chapterId, loadBaseline]);

  const toggle = useCallback(async (id: string, isEnabled: boolean) => {
    const expected = baseline.current;
    if (!chapterId || expected?.chapterId !== chapterId || busy.current || !state.ready || state.isStale) {
      throw new Error(state.isStale ? STALE_LAYOUT_MESSAGE : "Reload the slide layout before saving.");
    }
    const token = ++generation.current;
    busy.current = true;
    setState(previous => ({ ...previous, isPending: true, error: null }));
    try {
      const response = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/slide-definitions/layout`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedRevision: expected.revision, changes: [{ id, isEnabled }] }),
      });
      const body = await response.json();
      if (token !== generation.current || currentChapter.current !== chapterId) throw new Error("Chapter changed while saving layout");
      if (response.status === 409 && body.code === "STALE_LAYOUT") {
        setState(previous => ({ ...previous, isStale: true, error: STALE_LAYOUT_MESSAGE }));
        throw new Error(STALE_LAYOUT_MESSAGE);
      }
      if (!response.ok) throw new Error(body.error || "Failed to toggle slide");
      if (typeof body.revision !== "string") {
        baseline.current = null;
        setState(previous => ({ ...previous, ready: false, error: "Change saved, but revision missing. Reload to see the latest layout." }));
        return;
      }
      // Only the revision returned by our locked compare-and-write is safe:
      // a post-fetch could absorb a foreign write while a drag draft is held.
      baseline.current = { chapterId, revision: body.revision };
      setState(previous => ({ ...previous, layout: previous.layout ? {
        ...previous.layout, revision: body.revision,
        definitions: previous.layout.definitions.map(row => row.id === id ? { ...row, isEnabled } : row),
      } : null }));
    } catch (error) {
      if (token === generation.current && currentChapter.current === chapterId) {
        setState(previous => ({ ...previous, error: error instanceof Error ? error.message : "Failed to toggle slide" }));
      }
      throw error;
    } finally {
      if (token === generation.current && currentChapter.current === chapterId) {
        busy.current = false;
        setState(previous => ({ ...previous, isPending: false }));
      }
    }
  }, [chapterId, state.ready, state.isStale]);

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

  // Guarded section routes use this editor's held baseline, never a fresh GET.
  // A successful section write then uses the common paired snapshot loader.
  const getHeldRevision = useCallback(() => {
    const held = baseline.current;
    if (!chapterId || currentChapter.current !== chapterId || held?.chapterId !== chapterId || busy.current || !state.ready || state.isStale) {
      throw new Error(state.isStale ? STALE_LAYOUT_MESSAGE : "Reload the slide layout before saving.");
    }
    return held.revision;
  }, [chapterId, state.ready, state.isStale]);

  // Capture the editor generation before the request starts. Both callbacks
  // and the page continuation must remain bound to that same operation.
  const withSectionLayoutWrite = useCallback(async (
    write: (expectedRevision: string) => Promise<unknown>,
    onSuccess: () => void,
    onError: (error: unknown) => void,
  ): Promise<{ isCurrent: () => boolean } | null> => {
    const expectedRevision = getHeldRevision();
    const token = ++generation.current;
    const isCurrent = () => token === generation.current && currentChapter.current === chapterId;
    busy.current = true;
    setState(previous => ({ ...previous, isPending: true, error: null }));
    let committed = false;
    try {
      await write(expectedRevision);
      if (!isCurrent()) return null;
      committed = true;
      // The mutation receipt describes an earlier instant. Displayed layout
      // fields AND the new baseline come only from the same layout GET as Reload.
      await loadBaseline(token);
      if (!isCurrent()) return null;
      onSuccess();
      return { isCurrent };
    } catch (error) {
      if (!isCurrent()) return null;
      if (committed) {
        baseline.current = null;
        setState(previous => ({ ...previous, ready: false, error: "Change saved, but refresh failed. Reload to see the latest layout." }));
      }
      onError(error);
      throw error;
    } finally {
      if (isCurrent()) {
        busy.current = false;
        setState(previous => ({ ...previous, isPending: false }));
      }
    }
  }, [chapterId, getHeldRevision, loadBaseline]);

  const matchingChapter = state.chapterId === chapterId;
  return { ...state, layout: matchingChapter ? state.layout : null, ready: matchingChapter && state.ready, isPending: matchingChapter && state.isPending, save, reload, toggle, withStructuralLayoutWrite, getHeldRevision, withSectionLayoutWrite };
}
