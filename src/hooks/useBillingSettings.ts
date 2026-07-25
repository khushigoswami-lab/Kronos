"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { UpdateBillingSettingsInput } from "@/lib/validations/billing-settings";

export interface BillingSettings {
  id: string;
  tenureMonths: number;
  gracePeriodDays: number;
  updatedAt: string;
  updatedBy: string | null;
}

async function fetchBillingSettings(): Promise<{ data: BillingSettings }> {
  const response = await fetch("/api/admin/billing-settings");
  if (!response.ok) throw new Error("Failed to fetch billing settings");
  return response.json();
}

async function updateBillingSettings(
  data: UpdateBillingSettingsInput
): Promise<{ data: BillingSettings }> {
  const response = await fetch("/api/admin/billing-settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update billing settings");
  }
  return response.json();
}

export function useBillingSettings() {
  return useQuery({
    queryKey: ["billing-settings"],
    queryFn: fetchBillingSettings,
  });
}

export function useUpdateBillingSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateBillingSettings,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["billing-settings"] });
    },
  });
}
