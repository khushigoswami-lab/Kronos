"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { ChapterThemeBrand } from "@/lib/ppt/chapter-theme-schema";
import type {
  CreateThemePresetBody,
  ThemePresetDetail,
  ThemePresetSummary,
  UpdateThemePresetBody,
} from "@/lib/ppt/theme-presets-types";
import { themePresetsQueryKey, unwrapApiData, useThemePresets } from "@/hooks/useThemePresets";
import { emptyChapterTheme, type ChapterThemeData, type ThemeSaveStatus } from "./useChapterTheme";

/** Select value for "the chapter's current theme" when no named theme is active (or none exists yet). */
export const ROW_THEME_ID = "chapter-theme";

const AUTOSAVE_MS = 700;

export type ThemeNotice = { kind: "error" | "info"; text: string };

type ThemePatch = Partial<Omit<ChapterThemeData, "id" | "chapterId">>;

function detailToTheme(detail: ThemePresetDetail, chapterId: string): ChapterThemeData {
  const brand = (detail.brand ?? {}) as Partial<ChapterThemeData>;
  const defined = Object.fromEntries(Object.entries(brand).filter(([, value]) => value !== undefined));
  return {
    ...emptyChapterTheme(chapterId),
    ...defined,
    id: detail.id,
    chapterId,
    logos: Array.isArray(brand.logos) ? brand.logos : [],
  };
}

/** The form shape back to a preset `brand` (the PUT /theme body shape; the API ignores unknown keys). */
function themeToBrand(theme: ChapterThemeData): ChapterThemeBrand {
  const brand: Record<string, unknown> = { ...theme };
  delete brand.id;
  delete brand.chapterId;
  return brand as unknown as ChapterThemeBrand;
}

