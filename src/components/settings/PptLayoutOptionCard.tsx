"use client";

import { useEffect, useState } from "react";
import { useChapterContext } from "@/contexts/ChapterContext";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, LayoutTemplate, CheckCircle2, Save } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  PPT_LAYOUT_OPTION_META,
  type PptLayoutOptionValue,
} from "@/lib/ppt/layout-options";
import {
  usePptLayoutOption,
  useUpdatePptLayoutOption,
} from "@/hooks/usePptLayoutOption";

/**
 * PptLayoutOptionCard — Settings surface for the chapter's deck layout
 * preset selection ("PPT Layout Options"). The chosen option becomes the
 * chapter-level chrome source at deck generation time; slides with their
 * own per-slide layout still win. CUSTOM keeps the chapter's own master
 * layouts (the Layouts editor) in charge.
 */
export function PptLayoutOptionCard({
  chapterId: chapterIdProp,
  hideSave = false,
  value,
  onChange,
}: {
  chapterId?: string;
  hideSave?: boolean;
  value?: PptLayoutOptionValue | null;
  onChange?: (value: PptLayoutOptionValue) => void;
} = {}) {
  const { selectedChapterId: contextChapterId } = useChapterContext();
  const selectedChapterId = chapterIdProp ?? contextChapterId;
  const { data, isLoading, isError } = usePptLayoutOption(
    value !== undefined ? null : selectedChapterId,
  );
  const updateOption = useUpdatePptLayoutOption();

  const [selected, setSelected] = useState<PptLayoutOptionValue | null>(value ?? null);

  useEffect(() => {
    if (value !== undefined && value !== null) {
      setSelected(value);
      return;
    }
    if (data?.pptLayoutOption) {
      setSelected(data.pptLayoutOption);
    }
  }, [data, value]);

  const handleSelect = (next: PptLayoutOptionValue) => {
    setSelected(next);
    onChange?.(next);
  };

  const handleSave = async () => {
    if (!selectedChapterId || !selected) return;
    try {
      await updateOption.mutateAsync({
        chapterId: selectedChapterId,
        pptLayoutOption: selected,
      });
      toast.success("PPT layout option saved");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save PPT layout option",
      );
    }
  };

  if (!selectedChapterId) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-muted-foreground">
            Please select a chapter to configure its PPT layout.
          </div>
        </CardContent>
      </Card>
    );
  }

  const dirty = selected !== null && data?.pptLayoutOption !== selected;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
            <LayoutTemplate className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>Presentation Layout Theme</CardTitle>
            <CardDescription>
              Choose how your generated meeting deck looks. The option applies
              to every slide that has no custom layout of its own.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="py-8 text-center text-muted-foreground">Loading...</div>
        ) : (
          <div className="space-y-4">
            <div
              role="radiogroup"
              aria-label="PPT layout option"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              {PPT_LAYOUT_OPTION_META.map((option) => {
                const isSelected = selected === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => handleSelect(option.value)}
                    disabled={isLoading || updateOption.isPending}
                    className={cn(
                      "flex flex-col gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer group",
                      "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                      "disabled:cursor-not-allowed disabled:opacity-60",
                      isSelected
                        ? "border-primary bg-primary/5 ring-1 ring-primary shadow-xs"
                        : "border-border/80 bg-card hover:bg-muted/40 hover:border-border",
                    )}
                  >
                    {/* Mini deck preview */}
                    <span
                      aria-hidden="true"
                      className="block h-14 w-full overflow-hidden rounded-lg border border-border shadow-2xs"
                      style={{ backgroundColor: option.swatch.background }}
                    >
                      <span
                        className="block h-2.5 w-full"
                        style={{ backgroundColor: option.swatch.accent }}
                      />
                      <span className="block px-2.5 pt-2">
                        <span
                          className="block h-1.5 w-3/4 rounded-sm opacity-80"
                          style={{ backgroundColor: option.swatch.accent }}
                        />
                        <span
                          className="mt-1.5 block h-1 w-1/2 rounded-sm opacity-50"
                          style={{ backgroundColor: option.swatch.accent }}
                        />
                      </span>
                    </span>
                    <span className="space-y-1">
                      <span className="flex items-center justify-between text-sm font-semibold text-foreground">
                        {option.label}
                        {isSelected && (
                          <CheckCircle2 className="h-4 w-4 text-primary shrink-0 ml-1.5" />
                        )}
                      </span>
                      <span className="block text-xs text-muted-foreground leading-relaxed">
                        {option.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {isError && value === undefined && (
              <p className="text-sm text-destructive" role="alert">
                Could not load the current layout option. Try refreshing the page.
              </p>
            )}

            {!hideSave && (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 mt-6 border-t border-border">
                <p className="text-xs text-muted-foreground">
                  Slides with custom layouts keep their styling. &ldquo;Custom Layout&rdquo; uses designs from the Layouts editor.
                </p>
                <Button
                  onClick={handleSave}
                  disabled={!dirty || isLoading || updateOption.isPending}
                  className="gap-2 shrink-0 cursor-pointer"
                >
                  {updateOption.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save Layout Theme
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
