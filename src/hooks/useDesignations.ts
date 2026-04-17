"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { RoleDefinition } from "./useRoleDefinitions";

interface MemberInfo {
  id: string;
  firstName: string;
  lastName: string;
  company: string;
  category: string;
}

export interface Designation {
  id: string;
  chapterId: string;
  roleDefinitionId: string;
  memberId: string;
  title: string | null;
  isPrimary: boolean;
  order: number;
  member: MemberInfo;
  roleDefinition: Pick<RoleDefinition, "id" | "name" | "slug" | "allowMultiple" | "frequency" | "displayOrder" | "maxPerSlide" | "displayMode">;
}

interface DesignationsResponse {
  data: Designation[];
  byRole: Record<string, Designation[]>;
}

export function useDesignations(chapterId: string | null) {
  return useQuery({
    queryKey: ["designations", chapterId],
    queryFn: async () => {
      const res = await fetch(`/api/chapters/${chapterId}/designations`);
      if (!res.ok) throw new Error("Failed to fetch designations");
      return res.json() as Promise<DesignationsResponse>;
    },
    enabled: !!chapterId,
  });
}

export function useSaveDesignations() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      chapterId,
      assignments,
    }: {
      chapterId: string;
      assignments: { roleDefinitionId: string; memberId: string; isPrimary: boolean; title?: string | null }[];
    }) => {
      const res = await fetch(`/api/chapters/${chapterId}/designations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignments }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to save designations");
      }
      return res.json();
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["designations", variables.chapterId] });
    },
  });
}
