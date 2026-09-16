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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Presentation, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  useChapterSettings,
  useUpdateChapterSettings,
} from "@/hooks/useChapterSettings";

const DEFAULT_MAX_PER_SLIDE = 8;
const MIN_MAX_PER_SLIDE = 1;
const MAX_MAX_PER_SLIDE = 50;

const DEFAULT_CHAMPIONS_MAX_SLIDES = 2;
const MIN_MAX_SLIDES = 1;
const MAX_MAX_SLIDES = 20;

export function ChapterPPTDefaultsTab() {
  const { selectedChapterId } = useChapterContext();
  const { data: settings, isLoading } = useChapterSettings(selectedChapterId);
  const updateSettings = useUpdateChapterSettings();

  const [maxPerSlide, setMaxPerSlide] = useState<string>(
    String(DEFAULT_MAX_PER_SLIDE)
  );
  const [championsMaxSlidePages, setChampionsMaxSlidePages] = useState<string>(
    String(DEFAULT_CHAMPIONS_MAX_SLIDES)
  );

  // Sync local input state when the query resolves or the chapter changes.
  useEffect(() => {
    if (settings && typeof settings.maxPerSlide === "number") {
      setMaxPerSlide(String(settings.maxPerSlide));
    } else {
      setMaxPerSlide(String(DEFAULT_MAX_PER_SLIDE));
    }
    if (settings && typeof settings.championsMaxSlidePages === "number") {
      setChampionsMaxSlidePages(String(settings.championsMaxSlidePages));
    } else {
      setChampionsMaxSlidePages(String(DEFAULT_CHAMPIONS_MAX_SLIDES));
    }
  }, [settings, selectedChapterId]);

  const handleSave = async () => {
    if (!selectedChapterId) return;
    const parsedMax = Number(maxPerSlide);
    if (
      !Number.isInteger(parsedMax) ||
      parsedMax < MIN_MAX_PER_SLIDE ||
      parsedMax > MAX_MAX_PER_SLIDE
    ) {
      toast.error(
        `Max members per slide must be an integer between ${MIN_MAX_PER_SLIDE} and ${MAX_MAX_PER_SLIDE}`
      );
      return;
    }
    const parsedChampions = Number(championsMaxSlidePages);
    if (
      !Number.isInteger(parsedChampions) ||
      parsedChampions < MIN_MAX_SLIDES ||
      parsedChampions > MAX_MAX_SLIDES
    ) {
      toast.error(
        `Champions max slides must be an integer between ${MIN_MAX_SLIDES} and ${MAX_MAX_SLIDES}`
      );
      return;
    }
    try {
      await updateSettings.mutateAsync({
        chapterId: selectedChapterId,
        data: {
          maxPerSlide: parsedMax,
          championsMaxSlidePages: parsedChampions,
        },
      });
      toast.success("PPT defaults saved");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to save PPT defaults"
      );
    }
  };

  if (!selectedChapterId) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center text-muted-foreground">
            Please select a chapter to configure PPT defaults.
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
            <Presentation className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>PPT Slide Defaults</CardTitle>
            <CardDescription>
              Chapter-wide PPT member split rules and presentation capacity limits
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="py-8 text-center text-muted-foreground">Loading...</div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-2xl">
              <div className="space-y-2">
                <Label htmlFor="maxPerSlide" className="font-medium">Default max members per slide</Label>
                <Input
                  id="maxPerSlide"
                  type="number"
                  min={MIN_MAX_PER_SLIDE}
                  max={MAX_MAX_PER_SLIDE}
                  value={maxPerSlide}
                  onChange={(e) => setMaxPerSlide(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Applied when a new role is created without an explicit value. Default is {DEFAULT_MAX_PER_SLIDE}.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="championsMaxSlidePages" className="font-medium">
                  Champions max slides (overflow cap)
                </Label>
                <Input
                  id="championsMaxSlidePages"
                  type="number"
                  min={MIN_MAX_SLIDES}
                  max={MAX_MAX_SLIDES}
                  value={championsMaxSlidePages}
                  onChange={(e) => setChampionsMaxSlidePages(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Used for Champion of the Month when role has no override. Default is {DEFAULT_CHAMPIONS_MAX_SLIDES}.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-border/80 bg-muted/20 text-xs text-muted-foreground flex items-start gap-3 max-w-2xl">
              <Sparkles className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-foreground">How Presentation Defaults Work</p>
                <p>
                  These defaults govern automatic slide pagination across weekly meeting decks. Per-role overrides can still be configured individually under <strong>Assignments &rarr; Role Settings</strong>.
                </p>
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-border">
              <Button onClick={handleSave} disabled={updateSettings.isPending} className="gap-2">
                {updateSettings.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save PPT Defaults
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
