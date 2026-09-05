"use client";

import { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight, Loader2, Pencil } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { isEditableContent } from "./isEditableContent";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

interface Props {
  slide: SlideDefinition | null;
  chapterId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditContent: (slide: SlideDefinition) => void;
  totalPages?: number;
}

export function SlidePreviewPanel({
  slide,
  chapterId,
  open,
  onOpenChange,
  onEditContent,
  totalPages = 1,
}: Props) {
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [videoMode, setVideoMode] = useState<"slide" | "video">("slide");

  useEffect(() => {
    setCurrentPage(1);
    setVideoMode("slide");
  }, [slide?.slideKey]);

  // Show spinner whenever the image src changes (new slide or page)
  useEffect(() => {
    if (!open || !slide) return;
    setIsLoading(true);
    setError(null);
  }, [open, slide?.slideKey, currentPage]);

  if (!slide) return null;

  const isEditable = isEditableContent(slide);
  const isVideoSlide = slide.templateKey === "video";
  const videoUrl = isVideoSlide
    ? typeof slide.config?.video_path === "string"
      ? `/api${slide.config.video_path}`
      : null
    : null;

  const previewSrc = `/api/ppt/preview-slide/${encodeURIComponent(slide.slideKey)}?chapterId=${encodeURIComponent(chapterId)}&page=${currentPage}&t=${encodeURIComponent(slide.updatedAt ?? "")}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-full">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-4 pr-8">
            <span className="truncate">{slide.label}</span>
            <div className="flex items-center gap-2">
              {isVideoSlide && videoUrl && (
                <div className="inline-flex rounded-lg border bg-muted p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setVideoMode("slide")}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      videoMode === "slide"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Slide
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoMode("video")}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                      videoMode === "video"
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Video
                  </button>
                </div>
              )}
              {isEditable && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onEditContent(slide);
                  }}
                  className="shrink-0 gap-1.5"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
              )}
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="relative flex flex-col items-center justify-center min-h-[200px] bg-muted/20 rounded-md overflow-hidden">
          {isLoading && videoMode === "slide" && (
            <div className="absolute inset-0 flex items-center justify-center bg-muted/20 z-10">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          )}
          {!isLoading && error && videoMode === "slide" && (
            <div className="text-center px-6 py-4">
              <p className="text-sm font-medium text-destructive">Preview failed</p>
              <p className="text-xs text-muted-foreground mt-1 break-all">{error}</p>
            </div>
          )}
          {videoMode === "slide" && (
            <img
              key={previewSrc}
              src={previewSrc}
              alt={slide.label}
              className="w-full h-auto rounded-md shadow"
              style={{ display: isLoading || error ? "none" : "block" }}
              onLoad={() => setIsLoading(false)}
              onError={() => {
                setIsLoading(false);
                setError("Preview failed");
              }}
            />
          )}
          {videoMode === "video" && videoUrl && (
            <div className="w-full aspect-video rounded-md overflow-hidden bg-black">
              <video
                src={videoUrl}
                controls
                className="w-full h-full object-contain"
              />
            </div>
          )}
        </div>

        {/* Page navigation — only shown for multi-page slides (e.g. Weekly Presentation, R&T) */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-3 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1 || isLoading}
              className="gap-1"
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </Button>
            <span className="text-sm text-muted-foreground tabular-nums">
              {currentPage} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages || isLoading}
              className="gap-1"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
