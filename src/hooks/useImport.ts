/**
 * Import Hook
 *
 * React Query hooks for import operations.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ImportPreviewResult, ImportResult } from "@/types/import";

interface ImportFormData {
  palmsFile: File;
  slipsFile?: File;
  sponsorFile?: File;
  reportMonth: string;
  weeksInPeriod: number;
}

interface ImportHistoryItem {
  id: string;
  reportMonth: string;
  reportType: string;
  fileName: string;
  rowsTotal: number;
  rowsSuccessful: number;
  rowsFailed: number;
  importedAt: string;
  importedBy: string;
  status: "success" | "partial";
}

interface ImportHistoryResponse {
  data: ImportHistoryItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Hook for generating import preview
 */
export function useImportPreview(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation<
    { success: boolean; data: ImportPreviewResult },
    Error,
    ImportFormData
  >({
    mutationFn: async (formData) => {
      const body = new FormData();
      body.append("palmsFile", formData.palmsFile);
      if (formData.slipsFile) {
        body.append("slipsFile", formData.slipsFile);
      }
      if (formData.sponsorFile) {
        body.append("sponsorFile", formData.sponsorFile);
      }
      body.append("reportMonth", formData.reportMonth);
      body.append("weeksInPeriod", String(formData.weeksInPeriod));

      const response = await fetch(
        `/api/chapters/${chapterId}/import/preview`,
        {
          method: "POST",
          body,
        }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Preview failed");
      }

      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["import-history", chapterId] });
    },
  });
}

/**
 * Hook for executing import
 */
export function useImport(chapterId: string) {
  const queryClient = useQueryClient();

  return useMutation<
    { success: boolean; data: ImportResult },
    Error,
    ImportFormData
  >({
    mutationFn: async (formData) => {
      const body = new FormData();
      body.append("palmsFile", formData.palmsFile);
      if (formData.slipsFile) {
        body.append("slipsFile", formData.slipsFile);
      }
      if (formData.sponsorFile) {
        body.append("sponsorFile", formData.sponsorFile);
      }
      body.append("reportMonth", formData.reportMonth);
      body.append("weeksInPeriod", String(formData.weeksInPeriod));

      const response = await fetch(`/api/chapters/${chapterId}/import`, {
        method: "POST",
        body,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Import failed");
      }

      return response.json();
    },
    onSuccess: () => {
      // Invalidate relevant queries
      queryClient.invalidateQueries({ queryKey: ["import-history", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["traffic-lights", chapterId] });
      queryClient.invalidateQueries({ queryKey: ["members", chapterId] });
    },
  });
}

/**
 * Hook for fetching import history
 */
export function useImportHistory(
  chapterId: string,
  options: { page?: number; limit?: number; enabled?: boolean } = {}
) {
  const { page = 1, limit = 10, enabled = true } = options;

  return useQuery<ImportHistoryResponse>({
    queryKey: ["import-history", chapterId, page, limit],
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });

      const response = await fetch(
        `/api/chapters/${chapterId}/import/history?${params}`
      );

      if (!response.ok) {
        throw new Error("Failed to fetch import history");
      }

      return response.json();
    },
    enabled,
  });
}
