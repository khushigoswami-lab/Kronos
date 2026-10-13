"use client";

import { useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { serializeAssignments } from "@/lib/seating/api-contract";
import { sortMembersByDisplayName } from "@/lib/seating/seat-editor-logic";
import { isSeatingMember } from "@/lib/seating/member-eligibility";
import type { SeatingDeckImpact } from "@/lib/seating/deck-impact";
import type {
  SeatingOrder,
  SeatingLayoutDefaults,
  ResolvedAssignment,
} from "@/types/seating";

// ─── History types ────────────────────────────────────────────────────────────

export type SeatingOrderSummary = {
  id: string;
  chapterId: string;
  status: "PUBLISHED";
  monthLabel: string | null;
  publishedAt: string | null;
  createdAt: string;
  _count: { assignments: number };
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

// ─── Query key factory ────────────────────────────────────────────────────────

export const seatingKeys = {
  all: (chapterId: string) => ["seating", chapterId] as const,
  draft: (chapterId: string) => ["seating", chapterId, "draft"] as const,
  published: (chapterId: string) =>
    ["seating", chapterId, "published"] as const,
  layoutDefaults: (chapterId: string) =>
    ["seating", chapterId, "layout-defaults"] as const,
  powerTeam: (chapterId: string) =>
    ["seating", chapterId, "power-team"] as const,
  orders: (chapterId: string) =>
    ["seating", chapterId, "orders"] as const,
};

// ─── Input types ──────────────────────────────────────────────────────────────

export interface SaveDraftInput {
  orderId: string;
  assignments: ResolvedAssignment[];
  expectedUpdatedAt: string;
}

export type DraftVersionInput = { orderId: string; expectedUpdatedAt: string };

class SeatingApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const pendingChapters = new Set<string>();
const refreshRequiredKey = (chapterId: string) => ["seating-refresh-required", chapterId] as const;

async function refreshSeatingQueries(queryClient: QueryClient, chapterId: string): Promise<void> {
  queryClient.setQueryData(refreshRequiredKey(chapterId), true);
  try {
    await queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) }, { throwOnError: true });
    queryClient.setQueryData(refreshRequiredKey(chapterId), false);
  } catch (error) {
    throw new Error(`Failed to refresh seating: ${error instanceof Error ? error.message : "The latest draft could not be loaded."} Refresh seating successfully before making another change.`);
  }
}

/** Keep chapter writes exclusive until refreshed queries are available. */
export async function runSeatingMutation<T>(queryClient: QueryClient, chapterId: string, operation: () => Promise<T>): Promise<T> {
  if (pendingChapters.has(chapterId)) throw new Error("A seating update is in progress. Wait for it to finish and try again.");
  if (queryClient.getQueryData(refreshRequiredKey(chapterId))) throw new Error("Seating must be refreshed successfully before making another change.");
  pendingChapters.add(chapterId);
  try {
    let result: T;
    try {
      result = await operation();
    } catch (error) {
      if (error instanceof Error && "status" in error && error.status === 409) {
        try {
          await refreshSeatingQueries(queryClient, chapterId);
          error.message = `${error.message} The draft has been refreshed. Please retry your intended edit.`;
        } catch (refreshError) {
          error.message = `${error.message} ${refreshError instanceof Error ? refreshError.message : "Failed to refresh seating."}`;
        }
      }
      throw error;
    }
    await refreshSeatingQueries(queryClient, chapterId);
    return result;
  } finally {
    pendingChapters.delete(chapterId);
  }
}

// ─── API fetch helpers ────────────────────────────────────────────────────────

async function fetchSeating(
  chapterId: string
): Promise<{ draft: SeatingOrder | null; published: SeatingOrder | null; deckImpact?: SeatingDeckImpact }> {
  const response = await fetch(`/api/chapters/${chapterId}/seating`);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { error?: string }).error || "Failed to fetch seating"
    );
  }
  return response.json();
}

async function fetchLayoutDefaults(
  chapterId: string
): Promise<SeatingLayoutDefaults> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/layout-defaults`
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { error?: string }).error || "Failed to fetch layout defaults"
    );
  }
  const json = await response.json();
  return json.data;
}

async function saveDraft(
  chapterId: string,
  { orderId, assignments, expectedUpdatedAt }: SaveDraftInput
): Promise<SeatingOrder> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/${orderId}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignments: serializeAssignments(assignments), expectedUpdatedAt }),
    }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new SeatingApiError((error as { error?: string }).error || "Failed to save draft", response.status);
  }
  return (await response.json()).data;
}

async function publishDraft(
  chapterId: string,
  { orderId, expectedUpdatedAt }: DraftVersionInput
): Promise<SeatingOrder> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/${orderId}/publish`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedUpdatedAt }) }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new SeatingApiError((error as { error?: string }).error || "Failed to publish draft", response.status);
  }
  return (await response.json()).data;
}

