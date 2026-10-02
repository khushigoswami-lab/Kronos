"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FilmIcon, Loader2, RefreshCw, Trash2, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FieldProps } from "./types";
import { uploadVideoWithCompression, waitForSlideVideoTranscode } from "./upload";
import { shouldCompress } from "./compress-video";
import {
  VIDEO_MAX_BYTES,
  COMPRESS_WARN_THRESHOLD_BYTES,
} from "@/lib/uploads/slide-content-upload";
import { formatUploadCap } from "./formatUploadCap";

const ACCEPT = "video/mp4,video/webm,video/quicktime";
// HELP_TEXT is derived from the cap constants so a future bump in
// slide-content-upload.mjs propagates to the UI without an extra edit.
const HELP_TEXT = `MP4, WebM, MOV. Up to ${formatUploadCap(VIDEO_MAX_BYTES)} (over ${formatUploadCap(COMPRESS_WARN_THRESHOLD_BYTES)} will be auto-compressed to ~5 Mbps).`;

function formatSize(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function VideoUploadField({
  field,
  value,
  onChange,
  error,
  chapterId,
  slideId,
  disabled,
}: FieldProps<string>) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [compressing, setCompressing] = useState(false);
  const [compressProgress, setCompressProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [transcoded, setTranscoded] = useState(false);
  const [originalSize, setOriginalSize] = useState<number | undefined>(undefined);
  const [finalSize, setFinalSize] = useState<number | undefined>(undefined);
  const [optimizedPreview, setOptimizedPreview] = useState<{ source: string; url: string } | null>(null);
  const transcodeAbortRef = useRef<AbortController | null>(null);

  const url = value ?? field.default ?? "";
  const sourceVersionRef = useRef(url);
  const filename = url ? url.split("/").pop() ?? url : "";

  useEffect(() => {
    if (sourceVersionRef.current !== url) {
      transcodeAbortRef.current?.abort();
      sourceVersionRef.current = url;
      setOptimizedPreview((current) => current?.source === url ? current : null);
    }
  }, [url]);

  useEffect(() => {
    transcodeAbortRef.current?.abort();
    sourceVersionRef.current = url;
    setOptimizedPreview(null);
  }, [chapterId, slideId]);

  useEffect(() => () => transcodeAbortRef.current?.abort(), []);

  const triggerPicker = () => {
    if (disabled || busy) return;
    inputRef.current?.click();
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    setProgress(0);
    setCompressProgress(0);
    setCompressing(shouldCompress(file.size));
    setUploadError(null);
    setOriginalSize(file.size);
    setFinalSize(file.size);
    setTranscoded(false);
    try {
      const result = await uploadVideoWithCompression({
        chapterId,
        slideId,
        fieldKey: field.key,
        file,
        isVideo: true,
        onCompressProgress: (pct) => {
          setCompressProgress(pct);
          if (pct >= 100) setCompressing(false);
        },
        onProgress: (pct) => {
          // First non-zero upload progress means compression is done.
          if (pct > 0) setCompressing(false);
          setProgress(pct);
        },
      });
      const sourceFileUrl = result.sourceFileUrl ?? result.fileUrl;
      transcodeAbortRef.current?.abort();
      sourceVersionRef.current = sourceFileUrl;
      onChange(sourceFileUrl);
      if (typeof result.size === "number") setFinalSize(result.size);
      if (result.transcoded) setTranscoded(true);
      if (result.transcodeReceipt?.jobId) {
        const controller = new AbortController();
        transcodeAbortRef.current = controller;
        void waitForSlideVideoTranscode({
          chapterId,
          slideId,
          sourceFileUrl,
          jobId: result.transcodeReceipt.jobId,
          signal: controller.signal,
        }).then((status) => {
          if (
            !controller.signal.aborted &&
            status?.status === "READY" &&
            status.previewUrl &&
            sourceVersionRef.current === sourceFileUrl
          ) {
            setOptimizedPreview({ source: sourceFileUrl, url: status.previewUrl });
          }
        });
      }
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      setProgress(0);
      setCompressProgress(0);
      setCompressing(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = () => {
    if (disabled || busy) return;
    transcodeAbortRef.current?.abort();
    sourceVersionRef.current = "";
    setOptimizedPreview(null);
    onChange("");
    setUploadError(null);
    setTranscoded(false);
    setOriginalSize(undefined);
    setFinalSize(undefined);
  };

  const displayedError = error ?? uploadError ?? undefined;

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {field.label}
      </Label>

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        disabled={disabled || busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
        aria-describedby={displayedError ? `${id}-error` : `${id}-help`}
      />

      {url && !busy ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3">
          <video
            src={optimizedPreview?.source === url ? optimizedPreview.url : url}
            controls
            preload="metadata"
            className="max-h-48 w-full rounded bg-black"
          />
          <p className="text-xs text-muted-foreground truncate" title={filename}>
            {filename}
          </p>
          {transcoded && originalSize && finalSize ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Auto-compressed from {formatSize(originalSize)} to {formatSize(finalSize)}
              {originalSize > 0
                ? ` (${Math.round((1 - finalSize / originalSize) * 100)}% smaller)`
                : ""}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={triggerPicker}
              disabled={disabled || busy}
              className="cursor-pointer min-h-[44px] sm:min-h-0"
              aria-label="Replace video"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Replace
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemove}
              disabled={disabled || busy}
              className="cursor-pointer text-destructive hover:text-destructive min-h-[44px] sm:min-h-0"
              aria-label="Remove video"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </Button>
          </div>
        </div>
      ) : busy ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>
              {compressing
                ? `Compressing video… ${compressProgress}%`
                : `Uploading… ${progress}%`}
            </span>
          </div>
          <Progress
            value={compressing ? compressProgress : progress}
            aria-label={compressing ? "Compression progress" : "Upload progress"}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={triggerPicker}
          disabled={disabled || busy}
          aria-label="Upload video"
          aria-describedby={`${id}-help`}
          className={cn(
            "flex w-full flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-input",
            "px-4 py-6 text-sm text-muted-foreground transition-colors",
            "hover:border-primary hover:bg-accent/40",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            "disabled:cursor-not-allowed disabled:opacity-50",
            "cursor-pointer min-h-[88px]"
          )}
        >
          <FilmIcon className="h-5 w-5" aria-hidden="true" />
          <span>Click to upload video</span>
        </button>
      )}

      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        {HELP_TEXT}
      </p>
      {displayedError && (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {displayedError}
        </p>
      )}
    </div>
  );
}
