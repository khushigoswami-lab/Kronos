"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createLayout,
  deleteLayout,
  getLayout,
  listLayouts,
  patchLayout,
  type ApiError,
  type LayoutFull,
  type LayoutListEntry,
} from "../lib/api-client";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";
import { nextDuplicateLayoutName } from "../lib/duplicate-layout-name";
import { parseTemplateKeyFromName } from "../lib/template-key-parse";

// useLayoutLibrary — one-stop hook the editor calls to manage the chapter's
// MasterLayout library. Handles list fetch + bootstrap on first open + the
// per-active-layout document fetch (lazy, cached). Mutators (save, create,
// rename, archive, duplicate) refresh the list locally without a full re-fetch.
//
// The active layout's `document` is fetched on demand the first time the
// admin selects it; subsequent selections hit the in-memory cache. Save
// updates the cache on success.

export type LibraryStatus =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "error"; message: string };

export type SaveStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string }
  | { kind: "stale"; current: LayoutFull };

export type LayoutLibrary = {
  status: LibraryStatus;
  // The actor/chapter scope that supplied the current list. Consumers must
  // not act on a ready list from the previous scope during a chapter switch.
  loadedScope: string | null;
  layouts: LayoutListEntry[];
  refresh: () => Promise<void>;

  // Document cache (full LayoutFull including the JSON doc).
  getCached: (id: string) => LayoutFull | undefined;
  ensureLoaded: (id: string) => Promise<LayoutFull>;

  // Mutators
  saveStatus: SaveStatus;
  saveDocument: (id: string, doc: MasterLayoutDocument) => Promise<LayoutFull>;
  resetSaveStatus: () => void;

  createNew: (input: {
    name: string;
    templateKey?: TemplateKey;
    document?: MasterLayoutDocument;
  }) => Promise<LayoutFull>;
  // Folds a layout created via a different endpoint (e.g. the starter-theme
  // clone route) into the local list/cache — same local-update shape as
  // createNew, without issuing its own POST.
  addExisting: (layout: LayoutFull) => boolean;
  rename: (id: string, name: string) => Promise<void>;
  archive: (id: string) => Promise<void>;
  duplicate: (id: string, newName: string) => Promise<LayoutFull>;
  resetToFactory: (id: string) => Promise<LayoutFull>;
  clearAllLayouts: () => Promise<{ archived: number; skipped: number }>;
};

// Shared shape between createNew/addExisting (prepend to the list + seed
// the doc cache) and updateListEntry (replace in place) — both just need
// the LayoutListEntry projection of a LayoutFull.
function toListEntry(layout: LayoutFull): LayoutListEntry {
  const documentTemplateKey = layout.document.templateKey;
  const templateKey = layout.templateKey ??
    (documentTemplateKey && (TEMPLATE_KEYS as readonly string[]).includes(documentTemplateKey)
      ? (documentTemplateKey as TemplateKey)
      : null);
  return {
    id: layout.id,
    chapterId: layout.chapterId,
    name: layout.name,
    description: layout.description,
    thumbnailUrl: layout.thumbnailUrl,
    schemaVersion: layout.schemaVersion,
    isArchived: layout.isArchived,
    createdAt: layout.createdAt,
    updatedAt: layout.updatedAt,
    templateKey,
  };
}

function contextChangedError(): Error {
  const error = new Error("The selected chapter changed while this request was running");
  error.name = "AbortError";
  return error;
}

