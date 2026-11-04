"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PublishRoleDefaultsInput, RoleDefaultSnapshot } from "@/lib/roles/default-version-contract";

const roleDefaultsKey = (actorUserId: string | null) => ["role-defaults", "global", actorUserId] as const;

async function readResponse(response: Response): Promise<RoleDefaultSnapshot | null> {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || "Role defaults could not be loaded. Try again.");
  return body.data;
}

export function useRoleDefaults(actorUserId: string | null) {
  return useQuery({
    queryKey: roleDefaultsKey(actorUserId),
    enabled: !!actorUserId,
    queryFn: async ({ signal }) => readResponse(await fetch("/api/admin/role-defaults", { signal, cache: "no-store" })),
    retry: false,
  });
}

export function usePublishRoleDefaults(actorUserId: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: PublishRoleDefaultsInput): Promise<RoleDefaultSnapshot> => {
      if (!actorUserId) throw new Error("Sign in to publish role defaults.");
      const snapshot = await readResponse(await fetch("/api/admin/role-defaults/versions", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), cache: "no-store",
      }));
      if (!snapshot) throw new Error("Publication did not return a version. Your draft has been retained.");
      return snapshot;
    },
    onSuccess: (snapshot) => {
      client.setQueryData(roleDefaultsKey(actorUserId), snapshot);
      void client.invalidateQueries({ queryKey: roleDefaultsKey(actorUserId) });
    },
  });
}

export function useInitializeRoleDefaults(actorUserId: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<RoleDefaultSnapshot> => {
      if (!actorUserId) throw new Error("Sign in to set up role defaults.");
      const snapshot = await readResponse(await fetch("/api/admin/role-defaults/initial-setup", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "role-catalog" }), cache: "no-store",
      }));
      if (!snapshot) throw new Error("Setup did not return a version. Try again.");
      return snapshot;
    },
    onSuccess: (snapshot) => {
      client.setQueryData(roleDefaultsKey(actorUserId), snapshot);
      void client.invalidateQueries({ queryKey: roleDefaultsKey(actorUserId) });
    },
    // A refusal usually means another Super Admin set it up first: read again so the editor can appear.
    onError: () => { void client.invalidateQueries({ queryKey: roleDefaultsKey(actorUserId) }); },
  });
}
