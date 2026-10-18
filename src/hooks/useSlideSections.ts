"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { STALE_LAYOUT_MESSAGE } from "./useSlideLayoutSave";

interface SlideSectionsResponse {
  sections: string[];
}

interface LayoutRevisionAdapter {
  getHeldRevision: () => string;
  adoptServerRevision: (revision: string) => void;
}

export function useSlideSections(chapterId: string | null | undefined, layout: LayoutRevisionAdapter) {
  const queryClient = useQueryClient();

  const readMutationResponse = async (res: Response, fallback: string) => {
    const body = await res.json();
    if (res.status === 409 && body.code === "STALE_LAYOUT") throw new Error(STALE_LAYOUT_MESSAGE);
    if (!res.ok) throw new Error(body.error || fallback);
    return body;
  };

  const queryKey = ["slide-sections", chapterId];
  const refreshAndAdopt = async (body: { revision: string }) => {
    // Keep the editor pending until its displayed data has caught up. On a
    // failed refresh retain the old baseline, so stale cached rows cannot be
    // saved under the new revision. Never fetch a replacement revision here.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }, { throwOnError: true }),
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] }, { throwOnError: true }),
    ]);
    layout.adoptServerRevision(body.revision);
  };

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
    mutationFn: async ({ name, insertAfter }: { name: string; insertAfter?: string }) => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/slide-sections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, insertAfter, expectedRevision: layout.getHeldRevision() }),
      });
      return readMutationResponse(res, "Failed to add section");
    },
    onSuccess: async (body, vars) => {
      await refreshAndAdopt(body);
      toast.success(`Section "${vars.name}" created`);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to add section");
    },
  });

  const renameSectionMutation = useMutation({
    mutationFn: async ({ oldName, newName }: { oldName: string; newName: string }) => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/slide-sections`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rename", oldName, newName, expectedRevision: layout.getHeldRevision() }),
      });
      return readMutationResponse(res, "Failed to rename section");
    },
    onSuccess: async (body, vars) => {
      await refreshAndAdopt(body);
      toast.success(`Renamed to "${vars.newName}"`);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to rename section");
    },
  });

  const reorderSectionsMutation = useMutation({
    mutationFn: async (orderedSections: string[]) => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/slide-sections`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reorder", orderedSections, expectedRevision: layout.getHeldRevision() }),
      });
      return readMutationResponse(res, "Failed to reorder sections");
    },
    onSuccess: async (body) => {
      await refreshAndAdopt(body);
      toast.success("Section flow updated");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to reorder sections");
    },
  });

  const deleteSectionMutation = useMutation({
    mutationFn: async (name: string) => {
      if (!chapterId) throw new Error("No chapter selected");
      const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/slide-sections`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, expectedRevision: layout.getHeldRevision() }),
      });
      return readMutationResponse(res, "Failed to delete section");
    },
    onSuccess: async (body, name) => {
      await refreshAndAdopt(body);
      toast.success(`Section "${name}" deleted`);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete section");
    },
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
