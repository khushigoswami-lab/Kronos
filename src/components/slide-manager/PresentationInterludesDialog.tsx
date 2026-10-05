"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type PresentationInterludeSource =
  | { kind: "power_slots" }
  | { kind: "fastest_finger_first" }
  | { kind: "static_slide"; slideDefinitionId: string };

type Lane = "weekly" | "rnt";
type LaneMode = "keep" | "none" | "choose";

type InterludeChoice = {
  source: PresentationInterludeSource;
  label: string;
  lanes?: Lane[];
};

type InterludesConfiguration = {
  version: 1;
  weekly?: PresentationInterludeSource[];
  rnt?: PresentationInterludeSource[];
};

type InterludesResponse = {
  configuration: InterludesConfiguration;
  revision: string;
  choices: InterludeChoice[];
};

type LaneDraft = {
  mode: LaneMode;
  sources: PresentationInterludeSource[];
};

const laneDetails: Record<Lane, { title: string; defaultSource: PresentationInterludeSource }> = {
  weekly: { title: "Weekly presentation", defaultSource: { kind: "power_slots" } },
  rnt: { title: "Referrals and testimonials", defaultSource: { kind: "fastest_finger_first" } },
};

function sourceKey(source: PresentationInterludeSource): string {
  return source.kind === "static_slide" ? `static_slide:${source.slideDefinitionId}` : source.kind;
}

function sourcesEqual(left: PresentationInterludeSource, right: PresentationInterludeSource): boolean {
  return sourceKey(left) === sourceKey(right);
}

function draftFromConfiguration(
  lane: Lane,
  configuration: InterludesConfiguration,
): LaneDraft {
  const configured = configuration[lane];
  if (configured === undefined) return { mode: "keep", sources: [] };
  if (configured.length === 0) return { mode: "none", sources: [] };
  return { mode: "choose", sources: configured };
}

function labelForSource(source: PresentationInterludeSource, choices: InterludeChoice[]): string {
  return choices.find((choice) => sourcesEqual(choice.source, source))?.label
    ?? (source.kind === "static_slide" ? "Saved static slide" : source.kind === "power_slots" ? "Power Slots" : "Fastest Finger First");
}

function configurationFor(draft: Record<Lane, LaneDraft>): InterludesConfiguration {
  const laneSources = (lane: Lane) => {
    const current = draft[lane];
    if (current.mode === "keep") return undefined;
    return current.mode === "none" ? [] : current.sources;
  };
  const weekly = laneSources("weekly");
  const rnt = laneSources("rnt");
  return {
    version: 1,
    ...(weekly === undefined ? {} : { weekly }),
    ...(rnt === undefined ? {} : { rnt }),
  };
}

function emptyDraft(): Record<Lane, LaneDraft> {
  return {
    weekly: { mode: "keep", sources: [] },
    rnt: { mode: "keep", sources: [] },
  };
}

