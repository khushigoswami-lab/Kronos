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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { type PlanKey } from "@/lib/plans";
import { PAGE_OFF, type PagePlanMap, type PagePlanValue } from "@/lib/page-plan-map";

type PageRow = { href: string; title: string };

const PLAN_LABELS: Record<PlanKey, string> = {
  "traffic-lights": "Traffic Lights",
  ppt: "PPT / Meeting Deck",
  reports: "Reports",
};

/** When re-enabling a page that was Off, default extras to Traffic Lights module. */
const EXTRA_PAGE_DEFAULT_MODULE: PlanKey = "traffic-lights";
const DEFAULT_ON_AS_CORE = new Set([
  "/members",
  "/settings",
  "/evolution",
  "/billing",
  "/dashboard",
]);

function moduleSelectValue(value: PagePlanValue | undefined): string {
  if (value === PAGE_OFF || value === undefined) return "core";
  return value ?? "core";
}

export function PagePlanMapEditor() {
  const { update } = useSession();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pages, setPages] = useState<PageRow[]>([]);
  const [planKeys, setPlanKeys] = useState<PlanKey[]>([]);
  const [map, setMap] = useState<PagePlanMap>({});
  /** Last non-off assignment so toggling back on restores the module. */
  const [lastModule, setLastModule] = useState<Record<string, PlanKey | null>>({});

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
        const loaded = json.data.pagePlanMap as PagePlanMap;
        setMap(loaded);
        const remembered: Record<string, PlanKey | null> = {};
        for (const [href, value] of Object.entries(loaded)) {
          if (value !== PAGE_OFF) remembered[href] = value;
        }
        setLastModule(remembered);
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
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("page-plan-map-updated"));
      }
      toast.success("Page settings saved — applies on next navigation for all users");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  function setEnabled(href: string, enabled: boolean) {
    setMap((prev) => {
      if (!enabled) {
        const current = prev[href];
        if (current !== PAGE_OFF) {
          setLastModule((m) => ({ ...m, [href]: current ?? null }));
        }
        return { ...prev, [href]: PAGE_OFF };
      }
      const restored = lastModule[href];
      const next =
        restored !== undefined
          ? restored
          : DEFAULT_ON_AS_CORE.has(href)
            ? null
            : EXTRA_PAGE_DEFAULT_MODULE;
      return { ...prev, [href]: next };
    });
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
                  Toggle pages on/off and assign each to a module (or Core). Off hides the page
                  everywhere. Traffic Lights trial chapters only see pages that are Core or mapped
                  to a module they own — Attendance/Roles default Off; Presentation defaults to PPT.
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
                const enabled = value !== PAGE_OFF;
                return (
                  <div
                    key={page.href}
                    className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-medium ${
                          enabled ? "text-foreground" : "text-muted-foreground line-through"
                        }`}
                      >
                        {page.title}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono truncate">
                        {page.href}
                      </p>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4 shrink-0">
                      <div className="flex items-center gap-2">
                        <Switch
                          id={`page-on-${page.href}`}
                          checked={enabled}
                          onCheckedChange={(checked) => setEnabled(page.href, checked)}
                          aria-label={`${enabled ? "Hide" : "Show"} ${page.title}`}
                        />
                        <Label
                          htmlFor={`page-on-${page.href}`}
                          className="text-xs text-muted-foreground cursor-pointer"
                        >
                          {enabled ? "On" : "Off"}
                        </Label>
                      </div>
                      <Select
                        value={moduleSelectValue(value)}
                        disabled={!enabled}
                        onValueChange={(v) =>
                          setMap((prev) => {
                            const next: PlanKey | null = v === "core" ? null : (v as PlanKey);
                            setLastModule((m) => ({ ...m, [page.href]: next }));
                            return { ...prev, [page.href]: next };
                          })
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
