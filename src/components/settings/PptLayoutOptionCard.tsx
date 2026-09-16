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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, LayoutTemplate, Save } from "lucide-react";
import { toast } from "sonner";
import {
  PPT_LAYOUT_OPTION_META,
  getPptLayoutOptionMeta,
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
  const currentMeta = selected ? getPptLayoutOptionMeta(selected) : null;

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
            {/* Dropdown Selector Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <label
                  htmlFor="ppt-layout-select"
                  className="text-sm font-semibold text-foreground"
                >
                  Layout Theme
                </label>
                <p className="text-xs text-muted-foreground">
                  Select a preset design from the dropdown
                </p>
              </div>

              <div className="w-full sm:w-80">
                <Select
                  value={selected ?? ""}
                  onValueChange={(val) => handleSelect(val as PptLayoutOptionValue)}
                  disabled={isLoading || updateOption.isPending}
                >
                  <SelectTrigger
                    id="ppt-layout-select"
                    className="w-full h-10 bg-background text-sm cursor-pointer"
                  >
                    <SelectValue placeholder="Select a layout preset" />
                  </SelectTrigger>
                  <SelectContent>
                    {PPT_LAYOUT_OPTION_META.map((option) => (
                      <SelectItem
                        key={option.value}
                        value={option.value}
                        className="cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="h-3 w-3 rounded-full shrink-0 border border-border/80"
                            style={{ backgroundColor: option.swatch.accent }}
                          />
                          <span className="font-medium">{option.label}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Selected Layout Live Preview ("and there they can see") */}
            {currentMeta && (
              <div className="rounded-xl border border-border/80 bg-muted/20 p-4 transition-all">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  {/* Mini deck preview */}
                  <div
                    aria-hidden="true"
                    className="h-16 w-32 shrink-0 overflow-hidden rounded-lg border border-border shadow-2xs"
                    style={{ backgroundColor: currentMeta.swatch.background }}
                  >
                    <div
                      className="h-3 w-full"
                      style={{ backgroundColor: currentMeta.swatch.accent }}
                    />
                    <div className="p-2 space-y-1">
                      <div
                        className="h-1.5 w-3/4 rounded-xs opacity-80"
                        style={{ backgroundColor: currentMeta.swatch.accent }}
                      />
                      <div
                        className="h-1 w-1/2 rounded-xs opacity-50"
                        style={{ backgroundColor: currentMeta.swatch.accent }}
                      />
                    </div>
                  </div>

                  {/* Theme details */}
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {currentMeta.label}
                      </span>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                        Selected Theme
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {currentMeta.description}
                    </p>
                  </div>
                </div>
              </div>
            )}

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
