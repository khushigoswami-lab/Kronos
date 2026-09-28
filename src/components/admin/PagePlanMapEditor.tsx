"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { ChevronDown, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PlanKey } from "@/lib/plans";
import type { PagePlanMap } from "@/lib/page-plan-map";

type PageRow = { href: string; title: string };

const PLAN_LABELS: Record<PlanKey, string> = {
  "traffic-lights": "Traffic Lights",
  ppt: "PPT / Meeting Deck",
  reports: "Reports",
};

export function PagePlanMapEditor() {
  const { update } = useSession();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pages, setPages] = useState<PageRow[]>([]);
  const [planKeys, setPlanKeys] = useState<PlanKey[]>([]);
  const [map, setMap] = useState<PagePlanMap>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/page-plan-map");
        if (!res.ok) throw new Error("Failed to load page modules");
        const json = await res.json();
        if (cancelled) return;
        setPages(json.data.pages);
        setPlanKeys(json.data.planKeys);
        setMap(json.data.pagePlanMap);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to load");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/page-plan-map", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pagePlanMap: map }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to save");
      }
      const json = await res.json();
      setMap(json.data.pagePlanMap);
      await update({ pagePlanMap: json.data.pagePlanMap });
      toast.success("Page modules saved — applies on next navigation for all users");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-start gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-expanded={open}
            >
              <ChevronDown
                className={`mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform ${
                  open ? "rotate-0" : "-rotate-90"
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1.5">
                <CardTitle className="text-lg">Pages by module</CardTitle>
                <CardDescription>
                  Choose which subscribed module unlocks each dashboard page. Core pages stay
                  visible without a module.
                </CardDescription>
              </div>
            </button>
          </CollapsibleTrigger>
          {open && (
            <Button onClick={handleSave} disabled={saving} className="shrink-0 gap-2">
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              Save
            </Button>
          )}
        </CardHeader>
        <CollapsibleContent>
          <CardContent>
            <div className="rounded-lg border border-border divide-y divide-border">
              {pages.map((page) => {
                const value = map[page.href] ?? null;
                return (
                  <div
                    key={page.href}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{page.title}</p>
                      <p className="text-xs text-muted-foreground font-mono truncate">
                        {page.href}
                      </p>
                    </div>
                    <Select
                      value={value ?? "core"}
                      onValueChange={(v) =>
                        setMap((prev) => ({
                          ...prev,
                          [page.href]: v === "core" ? null : (v as PlanKey),
                        }))
                      }
                    >
                      <SelectTrigger
                        className="w-full sm:w-[220px]"
                        aria-label={`Module for ${page.title}`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="core">Core (always visible)</SelectItem>
                        {planKeys.map((key) => (
                          <SelectItem key={key} value={key}>
                            {PLAN_LABELS[key] ?? key}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
