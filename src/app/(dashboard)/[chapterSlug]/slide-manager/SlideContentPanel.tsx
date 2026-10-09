"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useSchemaForSlide } from "@/hooks/useSlideSchemas";
import {
  useUpdateSlide,
  type SlideDefinition,
} from "@/hooks/useSlideDefinitions";
import { DynamicField } from "./fields";
import { resolveStaticFields } from "./resolveStaticFields";
import { useConfirmDiscard } from "./useConfirmDiscard";
import { cn } from "@/lib/utils";

interface Props {
  slide: SlideDefinition | null;
  chapterId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Called after a successful save with the slide id and the config payload
   * that was persisted. Lets the parent merge the change into its locally-
   * tracked slide list so reopening the panel shows the fresh config (and
   * not a stale snapshot from before the save).
   */
  onSaved?: (update: { id: string; config: Record<string, unknown> }) => void;
}

export function SlideContentPanel({
  slide,
  chapterId,
  open,
  onOpenChange,
  onSaved,
}: Props) {
  // R12 / Change E — custom STATIC and custom DESIGNATION rows skip the
  // Python schema entirely and use a small per-templateKey form. Non-custom
  // STATIC (e.g. Silver Sponsor video) and DATA_DRIVEN keep loading the
  // Python schema so existing upload flows are unchanged.
  const isStaticEditable =
    !!slide &&
    slide.isCustom &&
    (slide.slideType === "STATIC" || slide.slideType === "DESIGNATION");
  const staticFields = isStaticEditable ? resolveStaticFields(slide?.templateKey) : null;
  const isReferralPastMonth = slide?.slideKey === "slide_58_referral_last_month";

  const { schema, isLoading: schemaLoading, error: schemaError } =
    useSchemaForSlide(isStaticEditable || isReferralPastMonth ? null : slide?.slideKey);
  const updateSlide = useUpdateSlide(chapterId);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const session = useRef(0);
  const editRevision = useRef(0);
  const cancelDiscardButton = useRef<HTMLButtonElement>(null);
  const isCopy = !!slide?.copyOfSlideId;
  const { showConfirmDialog, requestClose, confirmDiscard, cancelDiscard } =
    useConfirmDiscard(dirty, () => onOpenChange(false));

  const saving = updateSlide.isPending;

  // Reset draft when the open slide changes OR when the panel reopens
  useEffect(() => {
    session.current += 1;
    editRevision.current = 0;
    cancelDiscard();
    if (slide && open) {
      const config = (slide.config as Record<string, unknown>) ?? {};
      setDraft(config);
      setDirty(false);
      setSaveError(null);
      setLastSavedTime(null);
    }
    // Invalidate pending completions on close, switch, reopen, and unmount.
    return () => { session.current += 1; };
    // Same-slide refetches must not replace the user's draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide?.id, chapterId, open, cancelDiscard]);

  const handleFieldChange = useCallback((key: string, value: unknown) => {
    if (isCopy) return;
    editRevision.current += 1;
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
    setLastSavedTime(null);
  }, [isCopy]);

  async function handleSave() {
    if (!slide || !open || isCopy || saving) return;
    const savedSession = session.current;
    const savedRevision = editRevision.current;
    setSaveError(null);
    // Include hidden field defaults so they pass through to Python
    const payload: Record<string, unknown> = { ...draft };
    if (schema) {
      for (const f of schema.fields) {
        if (
          f.type === "hidden" &&
          payload[f.key] === undefined &&
          f.default !== undefined
        ) {
          payload[f.key] = f.default;
        }
      }
    }
    try {
      await updateSlide.mutateAsync({ slideId: slide.id, config: payload });
      if (session.current !== savedSession) return;
      onSaved?.({ id: slide.id, config: payload });
      if (editRevision.current === savedRevision) {
        setDirty(false);
        setLastSavedTime(new Date().toLocaleTimeString([], {
          hour: "2-digit", minute: "2-digit", hour12: false,
        }));
      }
    } catch (e) {
      if (session.current !== savedSession) return;
      setSaveError(e instanceof Error ? e.message : "Save failed");
    }
  }

  return (
    <>
    <Sheet open={open} onOpenChange={(nextOpen) => nextOpen ? onOpenChange(true) : requestClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[480px] overflow-y-auto"
      >
        {slide && (
          <>
            <SheetHeader>
              <SheetTitle>{slide.label}</SheetTitle>
              <SheetDescription className="sr-only">Review and edit slide content.</SheetDescription>
              <div className="flex gap-2 items-center text-xs mt-1">
                <Badge variant="outline">{slide.templateKey || "custom"}</Badge>
                {dirty && <Badge variant="secondary">Unsaved</Badge>}
                {lastSavedTime && <span role="status" className="text-muted-foreground">Saved {lastSavedTime}</span>}
              </div>
            </SheetHeader>
            <div className="px-4 py-6 space-y-6">
              <div className="flex items-center justify-between p-3.5 border rounded-lg bg-card shadow-sm">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor="slide-timer-toggle" className="font-medium text-sm cursor-pointer flex items-center gap-1.5">
                    <span>⏱️</span> Display Timer on Slide
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Turn ON to show countdown timer badge on this specific slide.
                  </span>
                </div>
                <Switch
                  id="slide-timer-toggle"
                  checked={Boolean(draft.showTimer)}
                  onCheckedChange={(v) => handleFieldChange("showTimer", v)}
                  disabled={isCopy}
                />
              </div>

              {isReferralPastMonth ? (
                <div className="flex flex-col gap-5">
                  <div className="flex flex-col gap-2">
                    <Label className="text-sm font-semibold">Data Source Mode</Label>
                    <p className="text-xs text-muted-foreground">
                      Choose how referrals passed for the past month are computed.
                    </p>
                    <div className="grid grid-cols-2 gap-3 mt-1">
                      <button
                        type="button"
                        disabled={isCopy}
                        onClick={() => handleFieldChange("fetchMode", "auto")}
                        className={cn(
                          "flex flex-col text-left p-3.5 rounded-lg border text-sm transition-all cursor-pointer",
                          draft.fetchMode === "auto" || !draft.fetchMode
                            ? "border-red-600 bg-red-50/50 dark:bg-red-950/20 ring-1 ring-red-600 font-medium"
                            : "border-border hover:border-muted-foreground/40 bg-card"
                        )}
                      >
                        <div className="flex items-center justify-between w-full mb-1">
                          <span className="font-semibold text-xs uppercase tracking-wider text-red-600">
                            Auto-Fetch
                          </span>
                          {(draft.fetchMode === "auto" || !draft.fetchMode) && (
                            <span className="h-2 w-2 rounded-full bg-red-600" />
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground leading-snug">
                          Automatically pulls from active members&apos; PALMS reports.
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isCopy}
                        onClick={() => handleFieldChange("fetchMode", "manual")}
                        className={cn(
                          "flex flex-col text-left p-3.5 rounded-lg border text-sm transition-all cursor-pointer",
                          draft.fetchMode === "manual"
                            ? "border-red-600 bg-red-50/50 dark:bg-red-950/20 ring-1 ring-red-600 font-medium"
                            : "border-border hover:border-muted-foreground/40 bg-card"
                        )}
                      >
                        <div className="flex items-center justify-between w-full mb-1">
                          <span className="font-semibold text-xs uppercase tracking-wider text-red-600">
                            Manual
                          </span>
                          {draft.fetchMode === "manual" && (
                            <span className="h-2 w-2 rounded-full bg-red-600" />
                          )}
                        </div>
                        <span className="text-xs text-muted-foreground leading-snug">
                          Enter custom referral numbers for this meeting presentation.
                        </span>
                      </button>
                    </div>
                  </div>

                  {draft.fetchMode === "manual" ? (
                    <div className="flex flex-col gap-4 p-4 rounded-lg border bg-muted/20">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="referrals-value" className="text-xs font-semibold">
                          Manual Referrals Count *
                        </Label>
                        <Input
                          id="referrals-value"
                          type="text"
                          placeholder="e.g. 185"
                          value={(draft.value as string) ?? ""}
                          onChange={(e) => handleFieldChange("value", e.target.value)}
                          disabled={isCopy}
                          autoFocus
                          required
                        />
                        <p className="text-[11px] text-muted-foreground">
                          This value overrides the automated calculation on the slide.
                        </p>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="referrals-title" className="text-xs font-semibold">
                          Slide Title (optional)
                        </Label>
                        <Input
                          id="referrals-title"
                          placeholder="Referral Passed Last Month"
                          value={(draft.title as string) ?? ""}
                          onChange={(e) => handleFieldChange("title", e.target.value)}
                          disabled={isCopy}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-lg border border-blue-500/20 bg-blue-500/5 text-xs text-muted-foreground leading-relaxed">
                      💡 <strong>Auto-Fetch is active:</strong> During presentation generation, the system will automatically sum all referrals given from the latest PALMS monthly activity data for active members.
                    </div>
                  )}
                </div>
              ) : staticFields ? (
                <div className="flex flex-col gap-4">
                  {slide.slideType === "DESIGNATION" && (
                    <p className="text-xs text-muted-foreground">
                      Member assignments come from the Assignments page. Only the display label is editable here.
                    </p>
                  )}
                  {staticFields.map((field) => {
                    // Image / video / pptx route through the existing
                    // DynamicField uploaders so admins get the same drag-
                    // drop, progress, and validation surface as DATA_DRIVEN
                    // slides. Synthesize a minimal PythonFieldDef-compatible
                    // descriptor for each.
                    if (
                      field.type === "image" ||
                      field.type === "video" ||
                      field.type === "pptx"
                    ) {
                      return (
                        <DynamicField
                          key={field.key}
                          field={{
                            key: field.key,
                            label: field.label,
                            type: field.type === "image" ? "photo" : field.type,
                          }}
                          value={draft[field.key]}
                          onChange={(v) => handleFieldChange(field.key, v)}
                          chapterId={chapterId}
                          slideId={slide.id}
                          disabled={isCopy}
                        />
                      );
                    }
                    return (
                      <div key={field.key} className="flex flex-col gap-1.5">
                        <Label htmlFor={`field-${field.key}`}>{field.label}</Label>
                        {field.type === "textarea" ? (
                          <Textarea
                            id={`field-${field.key}`}
                            value={(draft[field.key] as string) ?? ""}
                            onChange={(e) => handleFieldChange(field.key, e.target.value)}
                            disabled={isCopy}
                          />
                        ) : field.type === "toggle" ? (
                          <Switch
                            id={`field-${field.key}`}
                            checked={
                              // Toggle defaults to ON unless config explicitly
                              // stores "false" (mirrors python-pptx full_slide
                              // boolean handling).
                              (draft[field.key] as string | boolean | undefined) === false ||
                              (draft[field.key] as string | undefined) === "false"
                                ? false
                                : Boolean(draft[field.key]) || draft[field.key] === undefined
                            }
                            onCheckedChange={(v) =>
                              handleFieldChange(field.key, v ? "true" : "false")
                            }
                            disabled={isCopy}
                          />
                        ) : (
                          <Input
                            id={`field-${field.key}`}
                            value={(draft[field.key] as string) ?? ""}
                            onChange={(e) => handleFieldChange(field.key, e.target.value)}
                            disabled={isCopy}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  {schemaLoading && (
                    <div className="text-sm text-muted-foreground">
                      Loading fields…
                    </div>
                  )}
                  {schemaError && (
                    <div className="text-sm text-destructive">
                      Could not load schema: {schemaError instanceof Error ? schemaError.message : String(schemaError)}
                    </div>
                  )}
                  {!schemaLoading && !schemaError && !schema && (
                    <p className="text-sm text-muted-foreground">
                      This slide isn&apos;t editable here — its content comes from
                      designations, member data, or scheduled rules.
                    </p>
                  )}
                  {schema?.fields
                    .filter((f) => f.type !== "hidden")
                    .map((f) => (
                      <DynamicField
                        key={f.key}
                        field={f}
                        value={draft[f.key]}
                        onChange={(v) => handleFieldChange(f.key, v)}
                        chapterId={chapterId}
                        slideId={slide.id}
                        disabled={isCopy}
                      />
                    ))}
                </>
              )}
              {saveError && (
                <div role="alert" className="text-sm text-destructive border border-destructive/30 bg-destructive/10 rounded p-2">
                  {saveError}
                </div>
              )}
            </div>
            {(staticFields || schema || isReferralPastMonth) && (
              <SheetFooter>
                <Button
                  variant="outline"
                  onClick={requestClose}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSave}
                  disabled={saving || !dirty || isCopy}
                  className="cursor-pointer"
                >
                  {saving ? "Saving…" : "Save"}
                </Button>
              </SheetFooter>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
    <Dialog open={showConfirmDialog} onOpenChange={(nextOpen) => !nextOpen && cancelDiscard()}>
      <DialogContent onOpenAutoFocus={(event) => {
        event.preventDefault();
        cancelDiscardButton.current?.focus();
      }}>
        <DialogHeader>
          <DialogTitle>Discard your changes?</DialogTitle>
          <DialogDescription>Your unsaved changes will be lost.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button ref={cancelDiscardButton} variant="outline" onClick={cancelDiscard}>Cancel</Button>
          <Button variant="destructive" onClick={confirmDiscard}>Discard</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
