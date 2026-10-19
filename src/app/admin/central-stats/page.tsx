"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Globe, Loader2, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  CANONICAL_GLOBAL_STATS,
  CANONICAL_INDIA_STATS,
  type CentralStatItem,
  updateCentralStatsSchema,
} from "@/lib/central-stats-resolver";

export default function CentralStatsAdminPage() {
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [globalStats, setGlobalStats] = useState<CentralStatItem[]>([]);
  const [indiaStats, setIndiaStats] = useState<CentralStatItem[]>([]);

  useEffect(() => {
    fetchStats();
  }, []);

  async function fetchStats() {
    setLoading(true);
    setRevision(null);
    setLoadError(null);
    try {
      const res = await fetch("/api/admin/central-stats");
      if (!res.ok) throw new Error("Failed to load central stats");
      const json = await res.json();
      if (!Number.isInteger(json.data?.revision)) throw new Error('Stats revision is missing');
      setGlobalStats(json.data.effectiveGlobalStats);
      setIndiaStats(json.data.effectiveIndiaStats);
      setRevision(json.data.revision);
      setDiagnostics(json.data.diagnostics ?? []);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error loading central stats");
      setLoadError('Central stats could not be loaded. Reload before saving.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (revision === null || !updateCentralStatsSchema.safeParse({ expectedRevision: revision, globalStats, indiaStats }).success) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/central-stats", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedRevision: revision,
          globalStats,
          indiaStats,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        if (res.status === 409) setRevision(null);
        throw new Error(err.code === 'STATS_VERSION_CONFLICT' ? 'Stats changed. Your draft is retained; reload before saving.' : err.error || "Save failed");
      }
      const committed = await res.json();
      setRevision(committed.data.revision);
      setDiagnostics([]);
      toast.success("Platform central stats saved successfully");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to save central stats");
    } finally {
      setSaving(false);
    }
  }

  function updateItem(
    type: "global" | "india",
    index: number,
    field: keyof CentralStatItem,
    value: string
  ) {
    if (type === "global") {
      setGlobalStats((prev) => {
        const next = [...prev];
        next[index] = { ...next[index], [field]: value };
        if (field === "icon" && value === "") delete next[index].icon;
        return next;
      });
    } else {
      setIndiaStats((prev) => {
        const next = [...prev];
        next[index] = { ...next[index], [field]: value };
        if (field === "icon" && value === "") delete next[index].icon;
        return next;
      });
    }
  }

  function removeItem(type: "global" | "india", index: number) {
    if (type === "global") {
      if (globalStats.length <= 1) {
        toast.error("At least one stat is required");
        return;
      }
      setGlobalStats((prev) => prev.filter((_, i) => i !== index));
    } else {
      if (indiaStats.length <= 1) {
        toast.error("At least one stat is required");
        return;
      }
      setIndiaStats((prev) => prev.filter((_, i) => i !== index));
    }
  }

  function addItem(type: "global" | "india") {
    const newItem: CentralStatItem = { value: "", label: "" };
    if (type === "global") {
      if (globalStats.length >= 10) {
        toast.error("Maximum 10 stats allowed");
        return;
      }
      setGlobalStats((prev) => [...prev, newItem]);
    } else {
      if (indiaStats.length >= 10) {
        toast.error("Maximum 10 stats allowed");
        return;
      }
      setIndiaStats((prev) => [...prev, newItem]);
    }
  }

  function resetToCanonical(type: "global" | "india") {
    if (type === "global") {
      setGlobalStats([...CANONICAL_GLOBAL_STATS]);
      toast.info("Reset Global Stats to standard canonical values");
    } else {
      setIndiaStats([...CANONICAL_INDIA_STATS]);
      toast.info("Reset India Stats to standard canonical values");
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link href="/admin">
            <Button variant="ghost" size="sm" className="gap-1.5">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
              <Globe className="h-6 w-6 text-primary" aria-hidden="true" />
              Central Global & India Stats
            </h1>
            <p className="text-sm text-muted-foreground">
              Configure platform-wide statistics. Chapters inherit these automatically unless they define a custom override.
            </p>
          </div>
        </div>

        <Button onClick={handleSave} disabled={saving || revision === null || !updateCentralStatsSchema.safeParse({ expectedRevision: revision, globalStats, indiaStats }).success} className="gap-2">
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          Save All Changes
        </Button>
      </div>

      {loadError && <p role="alert">{loadError}</p>}
      {diagnostics.length > 0 && <p role="status">{diagnostics.join(', ')}. Fallback values are shown; review before saving.</p>}
      {revision === null && <Button onClick={fetchStats} disabled={loading || saving}>Reload current stats (discards draft)</Button>}
      <Tabs defaultValue="global" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="global">Global Stats (Slide 28)</TabsTrigger>
          <TabsTrigger value="india">India Stats (Slide 29)</TabsTrigger>
        </TabsList>

        <TabsContent value="global" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Global Stats — Last 12 Months</CardTitle>
                <CardDescription>
                  Shown on slide 28 across all chapter presentations without local overrides.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => resetToCanonical("global")}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Defaults
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {globalStats.map((stat, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3 p-3 rounded-lg border bg-card"
                  >
                    <span className="font-mono text-xs font-semibold text-muted-foreground w-6 text-center">
                      {idx + 1}
                    </span>
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <Label className="text-[11px] text-muted-foreground">Value</Label>
                        <Input
                          placeholder="e.g. 11,718"
                          value={stat.value}
                          onChange={(e) => updateItem("global", idx, "value", e.target.value)}
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-muted-foreground">Label</Label>
                        <Input
                          placeholder="e.g. Chapters"
                          value={stat.label}
                          onChange={(e) => updateItem("global", idx, "label", e.target.value)}
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-muted-foreground">Icon Identifier</Label>
                        <Input
                          placeholder="e.g. chapters"
                          value={stat.icon ?? ""}
                          onChange={(e) => updateItem("global", idx, "icon", e.target.value)}
                        />
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeItem("global", idx)}
                      className="text-destructive hover:text-destructive"
                      aria-label={`Remove global stat ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>

              <Button
                variant="outline"
                onClick={() => addItem("global")}
                className="w-full gap-2 border-dashed"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Stat Row
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="india" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>India Stats — Last 12 Months</CardTitle>
                <CardDescription>
                  Shown on slide 29 across all chapter presentations without local overrides.
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => resetToCanonical("india")}
                className="gap-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Defaults
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {indiaStats.map((stat, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3 p-3 rounded-lg border bg-card"
                  >
                    <span className="font-mono text-xs font-semibold text-muted-foreground w-6 text-center">
                      {idx + 1}
                    </span>
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <Label className="text-[11px] text-muted-foreground">Value</Label>
                        <Input
                          placeholder="e.g. 1,487"
                          value={stat.value}
                          onChange={(e) => updateItem("india", idx, "value", e.target.value)}
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-muted-foreground">Label</Label>
                        <Input
                          placeholder="e.g. Chapters"
                          value={stat.label}
                          onChange={(e) => updateItem("india", idx, "label", e.target.value)}
                        />
                      </div>
                      <div>
                        <Label className="text-[11px] text-muted-foreground">Icon Identifier</Label>
                        <Input
                          placeholder="e.g. chapters"
                          value={stat.icon ?? ""}
                          onChange={(e) => updateItem("india", idx, "icon", e.target.value)}
                        />
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => removeItem("india", idx)}
                      className="text-destructive hover:text-destructive"
                      aria-label={`Remove India stat ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>

              <Button
                variant="outline"
                onClick={() => addItem("india")}
                className="w-full gap-2 border-dashed"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Stat Row
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
