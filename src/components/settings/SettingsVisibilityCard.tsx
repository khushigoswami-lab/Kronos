"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useChapterContext } from "@/contexts/ChapterContext";

export const SETTINGS_TAB_IDS = [
  "chapter",
  "presentations",
  "automation",
  "rules",
  "account",
] as const;

export type SettingsTabId = (typeof SETTINGS_TAB_IDS)[number];

export type SettingsTabVisibility = Record<SettingsTabId, boolean>;

const TAB_LABELS: Record<SettingsTabId, string> = {
  chapter: "Chapter Profile",
  presentations: "Presentation",
  automation: "BNI Automation",
  rules: "Scoring & Rules",
  account: "My Profile",
};

export const DEFAULT_SETTINGS_TAB_VISIBILITY: SettingsTabVisibility = {
  chapter: true,
  presentations: true,
  automation: true,
  rules: true,
  account: true,
};

export function normalizeSettingsTabVisibility(raw: unknown): SettingsTabVisibility {
  const base = { ...DEFAULT_SETTINGS_TAB_VISIBILITY };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  for (const id of SETTINGS_TAB_IDS) {
    const value = (raw as Record<string, unknown>)[id];
    if (typeof value === "boolean") {
      base[id] = value;
    }
  }
  // Account / My Profile is always visible so users can manage credentials.
  base.account = true;
  return base;
}

/** Super Admin only — controls which Settings tabs chapter users can see. */
export function SettingsVisibilityCard() {
  const { selectedChapterId, selectedChapter, setSelectedChapter, isSuperAdmin } =
    useChapterContext();
  const [visibility, setVisibility] = useState<SettingsTabVisibility>(
    DEFAULT_SETTINGS_TAB_VISIBILITY
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const settings = selectedChapter?.settings;
    const raw =
      settings && typeof settings === "object" && "settingsTabVisibility" in settings
        ? (settings as Record<string, unknown>).settingsTabVisibility
        : null;
    setVisibility(normalizeSettingsTabVisibility(raw));
  }, [selectedChapter]);

  if (!isSuperAdmin) {
    return null;
  }

  if (!selectedChapterId || !selectedChapter) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Eye className="h-4 w-4 text-primary" />
            Settings visibility
          </CardTitle>
          <CardDescription>
            Select a chapter from the sidebar to configure which Settings tabs chapter admins can
            see.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  async function handleSave() {
    setSaving(true);
    try {
      const nextVisibility = normalizeSettingsTabVisibility(visibility);
      const res = await fetch(`/api/chapters/${selectedChapterId}/settings`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settingsTabVisibility: nextVisibility }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Failed to save settings visibility");
      }
      const body = await res.json();
      const mergedSettings = (body.data ?? {}) as Record<string, unknown>;
      if (!selectedChapter) return;
      setSelectedChapter({
        ...selectedChapter,
        settings: mergedSettings,
      });
      setVisibility(normalizeSettingsTabVisibility(mergedSettings.settingsTabVisibility));
      toast.success(`Settings visibility updated for ${selectedChapter.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Eye className="h-4 w-4 text-primary" />
          Settings visibility
        </CardTitle>
        <CardDescription>
          Super Admin only. Toggle which Settings sections chapter admins can see for{" "}
          <span className="font-medium text-foreground">{selectedChapter.name}</span>. Use the
          chapter switcher in the sidebar to configure another chapter.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-3">
          {SETTINGS_TAB_IDS.map((id) => {
            const locked = id === "account";
            return (
              <div
                key={id}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <Label htmlFor={`settings-vis-${id}`} className="text-sm font-medium">
                    {TAB_LABELS[id]}
                  </Label>
                  {locked && (
                    <p className="text-[11px] text-muted-foreground">Always visible</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {visibility[id] ? (
                    <Eye className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-muted-foreground" />
                  )}
                  <Switch
                    id={`settings-vis-${id}`}
                    checked={visibility[id]}
                    disabled={locked || saving}
                    onCheckedChange={(checked) =>
                      setVisibility((prev) => ({ ...prev, [id]: checked }))
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
        <Button type="button" onClick={handleSave} disabled={saving} className="gap-2">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save visibility
        </Button>
      </CardContent>
    </Card>
  );
}