export function useLayoutLibrary(chapterId?: string | null, actorScope?: string): LayoutLibrary {
  const [status, setStatus] = useState<LibraryStatus>({ kind: "loading" });
  const [loadedScope, setLoadedScope] = useState<string | null>(null);
  const [layouts, setLayouts] = useState<LayoutListEntry[]>([]);
  const [docCache, setDocCache] = useState<Record<string, LayoutFull>>({});
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ kind: "idle" });
  const inFlightRef = useRef<Map<string, Promise<LayoutFull>>>(new Map());
  const readAbortControllersRef = useRef<Set<AbortController>>(new Set());
  const currentScope = actorScope ?? `chapter:${chapterId ?? "none"}`;
  const activeScopeRef = useRef(currentScope);
  activeScopeRef.current = currentScope;

  useEffect(() => {
    for (const controller of readAbortControllersRef.current) controller.abort();
    readAbortControllersRef.current.clear();
    inFlightRef.current.clear();
    setLoadedScope(null);
    setLayouts([]);
    setDocCache({});
    setSaveStatus({ kind: "idle" });
  }, [currentScope]);

  const refresh = useCallback(async () => {
    if (!chapterId) {
      setLoadedScope(null);
      setLayouts([]);
      setStatus({ kind: "error", message: "Select a chapter to manage layouts" });
      return;
    }
    const requestScope = currentScope;
    setLoadedScope(null);
    setStatus({ kind: "loading" });
    const controller = new AbortController();
    readAbortControllersRef.current.add(controller);
    try {
      const list = await listLayouts(chapterId, { signal: controller.signal });
      if (activeScopeRef.current !== requestScope) return;
      setLayouts(list.layouts);
      setLoadedScope(requestScope);
      setStatus({ kind: "ready" });
    } catch (err) {
      if (activeScopeRef.current !== requestScope) return;
      if ((err as Error)?.name === "AbortError") return;
      setLoadedScope(null);
      const msg = (err as ApiError)?.message ?? "Failed to load layouts";
      setStatus({ kind: "error", message: msg });
    } finally {
      readAbortControllersRef.current.delete(controller);
    }
  }, [chapterId, currentScope]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const getCached = useCallback(
    (id: string): LayoutFull | undefined => docCache[id],
    [docCache],
  );

  const ensureLoaded = useCallback(
    async (id: string): Promise<LayoutFull> => {
      if (!chapterId) throw new Error("Select a chapter to manage layouts");
      const cached = docCache[id];
      if (cached) return cached;
      const requestScope = currentScope;
      const inFlightKey = `${requestScope}:${id}`;
      if (inFlightRef.current.has(inFlightKey)) {
        return inFlightRef.current.get(inFlightKey)!;
      }
      const promise = (async () => {
        const controller = new AbortController();
        readAbortControllersRef.current.add(controller);
        try {
          const full = await getLayout(id, chapterId, { signal: controller.signal });
          if (activeScopeRef.current === requestScope) {
            setDocCache((prev) => ({ ...prev, [id]: full }));
            return full;
          }
          throw contextChangedError();
        } finally {
          readAbortControllersRef.current.delete(controller);
          inFlightRef.current.delete(inFlightKey);
        }
      })();
      inFlightRef.current.set(inFlightKey, promise);
      return promise;
    },
    [chapterId, currentScope, docCache],
  );

  const updateListEntry = useCallback((updated: LayoutFull) => {
    setLayouts((prev) => prev.map((l) => (l.id === updated.id ? toListEntry(updated) : l)));
    setDocCache((prev) => ({ ...prev, [updated.id]: updated }));
  }, []);

  const addExisting = useCallback((layout: LayoutFull): boolean => {
    if (activeScopeRef.current !== currentScope || !chapterId || layout.chapterId !== chapterId) {
      return false;
    }
    setLayouts((prev) => [toListEntry(layout), ...prev]);
    setDocCache((prev) => ({ ...prev, [layout.id]: layout }));
    return true;
  }, [chapterId, currentScope]);

  const saveDocument = useCallback(
    async (id: string, doc: MasterLayoutDocument): Promise<LayoutFull> => {
      if (!chapterId) throw new Error("Select a chapter to manage layouts");
      const requestScope = currentScope;
      setSaveStatus({ kind: "saving" });
      const cached = docCache[id];
      let updated: LayoutFull;
      try {
        updated = await patchLayout(id, {
          document: doc,
          expectedUpdatedAt: cached?.updatedAt,
        }, chapterId);
      } catch (err) {
        if (activeScopeRef.current !== requestScope) throw contextChangedError();
        const e = err as ApiError;
        if (e?.code === "STALE" && e.current) {
          updateListEntry(e.current);
          setSaveStatus({ kind: "stale", current: e.current });
        } else {
          setSaveStatus({
            kind: "error",
            message: e?.message ?? "Save failed",
          });
        }
        throw err;
      }
      if (activeScopeRef.current !== requestScope) throw contextChangedError();
      updateListEntry(updated);
      setSaveStatus({ kind: "saved" });
      return updated;
    },
    [chapterId, currentScope, docCache, updateListEntry],
  );

  const resetSaveStatus = useCallback(() => {
    setSaveStatus({ kind: "idle" });
  }, []);

  const createNew = useCallback(
    async (input: {
      name: string;
      templateKey?: TemplateKey;
      document?: MasterLayoutDocument;
    }) => {
      let document: MasterLayoutDocument;
      if (input.document) {
        document = JSON.parse(JSON.stringify(input.document));
        // Assign fresh unique IDs to all slots and elements to prevent ID collisions
        document.slots = (document.slots || []).map((s) => ({
          ...s,
          id: `slot-${s.name || s.kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        }));
        document.elements = (document.elements || []).map((e) => ({
          ...e,
          id: `el-${e.type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        }));
      } else {
        document = defaultLayoutDocument(input.templateKey);
      }
      if (!chapterId) throw new Error("Select a chapter to manage layouts");
      const requestScope = currentScope;
      const created = await createLayout({ ...input, document }, chapterId);
      if (activeScopeRef.current !== requestScope) throw contextChangedError();
      // Prepend the new entry so it shows at the top of the list.
      setLayouts((prev) => [toListEntry(created), ...prev]);
      setDocCache((prev) => ({ ...prev, [created.id]: created }));
      return created;
    },
    [chapterId, currentScope],
  );

  const rename = useCallback(
    async (id: string, name: string) => {
      if (!chapterId) throw new Error("Select a chapter to manage layouts");
      const requestScope = currentScope;
      const updated = await patchLayout(id, { name }, chapterId);
      if (activeScopeRef.current !== requestScope) throw contextChangedError();
      updateListEntry(updated);
    },
    [chapterId, currentScope, updateListEntry],
  );

  const archive = useCallback(
    async (id: string) => {
      if (!chapterId) throw new Error("Select a chapter to manage layouts");
      const requestScope = currentScope;
      const updated = await deleteLayout(id, chapterId);
      if (activeScopeRef.current !== requestScope) throw contextChangedError();
      // Remove from active list (it's archived).
      setLayouts((prev) => prev.filter((l) => l.id !== id));
      setDocCache((prev) => {
        const { [id]: _gone, ...rest } = prev;
        void _gone;
        return rest;
      });
      void updated;
    },
    [chapterId, currentScope],
  );

  const duplicate = useCallback(
    async (id: string, newName: string) => {
      const cached = docCache[id] ?? (await ensureLoaded(id));
      const existingNames = layouts.map((layout) => layout.name);
      const requestedName = newName.trim();
      const firstName =
        requestedName && !existingNames.includes(requestedName)
          ? requestedName
          : nextDuplicateLayoutName(existingNames, cached.name);

      try {
        return await createNew({ name: firstName, document: cached.document });
      } catch (err) {
        const e = err as ApiError;
        if (e?.status !== 409 && e?.code !== "DUPLICATE") throw err;

        const retryName = nextDuplicateLayoutName(
          [...existingNames, firstName],
          cached.name,
        );
        return createNew({ name: retryName, document: cached.document });
      }
    },
    [docCache, ensureLoaded, createNew, layouts],
  );

  // Archive every active layout in the chapter library — clears the
  // slate so the admin can build their own slide masters from scratch.
  // Counts how many were archived; any errors are silent skips. The
  // local list shrinks to empty on success.
  const clearAllLayouts = useCallback(async () => {
    if (!chapterId) throw new Error("Select a chapter to manage layouts");
    const requestScope = currentScope;
    let archived = 0;
    let skipped = 0;
    const snapshot = [...layouts];
    for (const entry of snapshot) {
      try {
        if (activeScopeRef.current !== requestScope) throw contextChangedError();
        await deleteLayout(entry.id, chapterId);
        if (activeScopeRef.current !== requestScope) throw contextChangedError();
        archived += 1;
      } catch {
        skipped += 1;
      }
    }
    if (activeScopeRef.current !== requestScope) throw contextChangedError();
    setLayouts([]);
    setDocCache({});
    return { archived, skipped };
  }, [chapterId, currentScope, layouts]);

  // Reset a layout's document to the factory default for its templateKey.
  // Used when the factory itself has been improved (e.g. MR !110 fixed
  // weekly_presentation to be photo-left + named text fields, but rows
  // bootstrapped before that landed kept the old 4-body grid). Looks up
  // templateKey first from `document.templateKey` (set by post-MR-2b
  // factories), then falls back to parsing the layout's name.
  const resetToFactory = useCallback(
    async (id: string) => {
      if (!chapterId) throw new Error("Select a chapter to manage layouts");
      const requestScope = currentScope;
      const cached = docCache[id] ?? (await ensureLoaded(id));
      const tkFromDoc = cached.document.templateKey;
      const tkFromName = parseTemplateKeyFromName(cached.name);
      const tk = (tkFromDoc ?? tkFromName) as TemplateKey | undefined;
      if (!tk || !(TEMPLATE_KEYS as readonly string[]).includes(tk)) {
        throw {
          status: 400,
          message:
            "Cannot reset — layout's slide type is unknown. Rename it to 'Default — <type>' or duplicate from a known layout.",
          code: "OTHER",
        } as ApiError;
      }
      const fresh = defaultLayoutDocument(tk);
      const updated = await patchLayout(id, {
        document: fresh,
        expectedUpdatedAt: cached.updatedAt,
      }, chapterId);
      if (activeScopeRef.current !== requestScope) throw contextChangedError();
      updateListEntry(updated);
      return updated;
    },
    [chapterId, currentScope, docCache, ensureLoaded, updateListEntry],
  );

  return useMemo(
    () => ({
      status,
      loadedScope,
      layouts,
      refresh,
      getCached,
      ensureLoaded,
      saveStatus,
      saveDocument,
      resetSaveStatus,
      createNew,
      addExisting,
      rename,
      archive,
      duplicate,
      resetToFactory,
      clearAllLayouts,
    }),
    [
      status,
      loadedScope,
      layouts,
      refresh,
      getCached,
      ensureLoaded,
      saveStatus,
      saveDocument,
      resetSaveStatus,
      createNew,
      addExisting,
      rename,
      archive,
      duplicate,
      resetToFactory,
      clearAllLayouts,
    ],
  );
}
