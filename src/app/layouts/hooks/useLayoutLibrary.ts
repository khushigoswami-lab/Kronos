"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  bootstrapLayouts,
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
  rename: (id: string, name: string) => Promise<void>;
  archive: (id: string) => Promise<void>;
  duplicate: (id: string, newName: string) => Promise<LayoutFull>;
  resetToFactory: (id: string) => Promise<LayoutFull>;
  resetAllDefaultsToFactory: () => Promise<{ updated: number; skipped: number }>;
};

export function useLayoutLibrary(): LayoutLibrary {
  const [status, setStatus] = useState<LibraryStatus>({ kind: "loading" });
  const [layouts, setLayouts] = useState<LayoutListEntry[]>([]);
  const [docCache, setDocCache] = useState<Record<string, LayoutFull>>({});
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({ kind: "idle" });

  const refresh = useCallback(async () => {
    try {
      const list = await listLayouts();
      if (list.needsBootstrap) {
        // Empty chapter library — seed factory defaults so admins start with
        // real persisted content rather than an in-memory playground.
        const seeded = await bootstrapLayouts();
        setLayouts(seeded.layouts);
      } else {
        setLayouts(list.layouts);
      }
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
    setLayouts((prev) =>
      prev.map((l) =>
        l.id === updated.id
          ? {
              id: updated.id,
              chapterId: updated.chapterId,
              name: updated.name,
              description: updated.description,
              thumbnailUrl: updated.thumbnailUrl,
              schemaVersion: updated.schemaVersion,
              isArchived: updated.isArchived,
              createdAt: updated.createdAt,
              updatedAt: updated.updatedAt,
            }
          : l,
      ),
    );
    setDocCache((prev) => ({ ...prev, [updated.id]: updated }));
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
          setSaveStatus({ kind: "stale", current: e.current });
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
      const created = await createLayout(input);
      // Prepend the new entry so it shows at the top of the list.
      setLayouts((prev) => [
        {
          id: created.id,
          chapterId: created.chapterId,
          name: created.name,
          description: created.description,
          thumbnailUrl: created.thumbnailUrl,
          schemaVersion: created.schemaVersion,
          isArchived: created.isArchived,
          createdAt: created.createdAt,
          updatedAt: created.updatedAt,
        },
        ...prev,
      ]);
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
      return createNew({ name: newName, document: cached.document });
    },
    [docCache, ensureLoaded, createNew],
  );

  // Reset every default layout (parsed templateKey from name) back to the
  // current factory output. Custom layouts the admin created are skipped —
  // those names won't match the "Default — <templateKey>" pattern. Used
  // when a factory improvement (like MR !110) needs to retroactively land
  // on already-bootstrapped chapters without per-row hunting.
  const resetAllDefaultsToFactory = useCallback(async () => {
    let updated = 0;
    let skipped = 0;
    // Snapshot the list — `layouts` is reactive but we want a stable
    // pass over the current set.
    const snapshot = [...layouts];
    for (const entry of snapshot) {
      const tk = parseTemplateKeyFromName(entry.name);
      if (!tk) {
        skipped += 1;
        continue;
      }
      try {
        // Force-load doc so resetToFactory can read updatedAt for the lock.
        await ensureLoaded(entry.id);
        const fresh = defaultLayoutDocument(tk);
        const cached = docCache[entry.id];
        const result = await patchLayout(entry.id, {
          document: fresh,
          expectedUpdatedAt: cached?.updatedAt,
        });
        updateListEntry(result);
        updated += 1;
      } catch {
        skipped += 1;
      }
    }
    return { updated, skipped };
  }, [layouts, docCache, ensureLoaded, updateListEntry]);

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
      rename,
      archive,
      duplicate,
      resetToFactory,
      resetAllDefaultsToFactory,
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
      rename,
      archive,
      duplicate,
      resetToFactory,
      resetAllDefaultsToFactory,
    ],
  );
}
