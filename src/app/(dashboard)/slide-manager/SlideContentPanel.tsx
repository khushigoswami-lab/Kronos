"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useSchemaForSlide } from "@/hooks/useSlideSchemas";
import {
  useUpdateSlide,
  type SlideDefinition,
} from "@/hooks/useSlideDefinitions";
import { DynamicField } from "./fields";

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
  const { schema, isLoading: schemaLoading, error: schemaError } =
    useSchemaForSlide(slide?.slideKey);
  const updateSlide = useUpdateSlide(chapterId);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const saving = updateSlide.isPending;

  // Reset draft when the open slide changes OR when the panel reopens
  useEffect(() => {
    if (slide && open) {
      const config = (slide.config as Record<string, unknown>) ?? {};
      setDraft(config);
      setDirty(false);
      setSaveError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide?.id, open]);

  const handleFieldChange = useCallback((key: string, value: unknown) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
  }, []);

  async function handleSave() {
    if (!slide) return;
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
      onSaved?.({ id: slide.id, config: payload });
      onOpenChange(false);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Save failed");
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-[480px] overflow-y-auto"
      >
        {slide && (
          <>
            <SheetHeader>
              <SheetTitle>{slide.label}</SheetTitle>
              <div className="flex gap-2 items-center text-xs mt-1">
                <Badge variant="outline">{slide.templateKey}</Badge>
                {dirty && <Badge variant="secondary">Unsaved</Badge>}
              </div>
            </SheetHeader>
            <div className="px-4 py-6 space-y-6">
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
                    disabled={saving}
                  />
                ))}
              {saveError && (
                <div className="text-sm text-destructive border border-destructive/30 bg-destructive/10 rounded p-2">
                  {saveError}
                </div>
              )}
            </div>
            {schema && (
              <SheetFooter>
                <Button
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={saving}
                  className="cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleSave}
                  disabled={saving || !dirty}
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
  );
}
