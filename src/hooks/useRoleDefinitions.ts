"use client";
import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { actorCacheScope } from "@/lib/authorization/cache-scope";
import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly body: unknown) { super(message); this.name = "ApiError"; }
}
export function isConflictError(err: unknown): err is ApiError { return err instanceof ApiError && err.status === 409; }
export type SlideDisplayMode = "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME" | "COMPANY_ONLY" | "BLANK";
export interface SlideMapping { id: string; slideId: string; displayOrder: number; displayMode: SlideDisplayMode; templateKey?: string | null }
export type RoleMappingInput = { slideId: string; displayOrder: number; displayMode?: SlideDisplayMode; templateKey?: string | null };
export interface RoleDefinition {
  id: string; chapterId: string; name: string; slug: string; allowMultiple: boolean; frequency: "WEEKLY" | "MONTHLY" | "TENURE"; displayOrder: number; isActive: boolean; maxPerSlide: number; maxSlidePages: number | null; displayMode: SlideDisplayMode; assigneeCount: number; lastUpdated: string | null; slideMappings: SlideMapping[]; mappingRevision: number; updatedAt: string; defaultTemplateSlug: string | null;
}
export type RoleMetadataInput = { name: string; allowMultiple: boolean; frequency: string; maxPerSlide?: number; maxSlidePages?: number | null; displayMode?: SlideDisplayMode; mappings?: RoleMappingInput[] };
async function request<T>(url: string, options: RequestInit): Promise<T> {
  const response = await fetch(url, { ...options, cache: "no-store" }); const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(body?.error || "Role request failed", response.status, body);
  if (!body) throw new Error("The role response was unavailable. Try again."); return body as T;
}
function useRoleTransport(chapterId: string | null) {
  const { data: session, status } = useSession(); const actorId = status === "authenticated" ? session?.user?.id ?? null : null;
  const scope = actorCacheScope(session?.user, chapterId); const current = useRef(scope); current.current = scope; const controllers = useRef(new Set<AbortController>()); const client = useQueryClient();
  useEffect(() => { const pending = controllers.current; return () => { pending.forEach((controller) => controller.abort()); pending.clear(); }; }, [scope]);
  const base = `/api/chapters/${encodeURIComponent(chapterId ?? "")}/role-definitions`;
  const mutate = async <T,>(suffix: string, method: string, body?: unknown): Promise<T> => {
    if (!actorId || !chapterId) throw new ApiError("Sign in and select a chapter.", 403, null);
    const controller = new AbortController(); controllers.current.add(controller);
    try {
      const result = await request<T>(`${base}${suffix}`, { method, signal: controller.signal, ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      if (current.current !== scope || controller.signal.aborted) throw new DOMException("Chapter or actor changed", "AbortError"); return result;
    } finally { controllers.current.delete(controller); }
  };
  const invalidate = () => { void client.invalidateQueries({ queryKey: ["role-definitions", chapterId] }); void client.invalidateQueries({ queryKey: ["designations", chapterId] }); };
  return { actorId, scope, base, mutate, invalidate };
}
export function useRoleDefinitions(chapterId: string | null, options?: { includeInactive?: boolean }) {
  const { actorId, scope, base } = useRoleTransport(chapterId); const includeInactive = options?.includeInactive ?? false;
  const query = useQuery({ queryKey: ["role-definitions", chapterId, includeInactive, scope], enabled: !!actorId && !!chapterId, retry: false, gcTime: 0,
    queryFn: ({ signal }) => request<{ data: RoleDefinition[] }>(`${base}${includeInactive ? "?includeInactive=true" : ""}`, { signal }) });
  return { ...query, data: query.isError ? undefined : query.data };
}
export function useCreateRole(chapterId: string | null) {
  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: (data: RoleMetadataInput) => transport.mutate<{ data: RoleDefinition }>("", "POST", data), onSuccess: transport.invalidate });
}
export function useUpdateRole(chapterId: string | null) {
  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: ({ roleId, ...data }: Partial<RoleMetadataInput> & { roleId: string; isActive?: boolean; expectedMappingRevision?: number }) => transport.mutate<{ data: RoleDefinition }>(`/${encodeURIComponent(roleId)}`, "PUT", data), onSuccess: transport.invalidate });
}
export const useUpdateRoleDefinition = useUpdateRole;
export function useDeleteRole(chapterId: string | null) {
  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: (roleId: string) => transport.mutate(`/${encodeURIComponent(roleId)}`, "DELETE"), onSuccess: transport.invalidate });
}
export function useReorderRoles(chapterId: string | null) {
  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: (orderedIds: string[]) => transport.mutate("/reorder", "PUT", { orderedIds }), onSuccess: transport.invalidate });
}
export function useUpdateSlideMappings(chapterId: string | null) {
  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: ({ roleId, mappings, expectedMappingRevision }: { roleId: string; mappings: RoleMappingInput[]; expectedMappingRevision?: number }) => transport.mutate(`/${encodeURIComponent(roleId)}/slide-mappings`, "PUT", { mappings, ...(expectedMappingRevision !== undefined ? { expectedMappingRevision } : {}) }), onSuccess: transport.invalidate });
}
export function useSeedMissingDefaultRoles(chapterId: string | null) {
  const transport = useRoleTransport(chapterId); return useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: () => transport.mutate<{ data: { added: number; slugs: string[] } }>("/seed-missing", "POST"), onSuccess: transport.invalidate });
}
