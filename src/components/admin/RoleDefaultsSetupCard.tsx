"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Shown by RoleDefaultsPanel only while no defaults version exists. `initialize` creates version 1 (Super Admin only on the server). */
export function RoleDefaultsSetupCard({ initialize }: { initialize: () => Promise<unknown> }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    if (pending) return;
    setPending(true); setError(null);
    try { await initialize(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Setup Failed. Try Again."); }
    finally { setPending(false); }
  };
  return <Card>
    <CardHeader><CardTitle>Role defaults for future chapters</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <p role="status">Role Defaults Have Not Been Set Up Yet. New Chapters Cannot Be Created Until This Is Done.</p>
      {confirming
        ? <div className="space-y-3">
          <p className="text-sm text-muted-foreground">Create Version 1 From The Built-In Role List? It Applies To Chapters Created Afterwards. Existing Chapters Are Not Changed.</p>
          <div className="flex flex-wrap gap-3">
            <Button className="min-h-11" disabled={pending} onClick={() => void create()}>{pending ? "Creating Version 1" : "Create Version 1"}</Button>
            <Button className="min-h-11" variant="outline" disabled={pending} onClick={() => { setConfirming(false); setError(null); }}>Cancel</Button>
          </div>
        </div>
        : <Button className="min-h-11" onClick={() => setConfirming(true)}>Set Up Defaults</Button>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>;
}