export function PresentationInterludesDialog({ chapterId, onSaved }: { chapterId: string; onSaved?: () => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<Lane, LaneDraft>>(emptyDraft);
  const [choices, setChoices] = useState<InterludeChoice[]>([]);
  const [revision, setRevision] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    let current = true;

    const load = async () => {
      setLoading(true);
      setError("");
      setDraft(emptyDraft());
      setChoices([]);
      setRevision("");
      try {
        const response = await fetch(`/api/chapters/${chapterId}/presentation-interludes`, {
          method: "GET",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Presentation breaks could not be loaded. Reopen and try again.");
        const payload = await response.json() as InterludesResponse;
        if (!payload?.configuration || payload.configuration.version !== 1 || !payload.revision || !Array.isArray(payload.choices)) {
          throw new Error("Presentation breaks returned an invalid configuration. Reopen and try again.");
        }
        if (!current) return;
        setChoices(payload.choices);
        setRevision(payload.revision);
        setDraft({
          weekly: draftFromConfiguration("weekly", payload.configuration),
          rnt: draftFromConfiguration("rnt", payload.configuration),
        });
      } catch (failure) {
        if (!current || controller.signal.aborted) return;
        setError(failure instanceof Error ? failure.message : "Presentation breaks could not be loaded. Reopen and try again.");
      } finally {
        if (current) setLoading(false);
      }
    };

    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [chapterId, open]);

  const chooseWithoutSources = (["weekly", "rnt"] as Lane[]).some(
    (lane) => draft[lane].mode === "choose" && draft[lane].sources.length === 0,
  );

  const close = (afterSave = false) => {
    if (saving && !afterSave) return;
    setOpen(false);
    setDraft(emptyDraft());
    setChoices([]);
    setRevision("");
    setError("");
  };

  const setMode = (lane: Lane, mode: LaneMode) => {
    setError("");
    setDraft((current) => ({
      ...current,
      [lane]: {
        mode,
        sources: mode === "choose" ? current[lane].sources : [],
      },
    }));
  };

  const toggleSource = (lane: Lane, source: PresentationInterludeSource) => {
    setError("");
    const laneDraft = draft[lane];
    const exists = laneDraft.sources.some((item) => sourcesEqual(item, source));
    if (!exists && laneDraft.sources.length >= 24) {
      setError("Choose at most 24 presentation breaks in each presentation section.");
      return;
    }
    setDraft((current) => {
      const currentLane = current[lane];
      const currentExists = currentLane.sources.some((item) => sourcesEqual(item, source));
      const sources = currentExists
        ? currentLane.sources.filter((item) => !sourcesEqual(item, source))
        : [...currentLane.sources, source];
      return { ...current, [lane]: { mode: "choose", sources } };
    });
  };

  const moveSource = (lane: Lane, index: number, direction: -1 | 1) => {
    setDraft((current) => {
      const sources = [...current[lane].sources];
      const target = index + direction;
      if (target < 0 || target >= sources.length) return current;
      [sources[index], sources[target]] = [sources[target], sources[index]];
      return { ...current, [lane]: { ...current[lane], sources } };
    });
  };

  const save = async () => {
    if (saving || loading || !revision || chooseWithoutSources) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/chapters/${chapterId}/presentation-interludes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ configuration: configurationFor(draft), ifMatch: revision }),
      });
      if (response.status === 409) {
        throw new Error("Presentation breaks changed while you were editing. Reopen or reload the dialog before saving.");
      }
      if (!response.ok) throw new Error("Presentation breaks could not be saved. Your selections are still open for review.");
      onSaved?.();
      close(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Presentation breaks could not be saved. Your selections are still open for review.");
    } finally {
      setSaving(false);
    }
  };

  const laneChoices = (lane: Lane) => choices.filter((choice) => !choice.lanes || choice.lanes.includes(lane));

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>Presentation breaks</Button>
      <Dialog open={open} onOpenChange={(next) => next ? setOpen(true) : close()}>
        <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Presentation breaks</DialogTitle>
            <DialogDescription>
              Keep the current break, remove it, or choose ordered breaks for each presentation section. Changes save together.
            </DialogDescription>
          </DialogHeader>

          {loading ? <p role="status" className="text-sm text-muted-foreground">Loading presentation breaks…</p> : (
            <div className="space-y-6">
              {(["weekly", "rnt"] as Lane[]).map((lane) => {
                const details = laneDetails[lane];
                const laneDraft = draft[lane];
                const availableChoices = laneChoices(lane);
                return (
                  <section key={lane} aria-label={`${details.title} presentation breaks`} className="space-y-3 rounded-lg border p-4">
                    <div>
                      <h3 className="font-semibold">{details.title}</h3>
                      <p className="text-sm text-muted-foreground">Keep current uses {labelForSource(details.defaultSource, choices)}. None removes all presentation breaks.</p>
                    </div>
                    <div className="flex flex-wrap gap-4" role="radiogroup" aria-label={`${details.title} break mode`}>
                      {([
                        ["keep", "Keep current"],
                        ["none", "None"],
                        ["choose", "Choose"],
                      ] as [LaneMode, string][]).map(([mode, label]) => (
                        <label key={mode} className="flex items-center gap-2 text-sm">
                          <input
                            type="radio"
                            name={`${lane}-presentation-breaks`}
                            aria-label={`${details.title} ${label}`}
                            checked={laneDraft.mode === mode}
                            disabled={saving}
                            onChange={() => setMode(lane, mode)}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                    {laneDraft.mode === "choose" && (
                      <div className="space-y-3 border-t pt-3">
                        <p className="text-sm text-muted-foreground">Add an image or video slide and upload its media to make it available here.</p>
                        <div className="space-y-2">
                          {availableChoices.map((choice) => {
                            const selected = laneDraft.sources.some((source) => sourcesEqual(source, choice.source));
                            const id = `${lane}-${sourceKey(choice.source)}`;
                            return (
                              <label key={id} htmlFor={id} className="flex items-center gap-2 text-sm">
                                <Checkbox
                                  id={id}
                                  checked={selected}
                                  disabled={saving || (!selected && laneDraft.sources.length >= 24)}
                                  onCheckedChange={() => toggleSource(lane, choice.source)}
                                />
                                <span>Choose {choice.label} for {details.title}</span>
                              </label>
                            );
                          })}
                        </div>
                        <ol aria-label={`Chosen breaks for ${details.title}`} className="space-y-2">
                          {laneDraft.sources.map((source, index) => {
                            const label = labelForSource(source, choices);
                            return (
                              <li key={sourceKey(source)} className="flex items-center justify-between gap-3 rounded border px-3 py-2 text-sm">
                                <span>{index + 1}. {label}</span>
                                <span className="flex gap-2">
                                  <Button type="button" variant="outline" size="sm" disabled={saving || index === 0} aria-label={`Move ${label} up in ${details.title}`} onClick={() => moveSource(lane, index, -1)}>Up</Button>
                                  <Button type="button" variant="outline" size="sm" disabled={saving || index === laneDraft.sources.length - 1} aria-label={`Move ${label} down in ${details.title}`} onClick={() => moveSource(lane, index, 1)}>Down</Button>
                                  <Button type="button" variant="outline" size="sm" disabled={saving} aria-label={`Remove ${label} from ${details.title}`} onClick={() => toggleSource(lane, source)}>Remove</Button>
                                </span>
                              </li>
                            );
                          })}
                        </ol>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">{laneDraft.sources.length}/24 selected presentation breaks.</p>
                  </section>
                );
              })}
            </div>
          )}

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={() => close()}>Cancel presentation breaks</Button>
            <Button type="button" disabled={loading || saving || !revision || chooseWithoutSources} onClick={() => void save()}>
              {saving ? "Saving…" : "Save presentation breaks"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
