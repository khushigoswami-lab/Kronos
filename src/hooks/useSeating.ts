"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
}

// ─── API fetch helpers ────────────────────────────────────────────────────────

async function fetchSeating(
  chapterId: string
): Promise<{ draft: SeatingOrder | null; published: SeatingOrder | null }> {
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
  { orderId, assignments }: SaveDraftInput
): Promise<SeatingOrder> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/${orderId}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assignments }),
    }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { error?: string }).error || "Failed to save draft"
    );
  }
  return response.json();
}

async function publishDraft(
  chapterId: string,
  orderId: string
): Promise<SeatingOrder> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/${orderId}/publish`,
    { method: "POST" }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { error?: string }).error || "Failed to publish draft"
    );
  }
  return response.json();
}

async function applyPrevious(chapterId: string): Promise<SeatingOrder> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating?from=published`,
    { method: "POST" }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { error?: string }).error || "Failed to apply previous seating"
    );
  }
  return response.json();
}

async function randomize(
  chapterId: string,
  orderId: string,
  preserveLocked?: boolean
): Promise<SeatingOrder> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/${orderId}/randomize`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preserveLocked: preserveLocked ?? true }),
    }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { error?: string }).error || "Failed to randomize seating"
    );
  }
  return response.json();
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
  return response.json();
}

async function deleteDraft(
  chapterId: string,
  orderId: string
): Promise<void> {
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/${orderId}`,
    { method: "DELETE" }
  );
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(
      (error as { error?: string }).error || "Failed to delete draft"
    );
  }
}

// ─── CSV import ──────────────────────────────────────────────────────────────

export type CsvImportError = { row: number; message: string };

export class CsvImportValidationError extends Error {
  errors: CsvImportError[];
  constructor(errors: CsvImportError[]) {
    super("CSV validation failed");
    this.name = "CsvImportValidationError";
    this.errors = errors;
  }
}

async function importSeatingFile(
  chapterId: string,
  file: File
): Promise<{ data: SeatingOrder; imported: number; warnings: CsvImportError[] }> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch(
    `/api/chapters/${chapterId}/seating/import-csv`,
    { method: "POST", body: formData }
  );
  if (!response.ok) {
    const payload = (await response.json().catch(() => ({}))) as {
      error?: string;
      errors?: CsvImportError[];
    };
    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      throw new CsvImportValidationError(payload.errors);
    }
    throw new Error(payload.error || "Failed to import file");
  }
  const json = (await response.json()) as {
    data: SeatingOrder;
    imported: number;
    warnings?: CsvImportError[];
  };
  return { data: json.data, imported: json.imported, warnings: json.warnings ?? [] };
}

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

export function useLayoutDefaults(chapterId: string) {
  return useQuery({
    queryKey: seatingKeys.layoutDefaults(chapterId),
    queryFn: () => fetchLayoutDefaults(chapterId),
    enabled: !!chapterId,
  });
}

// ─── Mutation hooks ───────────────────────────────────────────────────────────

export function useSaveDraft(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: SaveDraftInput) => saveDraft(chapterId, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) });
    },
  });
}

export function usePublishDraft(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ orderId }: { orderId: string }) =>
      publishDraft(chapterId, orderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) });
    },
  });
}

export function useApplyPrevious(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => applyPrevious(chapterId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) });
    },
  });
}

export function useRandomize(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      orderId,
      preserveLocked,
    }: {
      orderId: string;
      preserveLocked?: boolean;
    }) => randomize(chapterId, orderId, preserveLocked),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) });
    },
  });
}

export function useUpdateLayoutDefaults(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: Partial<SeatingLayoutDefaults>) =>
      updateLayoutDefaults(chapterId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: seatingKeys.layoutDefaults(chapterId),
      });
    },
  });
}

export function useDeleteDraft(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ orderId }: { orderId: string }) =>
      deleteDraft(chapterId, orderId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) });
    },
  });
}

export function useImportCsv(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ file }: { file: File }) => importSeatingFile(chapterId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) });
    },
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
    mutationFn: (orderId: string) =>
      fetch(`/api/chapters/${chapterId}/seating?from=${orderId}`, {
        method: "POST",
      }).then((r) =>
        r.ok
          ? r.json()
          : r.json().then((e: { error?: string }) => {
              throw new Error(e.error ?? "Failed to restore order");
            })
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: seatingKeys.all(chapterId) });
    },
  });
}
