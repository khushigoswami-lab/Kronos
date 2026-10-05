"use client";

import { useQuery } from "@tanstack/react-query";
import type { ThemePresetSummary } from "@/lib/ppt/theme-presets-types";

export function themePresetsQueryKey(chapterId: string | null | undefined) {
  return ["theme-presets", chapterId] as const;
}

/**
 * The theme-preset routes answer either with the payload itself or wrapped as
 * `{ data: payload }` (like most routes in this app); accept both.
 */
export function unwrapApiData<T>(body: unknown): T {
  if (body && typeof body === "object" && !Array.isArray(body) && "data" in body) {
    return (body as { data: T }).data;
  }
  return body as T;
}

export async function fetchThemePresets(chapterId: string): Promise<ThemePresetSummary[]> {
  const res = await fetch(`/api/chapters/${chapterId}/theme-presets`);
  if (!res.ok) throw new Error("Failed to load themes");
  const list = unwrapApiData<ThemePresetSummary[] | null>(await res.json());
  return Array.isArray(list) ? list : [];
}

/** Named themes of a chapter (the API lists the active one first). */
export function useThemePresets(chapterId: string | null | undefined) {
  const query = useQuery({
    queryKey: themePresetsQueryKey(chapterId),
    enabled: Boolean(chapterId),
    queryFn: () => fetchThemePresets(chapterId as string),
  });

  const presets = query.data ?? [];
  const activePreset = presets.find((preset) => preset.isActive) ?? null;

  return {
    presets,
    activePreset,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
