"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { actorCacheScope } from "@/lib/authorization/cache-scope";
import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
import type { RoleDefinition } from "./useRoleDefinitions";

interface MemberInfo {
  id: string;
  firstName: string;
  lastName: string;
  company: string;
  category: string;
  /** BNI roster status (ACTIVE / INACTIVE / ON_LEAVE). Absent on older responses. */
  status?: string;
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
  const { data: session, status } = useSession(); const actorId = status === "authenticated" ? session?.user?.id : null;
  const scope = actorCacheScope(session?.user, chapterId);
  const query = useQuery({ queryKey: ["designations", chapterId, scope], enabled: !!actorId && !!chapterId, retry: false, gcTime: 0,
    queryFn: async ({ signal }) => { const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId!)}/designations`, { signal, cache: "no-store" }); if (!res.ok) { const body = await res.json().catch(() => null); throw new Error(body?.error || "Failed to fetch designations"); } return res.json() as Promise<DesignationsResponse>; } });
  return { ...query, data: query.isError ? undefined : query.data };
}
export type DesignationSaveRow = { id?: string; roleDefinitionId: string; memberId: string; isPrimary: boolean; title?: string | null; order: number };
export function useSaveDesignations(selectedChapterId?: string | null) {
  const queryClient = useQueryClient(); const { data: session, status } = useSession(); const actorId = status === "authenticated" ? session?.user?.id : null;
  const scope = actorCacheScope(session?.user, selectedChapterId); const current = useRef(scope); current.current = scope; const controllers = useRef(new Set<AbortController>());
  useEffect(() => { const active = controllers.current; return () => { active.forEach((controller) => controller.abort()); active.clear(); }; }, [scope]);
  return useMutation({ mutationKey: assignmentWriteKey(selectedChapterId), mutationFn: async ({ chapterId, assignments }: { chapterId: string; assignments: DesignationSaveRow[] }) => {
    if (!actorId || !chapterId || (selectedChapterId !== undefined && chapterId !== selectedChapterId)) throw new Error("Sign in and select the same chapter."); const controller = new AbortController(); controllers.current.add(controller);
    try { const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/designations`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assignments }), signal: controller.signal, cache: "no-store" }); const body = await res.json(); if (current.current !== scope || controller.signal.aborted) throw new DOMException("Actor changed", "AbortError"); if (!res.ok) throw new Error(body.error || "Failed to save designations");
      // Bulk writes may return only a count. Read server-owned identities before
      // allowing an edited newly created assignment to be submitted again.
      try {
        const refreshed = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/designations`, { signal: controller.signal, cache: "no-store" });
        const identities = await refreshed.json();
        if (current.current !== scope || controller.signal.aborted) throw new DOMException("Actor changed", "AbortError");
        if (!refreshed.ok || !Array.isArray(identities.data) || identities.data.some((row: { id?: unknown }) => typeof row.id !== "string")) throw new Error("Unable to reload assignment identities");
        return identities as DesignationsResponse;
      } catch (error) {
        if (current.current !== scope || controller.signal.aborted) throw new DOMException("Actor changed", "AbortError");
        throw Object.assign(new Error("Assignments were saved. Reload this page before editing again.", { cause: error }), { writeApplied: true });
      } } finally { controllers.current.delete(controller); }
  }, onSuccess: (_, variables) => { void queryClient.invalidateQueries({ queryKey: ["designations", variables.chapterId] }); } });
}
