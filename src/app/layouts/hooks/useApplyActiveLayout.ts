"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

// Wraps PATCH /api/chapters/[chapterId]/active-layout (MR-B) — the sole
// write path for Chapter.activeMasterLayoutId / activeLayoutSnapshot /
// activeLayoutAppliedAt. This hook is ONLY ever called from the explicit
// "Apply to all slides" confirm action in EditorLeftRail — editing and
// saving a MasterLayout's document never touches it (Hard Rule #8:
// publish is explicit, never automatic).

export type ApplyActiveLayoutInput = {
  masterLayoutId: string;
  expectedUpdatedAt: string;
  activateCustom?: true;
};

async function applyActiveLayout(
  chapterId: string,
  input: ApplyActiveLayoutInput,
): Promise<{ chapter: { id: string; activeMasterLayoutId: string | null } }> {
  const res = await fetch(`/api/chapters/${chapterId}/active-layout`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ...input, activateCustom: true }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}) as { error?: string });
    throw new Error(body.error ?? `Failed to apply layout (HTTP ${res.status})`);
  }
  return res.json();
}

export function useApplyActiveLayout(chapterId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ApplyActiveLayoutInput) => {
      if (!chapterId) {
        return Promise.reject(new Error("No chapter selected"));
      }
      return applyActiveLayout(chapterId, input);
    },
    onSuccess: async () => {
      if (chapterId) {
        // Refresh whatever screen shows "which layout is active" — the
        // /layouts badge (via useChapter) reads from this same cache key.
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["chapter", chapterId] }),
          queryClient.invalidateQueries({ queryKey: ["ppt-layout-option", chapterId] }),
        ]);
      }
    },
  });
}
