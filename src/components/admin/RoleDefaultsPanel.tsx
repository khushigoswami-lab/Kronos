"use client";
import { useSession } from "next-auth/react";
import { useInitializeRoleDefaults, usePublishRoleDefaults, useRoleDefaults } from "@/hooks/useRoleDefaults";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RoleDefaultsEditor } from "./RoleDefaultsEditor";
import { RoleDefaultsSetupCard } from "./RoleDefaultsSetupCard";

export function RoleDefaultsPanel() {
  const { data: session, status } = useSession();
  const actorUserId = status === "authenticated" ? session?.user?.id ?? null : null;
  const defaults = useRoleDefaults(actorUserId);
  const publish = usePublishRoleDefaults(actorUserId);
  const initialize = useInitializeRoleDefaults(actorUserId);
  if (status === "loading" || (actorUserId && defaults.isPending)) return <p role="status" className="py-4 text-muted-foreground">Loading future chapter role defaults…</p>;
  if (!actorUserId) return null;
  if (defaults.error) return <Card><CardHeader><CardTitle>Role defaults for future chapters</CardTitle></CardHeader><CardContent className="space-y-3"><p role="alert">{defaults.error.message}</p><Button variant="outline" onClick={() => void defaults.refetch()}>Retry loading defaults</Button></CardContent></Card>;
  // No version yet: offer the first-time setup. The editor is mounted only once a version exists, so its draft
  // state starts from the real version (it reads its snapshot once, when it mounts).
  if (!defaults.data) return <RoleDefaultsSetupCard key={actorUserId} initialize={() => initialize.mutateAsync()} />;
  // Actor changes remount the draft; refetches preserve edits until the server
  // validates the pinned baseline version during explicit publication.
  return <RoleDefaultsEditor key={actorUserId} snapshot={defaults.data ?? null} publish={(input) => publish.mutateAsync(input)} />;
}
