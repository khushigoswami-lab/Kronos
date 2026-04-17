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
import { Loader2, Presentation } from "lucide-react";
import { toast } from "sonner";
import {
  useChapterSettings,
  useUpdateChapterSettings,
} from "@/hooks/useChapterSettings";

const DEFAULT_MAX_PER_SLIDE = 8;
const MIN_MAX_PER_SLIDE = 1;
const MAX_MAX_PER_SLIDE = 50;

export function ChapterPPTDefaultsTab() {
  const { selectedChapterId } = useChapterContext();
  const { data: settings, isLoading } = useChapterSettings(selectedChapterId);
  const updateSettings = useUpdateChapterSettings();

  const [maxPerSlide, setMaxPerSlide] = useState<string>(
    String(DEFAULT_MAX_PER_SLIDE)
  );

  // Sync local input state when the query resolves or the chapter changes.
  useEffect(() => {
    if (settings && typeof settings.maxPerSlide === "number") {
      setMaxPerSlide(String(settings.maxPerSlide));
    } else {
      setMaxPerSlide(String(DEFAULT_MAX_PER_SLIDE));
    }
  }, [settings, selectedChapterId]);

  const handleSave = async () => {
    if (!selectedChapterId) return;
    const parsed = Number(maxPerSlide);
    if (
      !Number.isInteger(parsed) ||
      parsed < MIN_MAX_PER_SLIDE ||
      parsed > MAX_MAX_PER_SLIDE
    ) {
      toast.error(
        `Max members per slide must be an integer between ${MIN_MAX_PER_SLIDE} and ${MAX_MAX_PER_SLIDE}`
      );
      return;
    }
    try {
      await updateSettings.mutateAsync({
        chapterId: selectedChapterId,
        data: { maxPerSlide: parsed },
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
        <div className="flex items-center gap-2">
          <Presentation className="h-5 w-5 text-primary" />
          <div>
            <CardTitle>PPT Slide Defaults</CardTitle>
            <CardDescription>
              Defaults applied to newly created roles. Existing roles keep their
              own configured values.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="py-8 text-center text-muted-foreground">Loading...</div>
        ) : (
          <div className="space-y-4 max-w-sm">
            <div className="space-y-2">
              <Label htmlFor="maxPerSlide">Default max members per slide</Label>
              <Input
                id="maxPerSlide"
                type="number"
                min={MIN_MAX_PER_SLIDE}
                max={MAX_MAX_PER_SLIDE}
                value={maxPerSlide}
                onChange={(e) => setMaxPerSlide(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                When a new role is created without an explicit value, this
                default is used. Falls back to {DEFAULT_MAX_PER_SLIDE} if unset.
              </p>
            </div>
            <Button
              onClick={handleSave}
              disabled={updateSettings.isPending}
            >
              {updateSettings.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save"
              )}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
