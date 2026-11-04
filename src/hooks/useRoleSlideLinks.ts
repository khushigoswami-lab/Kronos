"use client";
import { useCallback, useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { assignmentWriteKey } from "@/lib/designations/assignment-write-key";
import type { ApplyRoleSlideLinksInput, PreviewRoleSlideLinksInput } from "@/lib/ppt/role-slide-link-contract";
import type { RoleSlideLinkPreview, RoleSlideLinkResult } from "@/lib/ppt/role-slide-mapping-service";
export type RoleSlideLinkScope = { chapterId: string | null; actorUserId: string | null; permissionRevision?: string; enabled?: boolean; roleIds?: string[]; intent?: "onboarding" | "manual" };
export class RoleSlideLinkApiError extends Error { constructor(message: string, public status: number, public details?: unknown, public code?: string) { super(message); } }
async function post<T>(url: string, input: unknown, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal, cache: "no-store" });
  const body = await response.json(); if (!response.ok) throw new RoleSlideLinkApiError(body.error || "Slide links could not be loaded.", response.status, body.details, body.code);
  if (body.data === undefined) throw new Error("Slide links did not return a result. Try again."); return body.data;
}
export function useRoleSlideLinks(scope: RoleSlideLinkScope) {
  const { chapterId, actorUserId, permissionRevision, roleIds, intent = "manual", enabled = true } = scope;
  const scopeKey = JSON.stringify([actorUserId, chapterId, permissionRevision ?? "unknown"]); const currentScope = useRef(scopeKey); currentScope.current = scopeKey;
  const controllers = useRef(new Set<AbortController>()); const client = useQueryClient();
  useEffect(() => {
    const active = controllers.current;
    if (!enabled) void client.cancelQueries({ queryKey: ["role-slide-links", actorUserId, chapterId] });
    return () => { active.forEach((controller) => controller.abort()); active.clear(); };
  }, [scopeKey, enabled, client, actorUserId, chapterId]);
  const endpoint = `/api/chapters/${encodeURIComponent(chapterId ?? "")}/role-definitions/slide-link-suggestions`;
  const mutationPost = useCallback(async <T,>(suffix: string, input: unknown): Promise<T> => {
    if (!actorUserId || !chapterId) throw new Error("Sign in and select a chapter to manage slide links.");
    if (!enabled) throw new Error("Open the role slide dialog before reviewing changes.");
    const controller = new AbortController(); controllers.current.add(controller);
    try {
      const data = await post<T>(`${endpoint}/${suffix}`, input, controller.signal);
      if (currentScope.current !== scopeKey || controller.signal.aborted) throw new DOMException("Chapter or actor changed", "AbortError"); return data;
    } finally { controllers.current.delete(controller); }
  }, [actorUserId, chapterId, endpoint, scopeKey, enabled]);
  const preview = useQuery({
    queryKey: ["role-slide-links", actorUserId, chapterId, permissionRevision ?? "unknown", intent, roleIds ? [...roleIds].sort() : null], enabled: enabled && !!actorUserId && !!chapterId, retry: false, gcTime: 0,
    queryFn: ({ signal }) => post<RoleSlideLinkPreview>(`${endpoint}/preview`, { intent, ...(roleIds !== undefined ? { roleIds } : {}) }, signal),
  });
  const review = useMutation({ mutationFn: (input: PreviewRoleSlideLinksInput) => mutationPost<RoleSlideLinkPreview>("preview", input) });
  const invalidateRoles = () => { void client.invalidateQueries({ predicate: (query) => query.queryKey[0] === "role-definitions" && query.queryKey.includes(chapterId) }); };
  const apply = useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: (input: ApplyRoleSlideLinksInput) => mutationPost<RoleSlideLinkResult>("apply", input), onSuccess: invalidateRoles });
  const undo = useMutation({ mutationKey: assignmentWriteKey(chapterId), mutationFn: ({ receiptId, idempotencyKey }: { receiptId: string; idempotencyKey: string }) => mutationPost<RoleSlideLinkResult>(`${encodeURIComponent(receiptId)}/undo`, { idempotencyKey }), onSuccess: invalidateRoles });
  return { preview, review, apply, undo };
}
