"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface LogoEntry {
  assetId: string;
  xIn: number;
  yIn: number;
  widthIn: number;
  opacity: number | null;
}

export interface ChapterThemeData {
  id: string;
  chapterId: string;
  /** Kept for PPT backward-compat sync; use logos[] for UI. */
  logoAssetId: string | null;
  logoXIn: number | null;
  logoYIn: number | null;
  logoWidthIn: number | null;
  logoOpacity: number | null;
  /** Deprecated — kept in DB for compat; use logos[] instead. */
  logo2AssetId: string | null;
  logo2XIn: number | null;
  logo2YIn: number | null;
  logo2WidthIn: number | null;
  logo2Opacity: number | null;
  /** Authoritative dynamic logo list for the brand panel UI. */
  logos: LogoEntry[];
  headerAssetId: string | null;
  headerHeightIn: number | null;
  headerEnabled: boolean;
  headerOpacity: number | null;
  footerAssetId: string | null;
  footerHeightIn: number | null;
  footerEnabled: boolean;
  footerOpacity: number | null;
  bgAssetId: string | null;
  bgFit: string | null;
  bgEnabled: boolean;
  bgOpacity: number | null;
  gradientEnabled: boolean;
  gradientColor: string | null;
  gradientOpacity: number | null;
  gradientDir: string | null;
  chapterNameEnabled: boolean;
  chapterName: string | null;
  chapterNameXIn: number | null;
  chapterNameYIn: number | null;
  chapterNameSizePt: number | null;
  chapterNameColor: string | null;
  accentLineEnabled: boolean;
  accentLineColor: string | null;
  accentLineThickIn: number | null;
  colorPrimary: string | null;
  colorSecondary: string | null;
  colorAccent: string | null;
  colorText: string | null;
  colorBackground: string | null;
  timerEnabled: boolean;
  timerSeconds: number | null;
  timerXIn: number | null;
  timerYIn: number | null;
  timerSizeIn: number | null;
  timerBgColor: string | null;
  timerTextColor: string | null;
  timerBorderRadius: number | null;
  timerShape: string | null;
  timerDirection: string | null;
  timerFontFamily: string | null;
  headerText: string | null;
  headerTextColor: string | null;
  headerTextSize: number | null;
  headerTextBold: boolean;
  headerTextItalic: boolean;
  headerTextXIn: number | null;
  headerTextYIn: number | null;
  footerText: string | null;
  footerTextColor: string | null;
  footerTextSize: number | null;
  footerTextBold: boolean;
  footerTextItalic: boolean;
  footerTextXIn: number | null;
  footerTextYIn: number | null;
}

export type ThemeSaveStatus = "idle" | "saving" | "saved" | "error";

export function useChapterTheme(chapterId: string | null) {
  const [theme, setTheme] = useState<ChapterThemeData | null>(null);
  const [loading, setLoading] = useState(false);
  const [saveStatus, setSaveStatus] = useState<ThemeSaveStatus>("idle");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!chapterId) return;
    setLoading(true);
    fetch(`/api/chapters/${chapterId}/theme`)
      .then((r) => r.json())
      .then((body: { data: ChapterThemeData | null }) => {
        setTheme(body.data);
      })
      .catch(() => {
        // Not fatal — theme stays null (no branding applied)
      })
      .finally(() => setLoading(false));
  }, [chapterId]);

  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const save = useCallback(
    async (data?: Partial<Omit<ChapterThemeData, "id" | "chapterId">>) => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      if (!chapterId) return;
      setSaveStatus("saving");
      try {
        const current = themeRef.current ?? {};
        const payload = data ? { ...current, ...data } : current;
        const res = await fetch(`/api/chapters/${chapterId}/theme`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error("Save failed");
        const body = (await res.json()) as { data: ChapterThemeData };
        setTheme(body.data);
        setSaveStatus("saved");
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => setSaveStatus("idle"), 2500);
      } catch {
        setSaveStatus("error");
      }
    },
    [chapterId],
  );

  const update = useCallback(
    (patch: Partial<Omit<ChapterThemeData, "id" | "chapterId">>) => {
      setTheme((prev) => {
        if (!prev && !chapterId) return prev;
        const base: ChapterThemeData = prev ?? {
          id: "",
          chapterId: chapterId!,
          logoAssetId: null,
          logoXIn: null,
          logoYIn: null,
          logoWidthIn: null,
          logoOpacity: null,
          logo2AssetId: null,
          logo2XIn: null,
          logo2YIn: null,
          logo2WidthIn: null,
          logo2Opacity: null,
          logos: [],
          headerAssetId: null,
          headerHeightIn: null,
          headerEnabled: false,
          headerOpacity: null,
          footerAssetId: null,
          footerHeightIn: null,
          footerEnabled: false,
          footerOpacity: null,
          bgAssetId: null,
          bgFit: null,
          bgEnabled: false,
          bgOpacity: null,
          gradientEnabled: false,
          gradientColor: null,
          gradientOpacity: null,
          gradientDir: null,
          chapterNameEnabled: false,
          chapterName: null,
          chapterNameXIn: null,
          chapterNameYIn: null,
          chapterNameSizePt: null,
          chapterNameColor: null,
          accentLineEnabled: false,
          accentLineColor: null,
          accentLineThickIn: null,
          colorPrimary: null,
          colorSecondary: null,
          colorAccent: null,
          colorText: null,
          colorBackground: null,
          timerEnabled: false,
          timerSeconds: null,
          timerXIn: null,
          timerYIn: null,
          timerSizeIn: null,
          timerBgColor: null,
          timerTextColor: null,
          timerBorderRadius: null,
          timerShape: null,
          timerDirection: null,
          timerFontFamily: null,
          headerText: null,
          headerTextColor: null,
          headerTextSize: null,
          headerTextBold: false,
          headerTextItalic: false,
          headerTextXIn: null,
          headerTextYIn: null,
          footerText: null,
          footerTextColor: null,
          footerTextSize: null,
          footerTextBold: false,
          footerTextItalic: false,
          footerTextXIn: null,
          footerTextYIn: null,
        };
        const next = { ...base, ...patch };
        themeRef.current = next;
        return next;
      });

      // Automatically persist to DB with 700ms debounce
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = setTimeout(() => {
        void save();
      }, 700);
    },
    [chapterId, save],
  );

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  return { theme, loading, saveStatus, update, save };
}
