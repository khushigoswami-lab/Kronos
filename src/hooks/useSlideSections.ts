"use client";

import { useQuery, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { STALE_LAYOUT_MESSAGE, useSlideLayoutSave } from "./useSlideLayoutSave";

interface SlideSectionsResponse {
  sections: string[];
}

type LayoutRevisionAdapter = Pick<ReturnType<typeof useSlideLayoutSave>, "withSectionLayoutWrite">;

export function useSlideSections(chapterId: string | null | undefined, layout: LayoutRevisionAdapter) {
  const readMutationResponse = async (res: Response, fallback: string) => {
    const body = await res.json();
    if (res.status === 409 && body.code === "STALE_LAYOUT") throw new Error(STALE_LAYOUT_MESSAGE);
    if (!res.ok) throw new Error(body.error || fallback);
    return body;
  };

  const queryKey = ["slide-sections", chapterId];
  // Keep completion handling inside the operation captured by mutationFn;
  // React Query may replace observer callbacks after a chapter switch.
  const mutateSection = (method: string, payload: object, success: string, fallback: string) =>
    layout.withSectionLayoutWrite(async expectedRevision => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/slide-sections`, {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, expectedRevision }),
      });
      return readMutationResponse(res, fallback);
    }, () => toast.success(success), error => toast.error(error instanceof Error ? error.message : fallback));

  const { data, isLoading, error } = useQuery<SlideSectionsResponse>({
    queryKey,
    queryFn: async () => {
      if (!chapterId) return { sections: [] };
      const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/slide-sections`);
      if (!res.ok) {
        throw new Error("Failed to fetch slide sections");
      }
      return res.json();
    },
    enabled: Boolean(chapterId),
    staleTime: 60 * 1000,
  });

  const addSectionMutation = useMutation({
    mutationFn: ({ name, insertAfter }: { name: string; insertAfter?: string }) =>
      mutateSection("POST", { name, insertAfter }, `Section "${name}" created`, "Failed to add section"),
  });

  const renameSectionMutation = useMutation({
    mutationFn: ({ oldName, newName }: { oldName: string; newName: string }) =>
      mutateSection("PATCH", { action: "rename", oldName, newName }, `Renamed to "${newName}"`, "Failed to rename section"),
  });

  const reorderSectionsMutation = useMutation({
    mutationFn: (orderedSections: string[]) =>
      mutateSection("PATCH", { action: "reorder", orderedSections }, "Section flow updated", "Failed to reorder sections"),
  });

  const deleteSectionMutation = useMutation({
    mutationFn: (name: string) =>
      mutateSection("DELETE", { name }, `Section "${name}" deleted`, "Failed to delete section"),
  });

  return {
    sections: data?.sections ?? [],
    isLoading,
    error,
    addSection: addSectionMutation.mutateAsync,
    isAddingSection: addSectionMutation.isPending,
    renameSection: renameSectionMutation.mutateAsync,
    isRenamingSection: renameSectionMutation.isPending,
    reorderSections: reorderSectionsMutation.mutateAsync,
    isReorderingSections: reorderSectionsMutation.isPending,
    deleteSection: deleteSectionMutation.mutateAsync,
    isDeletingSection: deleteSectionMutation.isPending,
  };
}
