"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CreateModuleInput,
  UpdateModuleInput,
  CreateSubFeatureInput,
  UpdateSubFeatureInput,
} from "@/lib/validations/module";

export interface ModuleSubFeature {
  id: string;
  moduleId: string;
  name: string;
  displayOrder: number;
  isActive: boolean;
}

export interface Module {
  id: string;
  key: string;
  name: string;
  description: string | null;
  pricePerMemberPerTenure: number;
  billingModel: "PER_MEMBER_PER_TENURE" | "ONE_TIME_PER_CHAPTER";
  oneTimePricePaise: number | null;
  voucherEligible: boolean;
  requiresModuleKey: string | null;
  currency: string;
  status: "ACTIVE" | "INACTIVE";
  displayOrder: number;
  subFeatures: ModuleSubFeature[];
}

async function fetchModules(): Promise<{ data: Module[] }> {
  const response = await fetch("/api/modules");
  if (!response.ok) throw new Error("Failed to fetch modules");
  return response.json();
}

async function createModule(data: CreateModuleInput): Promise<{ data: Module }> {
  const response = await fetch("/api/modules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to create module");
  }
  return response.json();
}

async function updateModule({
  id,
  data,
}: {
  id: string;
  data: UpdateModuleInput;
}): Promise<{ data: Module }> {
  const response = await fetch(`/api/modules/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update module");
  }
  return response.json();
}

async function deleteModule(id: string): Promise<{ data: Module }> {
  const response = await fetch(`/api/modules/${id}`, { method: "DELETE" });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to delete module");
  }
  return response.json();
}

async function addSubFeature({
  moduleId,
  data,
}: {
  moduleId: string;
  data: CreateSubFeatureInput;
}): Promise<{ data: ModuleSubFeature }> {
  const response = await fetch(`/api/modules/${moduleId}/sub-features`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to add sub-feature");
  }
  return response.json();
}

async function updateSubFeature({
  moduleId,
  subFeatureId,
  data,
}: {
  moduleId: string;
  subFeatureId: string;
  data: UpdateSubFeatureInput;
}): Promise<{ data: ModuleSubFeature }> {
  const response = await fetch(`/api/modules/${moduleId}/sub-features/${subFeatureId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to update sub-feature");
  }
  return response.json();
}

async function deleteSubFeature({
  moduleId,
  subFeatureId,
}: {
  moduleId: string;
  subFeatureId: string;
}): Promise<{ data: ModuleSubFeature }> {
  const response = await fetch(`/api/modules/${moduleId}/sub-features/${subFeatureId}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to delete sub-feature");
  }
  return response.json();
}

export function useModules() {
  return useQuery({ queryKey: ["modules"], queryFn: fetchModules });
}

export function useCreateModule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createModule,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useUpdateModule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateModule,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useDeleteModule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteModule,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useAddSubFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: addSubFeature,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useUpdateSubFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateSubFeature,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}

export function useDeleteSubFeature() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteSubFeature,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["modules"] }),
  });
}