async function apiError(res: Response): Promise<string | null> {
  try {
    const body = (await res.json()) as { error?: unknown };
    return typeof body.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

interface Options {
  chapterId: string | null;
  /** Saves a waiting edit of the active theme (PUT /theme) before the theme being edited changes. */
  flushActive?: () => Promise<void> | void;
  /** Re-reads the active theme after the chapter switched to another one. */
  reloadActive?: () => Promise<void> | void;
}

/**
 * Named themes for the Theme tab: which one is being edited, its working copy (for a
 * non-active theme), autosave to that theme, and activate / create / rename / delete.
 * The ACTIVE theme keeps being edited through `useChapterTheme` (PUT /theme), as before.
 */
export function useThemePresetEditor({ chapterId, flushActive, reloadActive }: Options) {
  const queryClient = useQueryClient();
  const { presets, activePreset, isLoading: loadingPresets } = useThemePresets(chapterId);

  const [selectedPick, setSelectedPick] = useState<string | null>(null);
  const [draft, setDraft] = useState<ChapterThemeData | null>(null);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [draftStatus, setDraftStatus] = useState<ThemeSaveStatus>("idle");
  const [notice, setNotice] = useState<ThemeNotice | null>(null);
  const [busy, setBusy] = useState(false);

  const draftRef = useRef<ChapterThemeData | null>(null);
  const draftIdRef = useRef<string | null>(null);
  const updatedAtRef = useRef<string | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const loadSeqRef = useRef(0);

  const effectiveId =
    selectedPick !== null && (selectedPick === ROW_THEME_ID || presets.some((p) => p.id === selectedPick))
      ? selectedPick
      : (activePreset?.id ?? ROW_THEME_ID);
  const selected: ThemePresetSummary | null = presets.find((p) => p.id === effectiveId) ?? null;
  const isEditingActive = selected === null || selected.isActive;

  const refreshList = useCallback(
    () => queryClient.invalidateQueries({ queryKey: themePresetsQueryKey(chapterId) }),
    [chapterId, queryClient],
  );

  const applyDetail = useCallback(
    (detail: ThemePresetDetail) => {
      if (!chapterId) return;
      const next = detailToTheme(detail, chapterId);
      draftRef.current = next;
      draftIdRef.current = detail.id;
      updatedAtRef.current = detail.updatedAt;
      setDraft(next);
      setDraftId(detail.id);
    },
    [chapterId],
  );

  const clearDraft = useCallback(() => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    loadSeqRef.current += 1;
    draftRef.current = null;
    draftIdRef.current = null;
    updatedAtRef.current = null;
    setDraft(null);
    setDraftId(null);
    setLoadingDraft(false);
    setDraftStatus("idle");
  }, []);

  const loadDraft = useCallback(
    async (id: string) => {
      if (!chapterId) return;
      const seq = ++loadSeqRef.current;
      setLoadingDraft(true);
      try {
        const res = await fetch(`/api/chapters/${chapterId}/theme-presets/${id}`);
        if (!res.ok) throw new Error("Load failed");
        const detail = unwrapApiData<ThemePresetDetail>(await res.json());
        if (seq !== loadSeqRef.current) return;
        applyDetail(detail);
      } catch {
        if (seq !== loadSeqRef.current) return;
        setNotice({ kind: "error", text: "Could not load that theme." });
      } finally {
        if (seq === loadSeqRef.current) setLoadingDraft(false);
      }
    },
    [applyDetail, chapterId],
  );

  const doSaveDraft = useCallback(
    async (data?: ThemePatch) => {
      const id = draftIdRef.current;
      const base = draftRef.current;
      if (!chapterId || !id || !base) return;
      const next = data ? { ...base, ...data } : base;
      if (data) {
        draftRef.current = next;
        setDraft(next);
      }
      setDraftStatus("saving");
      try {
        const body: UpdateThemePresetBody = {
          brand: themeToBrand(next),
          expectedUpdatedAt: updatedAtRef.current ?? "",
        };
        const res = await fetch(`/api/chapters/${chapterId}/theme-presets/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (res.status === 409) {
          setNotice({
            kind: "error",
            text: "This theme was changed somewhere else. Loaded the latest version; please make your edit again.",
          });
          setDraftStatus("idle");
          await loadDraft(id);
          void refreshList();
          return;
        }
        if (!res.ok) throw new Error("Save failed");
        const detail = unwrapApiData<ThemePresetDetail>(await res.json());
        if (draftIdRef.current === id) updatedAtRef.current = detail.updatedAt;
        setDraftStatus("saved");
        if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
        statusTimerRef.current = setTimeout(() => setDraftStatus("idle"), 2500);
        void refreshList();
      } catch {
        setDraftStatus("error");
      }
    },
    [chapterId, loadDraft, refreshList],
  );

  /** Saves the working copy now. Saves run one after another so each one sees the newest `updatedAt`. */
  const saveDraft = useCallback(
    (data?: ThemePatch) => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      const run = saveQueueRef.current.then(() => doSaveDraft(data));
      saveQueueRef.current = run.catch(() => undefined);
      return run;
    },
    [doSaveDraft],
  );

  const flushDraft = useCallback(async () => {
    if (autosaveTimerRef.current) await saveDraft();
    else await saveQueueRef.current;
  }, [saveDraft]);

  const updateDraft = useCallback(
    (patch: ThemePatch) => {
      const base = draftRef.current;
      if (!base) return;
      const next = { ...base, ...patch };
      draftRef.current = next;
      setDraft(next);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = setTimeout(() => {
        autosaveTimerRef.current = null;
        void saveDraft();
      }, AUTOSAVE_MS);
    },
    [saveDraft],
  );

  /** Saves everything that is waiting (the preset being edited and the active theme). */
  const flushAll = useCallback(async () => {
    await flushDraft();
    await flushActive?.();
  }, [flushActive, flushDraft]);

  const select = useCallback(
    async (id: string) => {
      if (id === effectiveId) return;
      setNotice(null);
      await flushAll();
      clearDraft();
      setSelectedPick(id);
      const target = presets.find((p) => p.id === id);
      if (target && !target.isActive) await loadDraft(id);
    },
    [clearDraft, effectiveId, flushAll, loadDraft, presets],
  );

  const create = useCallback(
    async (rawName: string): Promise<boolean> => {
      const name = rawName.trim();
      if (!chapterId || !name) return false;
      setNotice(null);
      setBusy(true);
      try {
        await flushAll();
        const body: CreateThemePresetBody =
          !isEditingActive && selected ? { name, fromPresetId: selected.id } : { name };
        const res = await fetch(`/api/chapters/${chapterId}/theme-presets`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (res.status === 409) {
          setNotice({ kind: "error", text: `A theme named "${name}" already exists. Pick another name.` });
          return false;
        }
        if (!res.ok) {
          setNotice({ kind: "error", text: (await apiError(res)) ?? "Could not create the theme." });
          return false;
        }
        const detail = unwrapApiData<ThemePresetDetail>(await res.json());
        clearDraft();
        setSelectedPick(detail.id);
        if (detail.brand) applyDetail(detail);
        else await loadDraft(detail.id);
        await refreshList();
        return true;
      } catch {
        setNotice({ kind: "error", text: "Could not create the theme." });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [applyDetail, chapterId, clearDraft, flushAll, isEditingActive, loadDraft, refreshList, selected],
  );

  const rename = useCallback(
    async (rawName: string): Promise<boolean> => {
      const name = rawName.trim();
      if (!chapterId || !selected || !name) return false;
      setNotice(null);
      setBusy(true);
      try {
        await flushDraft();
        // The list's updatedAt can be stale (e.g. the active theme is written through by PUT /theme).
        const fresh = await fetch(`/api/chapters/${chapterId}/theme-presets/${selected.id}`);
        if (!fresh.ok) throw new Error("Load failed");
        const current = unwrapApiData<ThemePresetDetail>(await fresh.json());
        const body: UpdateThemePresetBody = { name, expectedUpdatedAt: current.updatedAt };
        const res = await fetch(`/api/chapters/${chapterId}/theme-presets/${selected.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (res.status === 409) {
          setNotice({
            kind: "error",
            text: "Could not rename: that name is already used, or the theme was changed somewhere else.",
          });
          void refreshList();
          return false;
        }
        if (!res.ok) throw new Error("Rename failed");
        const detail = unwrapApiData<ThemePresetDetail>(await res.json());
        if (draftIdRef.current === selected.id) updatedAtRef.current = detail.updatedAt;
        await refreshList();
        return true;
      } catch {
        setNotice({ kind: "error", text: "Could not rename the theme." });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [chapterId, flushDraft, refreshList, selected],
  );

  const activate = useCallback(async (): Promise<boolean> => {
    if (!chapterId || !selected || selected.isActive) return false;
    setNotice(null);
    setBusy(true);
    try {
      // Edits still waiting for their autosave must land on the theme they were made in.
      await flushAll();
      const res = await fetch(`/api/chapters/${chapterId}/theme-presets/${selected.id}/activate`, {
        method: "POST",
      });
      if (!res.ok) {
        setNotice({ kind: "error", text: (await apiError(res)) ?? "Could not switch themes." });
        return false;
      }
      clearDraft();
      setSelectedPick(null);
      await Promise.all([refreshList(), reloadActive?.()]);
      setNotice({ kind: "info", text: `Switched to ${selected.name}. New decks will use it.` });
      return true;
    } catch {
      setNotice({ kind: "error", text: "Could not switch themes." });
      return false;
    } finally {
      setBusy(false);
    }
  }, [chapterId, clearDraft, flushAll, refreshList, reloadActive, selected]);

  const remove = useCallback(async (): Promise<boolean> => {
    if (!chapterId || !selected || selected.isActive) return false;
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/chapters/${chapterId}/theme-presets/${selected.id}`, { method: "DELETE" });
      if (res.status === 409) {
        setNotice({ kind: "error", text: "The active theme cannot be deleted. Switch to another theme first." });
        return false;
      }
      if (!res.ok) throw new Error("Delete failed");
      clearDraft();
      setSelectedPick(null);
      await refreshList();
      return true;
    } catch {
      setNotice({ kind: "error", text: "Could not delete the theme." });
      return false;
    } finally {
      setBusy(false);
    }
  }, [chapterId, clearDraft, refreshList, selected]);

  // Closing the Theme tab must not drop an edit that is still waiting for its autosave.
  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) void saveDraft();
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, [saveDraft]);

  return {
    presets,
    loadingPresets,
    activePreset,
    selectedId: effectiveId,
    selected,
    /** True for the active theme and for "Current theme" (no presets): edited through PUT /theme. */
    isEditingActive,
    /** Working copy of the selected non-active theme; null while it loads or when the active theme is edited. */
    draft: !isEditingActive && draftId === effectiveId ? draft : null,
    loadingDraft,
    draftStatus,
    notice,
    dismissNotice: () => setNotice(null),
    /** Loads the selected non-active theme again (after a failed load). */
    retryLoad: () => {
      if (selected && !selected.isActive) void loadDraft(selected.id);
    },
    busy,
    select,
    updateDraft,
    saveDraft,
    create,
    rename,
    activate,
    remove,
  };
}
