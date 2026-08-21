"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
  layouts: LayoutListEntry[];
  refresh: () => Promise<void>;

  // Document cache (full LayoutFull including the JSON doc).
  getCached: (id: string) => LayoutFull | undefined;
  ensureLoaded: (id: string) => Promise<LayoutFull>;

  // Mutators
  saveStatus: SaveStatus;
  saveDocument: (id: string, doc: MasterLayoutDocument) => Promise<void>;
  resetSaveStatus: () => void;

  createNew: (input: {
    name: string;
    templateKey?: TemplateKey;
    document?: MasterLayoutDocument;
  }) => Promise<LayoutFull>;
  // Folds a layout created via a different endpoint (e.g. the starter-theme
  // clone route) into the local list/cache — same local-update shape as
  // createNew, without issuing its own POST.
  addExisting: (layout: LayoutFull) => void;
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
  };
}

export function useLayoutLibrary(): LayoutLibrary {
  const [status, setStatus] = useState<LibraryStatus>({ kind: "loading" });
  const [layouts, setLayouts] = useState<LayoutListEntry[]>([]);
  const [docCache, setDocCache] = useState<Record<string, LayoutFull>>({});
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ kind: "idle" });

  const refresh = useCallback(async () => {
    try {
      const list = await listLayouts();
      // Auto-bootstrap removed — admins now start with an empty library
      // and click + New to build their first layout from a blank canvas.
      // (See layout-defaults.ts for the model.) The bootstrap endpoint
      // still exists for power users / seed scripts but isn't called
      // on first open anymore.
      setLayouts(list.layouts);
      setStatus({ kind: "ready" });
    } catch (err) {
      const msg = (err as ApiError)?.message ?? "Failed to load layouts";
      setStatus({ kind: "error", message: msg });
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const getCached = useCallback(
    (id: string): LayoutFull | undefined => docCache[id],
    [docCache],
  );

  const ensureLoaded = useCallback(
    async (id: string): Promise<LayoutFull> => {
      const cached = docCache[id];
      if (cached) return cached;
      const full = await getLayout(id);
      setDocCache((prev) => ({ ...prev, [id]: full }));
      return full;
    },
    [docCache],
  );

  const updateListEntry = useCallback((updated: LayoutFull) => {
    setLayouts((prev) => prev.map((l) => (l.id === updated.id ? toListEntry(updated) : l)));
    setDocCache((prev) => ({ ...prev, [updated.id]: updated }));
  }, []);

  // Prepend + cache a layout that was created via a different endpoint
  // (e.g. POST .../master-layout/from-starter-theme) — same local-update
  // shape as createNew below, minus the POST, so the empty-state gallery
  // doesn't need a full list re-fetch just to surface its new row.
  const addExisting = useCallback((layout: LayoutFull) => {
    setLayouts((prev) => [toListEntry(layout), ...prev]);
    setDocCache((prev) => ({ ...prev, [layout.id]: layout }));
  }, []);

  const saveDocument = useCallback(
    async (id: string, doc: MasterLayoutDocument) => {
      setSaveStatus({ kind: "saving" });
      const cached = docCache[id];
      try {
        const updated = await patchLayout(id, {
          document: doc,
          expectedUpdatedAt: cached?.updatedAt,
        });
        updateListEntry(updated);
        setSaveStatus({ kind: "saved" });
      } catch (err) {
        const e = err as ApiError;
        if (e?.code === "STALE" && e.current) {
          // Update cache with server's current timestamp and retry save
          updateListEntry(e.current);
          try {
            const retried = await patchLayout(id, {
              document: doc,
              expectedUpdatedAt: e.current.updatedAt,
            });
            updateListEntry(retried);
            setSaveStatus({ kind: "saved" });
            return;
          } catch {
            setSaveStatus({ kind: "stale", current: e.current });
          }
        } else {
          setSaveStatus({
            kind: "error",
            message: e?.message ?? "Save failed",
          });
        }
      }
    },
    [docCache, updateListEntry],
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
      const created = await createLayout({ ...input, document });
      // Prepend the new entry so it shows at the top of the list.
      setLayouts((prev) => [toListEntry(created), ...prev]);
      setDocCache((prev) => ({ ...prev, [created.id]: created }));
      return created;
    },
    [],
  );

  const rename = useCallback(
    async (id: string, name: string) => {
      const updated = await patchLayout(id, { name });
      updateListEntry(updated);
    },
    [updateListEntry],
  );

  const archive = useCallback(
    async (id: string) => {
      const updated = await deleteLayout(id);
      // Remove from active list (it's archived).
      setLayouts((prev) => prev.filter((l) => l.id !== id));
      setDocCache((prev) => {
        const { [id]: _gone, ...rest } = prev;
        void _gone;
        return rest;
      });
      void updated;
    },
    [],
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
    let archived = 0;
    let skipped = 0;
    const snapshot = [...layouts];
    for (const entry of snapshot) {
      try {
        await deleteLayout(entry.id);
        archived += 1;
      } catch {
        skipped += 1;
      }
    }
    setLayouts([]);
    setDocCache({});
    return { archived, skipped };
  }, [layouts]);

  // Reset a layout's document to the factory default for its templateKey.
  // Used when the factory itself has been improved (e.g. MR !110 fixed
  // weekly_presentation to be photo-left + named text fields, but rows
  // bootstrapped before that landed kept the old 4-body grid). Looks up
  // templateKey first from `document.templateKey` (set by post-MR-2b
  // factories), then falls back to parsing the layout's name.
  const resetToFactory = useCallback(
    async (id: string) => {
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
      });
      updateListEntry(updated);
      return updated;
    },
    [docCache, ensureLoaded, updateListEntry],
  );

  return useMemo(
    () => ({
      status,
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