async function applyPrevious(chapterId: string, expectedUpdatedAt?: string): Promise<SeatingOrder> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating?from=published`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedUpdatedAt }) }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new SeatingApiError((error as { error?: string }).error || "Failed to apply previous seating", response.status);
  }
  return (await response.json()).data;
}

async function randomize(
  chapterId: string,
  { orderId, expectedUpdatedAt }: DraftVersionInput,
  preserveLocked?: boolean
): Promise<SeatingOrder> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/${orderId}/randomize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preserveLocked: preserveLocked ?? true, expectedUpdatedAt }),
    }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new SeatingApiError((error as { error?: string }).error || "Failed to randomize seating", response.status);
  }
  return (await response.json()).data;
}

async function updateLayoutDefaults(
  chapterId: string,
  data: Partial<SeatingLayoutDefaults>
): Promise<SeatingLayoutDefaults> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/layout-defaults`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { error?: string }).error || "Failed to update layout defaults"
    );
  }
  return (await response.json()).data;
}

async function deleteDraft(
  chapterId: string,
  { orderId, expectedUpdatedAt }: DraftVersionInput
): Promise<void> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/${orderId}`,
    { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expectedUpdatedAt }) }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new SeatingApiError((error as { error?: string }).error || "Failed to delete draft", response.status);
  }
}

// ─── CSV import ──────────────────────────────────────────────────────────────

// ─── Query hooks ──────────────────────────────────────────────────────────────

export function useCurrentDraft(chapterId: string) {
  return useQuery({
    queryKey: seatingKeys.all(chapterId),
    queryFn: () => fetchSeating(chapterId),
    enabled: !!chapterId,
    select: (data) => data.draft,
  });
}

export function useCurrentPublished(chapterId: string) {
  return useQuery({
    queryKey: seatingKeys.all(chapterId),
    queryFn: () => fetchSeating(chapterId),
    enabled: !!chapterId,
    select: (data) => data.published,
  });
}

export function useSeatingDeckImpact(chapterId: string) {
  return useQuery({
    queryKey: seatingKeys.all(chapterId), queryFn: () => fetchSeating(chapterId),
    enabled: !!chapterId, select: data => data.deckImpact,
  });
}

export function useLayoutDefaults(chapterId: string) {
  return useQuery({
    queryKey: seatingKeys.layoutDefaults(chapterId),
    queryFn: () => fetchLayoutDefaults(chapterId),
    enabled: !!chapterId,
  });
}

/** A failed read keeps writes disabled until the operator verifies a refresh. */
export function useSeatingRefreshRequired(chapterId: string): boolean {
  return useQuery({ queryKey: refreshRequiredKey(chapterId), queryFn: () => false, initialData: false, enabled: false }).data;
}

export function useRefreshSeating(chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: async () => {
      if (pendingChapters.has(chapterId)) throw new Error("A seating update is in progress. Wait for it to finish before refreshing.");
      pendingChapters.add(chapterId);
      try { await refreshSeatingQueries(queryClient, chapterId); }
      finally { pendingChapters.delete(chapterId); }
    },
  });
}

export type SeatingMember = { id: string; firstName: string; lastName: string; email?: string | null };

async function fetchSeatingMembers(chapterId: string): Promise<SeatingMember[]> {
  const members = new Map<string, SeatingMember>();
  let page = 1;
  let totalPages = 1;
  do {
    const response = await fetch(`/api/chapters/${chapterId}/members?status=ACTIVE&limit=200&page=${page}`);
    if (!response.ok) throw new Error("Failed to fetch the complete active member roster. Please refresh and try again.");
    const result = await response.json() as { data: SeatingMember[]; pagination: Pagination };
    for (const member of result.data) if (isSeatingMember(member)) members.set(member.id, member);
    totalPages = result.pagination.totalPages;
    page++;
  } while (page <= totalPages);
  return sortMembersByDisplayName([...members.values()]);
}

export function useSeatingMembers(chapterId: string) {
  return useQuery({ queryKey: ["members", chapterId, "seating-active-roster"], queryFn: () => fetchSeatingMembers(chapterId), enabled: !!chapterId });
}

// ─── Mutation hooks ───────────────────────────────────────────────────────────

export function useSaveDraft(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: (input: SaveDraftInput) => runSeatingMutation(queryClient, chapterId, () => saveDraft(chapterId, input)),
  });
}

export function usePublishDraft(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: (input: DraftVersionInput) => runSeatingMutation(queryClient, chapterId, () => publishDraft(chapterId, input)),
  });
}

export function useApplyPrevious(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: ({ expectedUpdatedAt }: { expectedUpdatedAt?: string }) => runSeatingMutation(queryClient, chapterId, () => applyPrevious(chapterId, expectedUpdatedAt)),
  });
}

export function useRandomize(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: ({
      orderId,
      expectedUpdatedAt,
      preserveLocked,
    }: DraftVersionInput & {
      preserveLocked?: boolean;
    }) => runSeatingMutation(queryClient, chapterId, () => randomize(chapterId, { orderId, expectedUpdatedAt }, preserveLocked)),
  });
}

export function useUpdateLayoutDefaults(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: (data: Partial<SeatingLayoutDefaults>) =>
      runSeatingMutation(queryClient, chapterId, () => updateLayoutDefaults(chapterId, data)),
  });
}

export function useDeleteDraft(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: (input: DraftVersionInput) =>
      runSeatingMutation(queryClient, chapterId, () => deleteDraft(chapterId, input)),
  });
}

// ─── Power Team API helpers ───────────────────────────────────────────────────

export type PowerTeamMember = {
  id: string;
  memberId: string;
  member: { id: string; firstName: string; lastName: string };
};

async function fetchPowerTeam(chapterId: string): Promise<PowerTeamMember[]> {
  const response = await fetch(`/api/chapters/${chapterId}/seating/power-team`);
  if (!response.ok) throw new Error("Failed to fetch power team");
  const json = await response.json();
  return json.data;
}

async function addPowerTeamMember(chapterId: string, memberId: string): Promise<PowerTeamMember> {
  const response = await fetch(`/api/chapters/${chapterId}/seating/power-team`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ memberId }),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || "Failed to add power team member");
  }
  return ((await response.json()) as { data: PowerTeamMember }).data;
}

async function removePowerTeamMember(chapterId: string, memberId: string): Promise<void> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/power-team/${memberId}`,
    { method: "DELETE" }
  );
  if (!response.ok) throw new Error("Failed to remove power team member");
}

