"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

interface SlideSectionsResponse {
  sections: string[];
}

export function useSlideSections(chapterId?: string | null) {
  const queryClient = useQueryClient();

  const queryKey = ["slide-sections", chapterId];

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
        body: JSON.stringify({ name, insertAfter }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || "Failed to add section");
      }
      return body;
    },
    onSuccess: (_, vars) => {
      toast.success(`Section "${vars.name}" created`);
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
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
        body: JSON.stringify({ action: "rename", oldName, newName }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || "Failed to rename section");
      }
      return body;
    },
    onSuccess: (_, vars) => {
      toast.success(`Renamed to "${vars.newName}"`);
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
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
        body: JSON.stringify({ action: "reorder", orderedSections }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || "Failed to reorder sections");
      }
      return body;
    },
    onSuccess: () => {
      toast.success("Section flow updated");
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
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
        body: JSON.stringify({ name }),
      });
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.error || "Failed to delete section");
      }
      return body;
    },
    onSuccess: (_, name) => {
      toast.success(`Section "${name}" deleted`);
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ["slide-definitions", chapterId] });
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
