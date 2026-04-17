"use client";

import { useState, useEffect, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetFooter,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useSchemaForSlide } from "@/hooks/useSlideSchemas";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { DynamicField } from "./fields";

interface Props {
  slide: SlideDefinition | null;
  chapterId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
}

export function SlideContentPanel({
  slide,
  chapterId,
  open,
  onOpenChange,
  onSaved,
}: Props) {
  const queryClient = useQueryClient();
  const { schema, isLoading: schemaLoading, error: schemaError } =
    useSchemaForSlide(slide?.slideKey);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Reset draft when the open slide changes
  useEffect(() => {
    if (slide) {
      const config = (slide.config as Record<string, unknown>) ?? {};
      setDraft(config);
      setDirty(false);
      setSaveError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide?.id]);

  const handleFieldChange = useCallback((key: string, value: unknown) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setDirty(true);
  }, []);

  async function handleSave() {
    if (!slide) return;
    setSaving(true);
    setSaveError(null);
    try {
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
      const r = await fetch(
        `/api/chapters/${chapterId}/slide-definitions/${slide.id}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ config: payload }),
        }
      );
      if (!r.ok) {
        const text = await r.text();
        throw new Error(text || `Save failed (${r.status})`);
      }
      await queryClient.invalidateQueries({ queryKey: ["slide-definitions"] });
      onSaved?.();
      onOpenChange(false);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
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
              <SheetDescription className="flex gap-2 items-center text-xs">
                <Badge variant="outline">{slide.templateKey}</Badge>
                {dirty && <Badge variant="secondary">Unsaved</Badge>}
              </SheetDescription>
            </SheetHeader>
            <div className="px-4 py-6 space-y-6">
              {schemaLoading && (
                <div className="text-sm text-muted-foreground">
                  Loading fields…
                </div>
              )}
              {schemaError && (
                <div className="text-sm text-red-600">
                  Could not load schema: {String(schemaError)}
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
                <div className="text-sm text-red-600 border border-red-200 bg-red-50 rounded p-2">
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
