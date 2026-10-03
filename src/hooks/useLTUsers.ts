"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { CreateLtUserInput, UpdateLtUserInput } from "@/lib/validations/lt-user";
import { actorCacheScope } from "@/lib/authorization/cache-scope";

export interface LTUserDesignation { id: string; roleDefinitionId: string; name: string; slug: string; title: string | null; isPrimary: boolean; order: number; }
export interface LTUserMember { id: string; name: string; company: string; category: string; phone?: string | null; designations: LTUserDesignation[]; }
export interface LTUser { id: string; email: string; firstName: string; lastName: string; role: "LT_MEMBER"; status: "ACTIVE" | "INACTIVE" | "PENDING"; lastLoginAt: string | null; createdAt: string; memberId: string | null; allowedPages?: string[]; member: LTUserMember | null; }
export class LTUsersApiError extends Error { constructor(message: string, public readonly status: number) { super(message); this.name = "LTUsersApiError"; } }
async function request<T>(url: string, options: RequestInit): Promise<T> { const response = await fetch(url, { ...options, cache: "no-store" }); const body = await response.json().catch(() => null); if (!response.ok) throw new LTUsersApiError(body?.error || "LT user request failed", response.status); if (!body) throw new Error("The LT user response was unavailable. Try again."); return body as T; }

function useLTTransport(chapterId: string | null | undefined) {
  const { data: session, status } = useSession(); const actorId = status === "authenticated" ? session?.user?.id ?? null : null;
  const scope = actorCacheScope(session?.user, chapterId); const current = useRef(scope); current.current = scope; const controllers = useRef(new Set<AbortController>()); const client = useQueryClient();
  useEffect(() => { const pending = controllers.current; return () => { pending.forEach(controller => controller.abort()); pending.clear(); }; }, [scope]);
  const base = `/api/chapters/${encodeURIComponent(chapterId ?? "")}/lt-users`;
  const mutate = async <T,>(suffix: string, method: string, body?: unknown): Promise<T> => { if (!actorId || !chapterId) throw new LTUsersApiError("Sign in and select a chapter.", 403); const controller = new AbortController(); controllers.current.add(controller); try { const result = await request<T>(`${base}${suffix}`, { method, signal: controller.signal, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }); if (current.current !== scope || controller.signal.aborted) throw new DOMException("Chapter or actor changed", "AbortError"); return result; } finally { controllers.current.delete(controller); } };
  const invalidate = async () => { await Promise.all([client.invalidateQueries({ queryKey: ["lt-users", chapterId] }), client.invalidateQueries({ queryKey: ["designations", chapterId] }), client.invalidateQueries({ queryKey: ["members", chapterId] })]); };
  return { actorId, scope, base, mutate, invalidate };
}
export function useLTUsers(chapterId: string | null | undefined) { const { actorId, scope, base } = useLTTransport(chapterId); const query = useQuery<{ data: LTUser[] }>({ queryKey: ["lt-users", chapterId, scope], enabled: !!actorId && !!chapterId, retry: false, gcTime: 0, queryFn: ({ signal }) => request<{ data: LTUser[] }>(base, { signal }) }); return { ...query, data: query.isError ? undefined : query.data }; }
export function useCreateLTUser(chapterId: string | null | undefined) { const transport = useLTTransport(chapterId); return useMutation<{ data: Partial<LTUser>; tempPassword?: string; message?: string }, Error, CreateLtUserInput>({ mutationFn: input => transport.mutate("", "POST", input), onSuccess: transport.invalidate }); }
export function useUpdateLTUser(chapterId: string | null | undefined) { const transport = useLTTransport(chapterId); return useMutation<{ data: Partial<LTUser>; message?: string }, Error, { userId: string; input: UpdateLtUserInput }>({ mutationFn: ({ userId, input }) => transport.mutate(`/${encodeURIComponent(userId)}`, "PATCH", input), onSuccess: transport.invalidate }); }
export function useResetLTPassword(chapterId: string | null | undefined) { const transport = useLTTransport(chapterId); return useMutation<{ ok: boolean; tempPassword: string; message: string }, Error, { userId: string; password?: string }>({ mutationFn: ({ userId, password }) => transport.mutate(`/${encodeURIComponent(userId)}/reset-password`, "POST", { password }), onSuccess: transport.invalidate }); }
export function useDeleteLTUser(chapterId: string | null | undefined) { const transport = useLTTransport(chapterId); return useMutation<{ ok: boolean; message: string }, Error, string>({ mutationFn: userId => transport.mutate(`/${encodeURIComponent(userId)}`, "DELETE"), onSuccess: transport.invalidate }); }