// ─── Power Team hooks ─────────────────────────────────────────────────────────

export function usePowerTeam(chapterId: string) {
  return useQuery({
    queryKey: seatingKeys.powerTeam(chapterId),
    queryFn: () => fetchPowerTeam(chapterId),
    enabled: !!chapterId,
  });
}

export function useAddPowerTeamMember(chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId }: { memberId: string }) =>
      addPowerTeamMember(chapterId, memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.powerTeam(chapterId) });
    },
  });
}

export function useRemovePowerTeamMember(chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ memberId }: { memberId: string }) =>
      removePowerTeamMember(chapterId, memberId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.powerTeam(chapterId) });
    },
  });
}

// ─── History hooks ────────────────────────────────────────────────────────────

export function useSeatingOrders(chapterId: string, page = 1) {
  return useQuery({
    queryKey: seatingKeys.orders(chapterId),
    queryFn: async () => {
      const res = await fetch(
        `/api/chapters/${chapterId}/seating/orders?page=${page}&limit=10`
      );
      if (!res.ok) throw new Error("Failed to fetch seating history");
      return res.json() as Promise<{
        data: SeatingOrderSummary[];
        pagination: Pagination;
      }>;
    },
    enabled: !!chapterId,
  });
}

export function useRestoreOrder(chapterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: seatingKeys.all(chapterId),
    mutationFn: ({ orderId, expectedUpdatedAt }: { orderId: string; expectedUpdatedAt?: string }): Promise<SeatingOrder> => runSeatingMutation(queryClient, chapterId, async () => {
      const response = await fetch(`/api/chapters/${chapterId}/seating?from=${orderId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedUpdatedAt }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new SeatingApiError(error.error ?? "Failed to restore order", response.status);
      }
      return (await response.json()).data;
    }),
  });
}
