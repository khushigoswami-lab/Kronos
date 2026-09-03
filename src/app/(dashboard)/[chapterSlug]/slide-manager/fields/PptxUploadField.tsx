"use client";

import { useId, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Presentation, Loader2, RefreshCw, Trash2, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FieldProps } from "./types";
import { uploadFileWithProgress } from "./upload";
import {
  PPTX_MAX_BYTES,
  COMPRESS_WARN_THRESHOLD_BYTES,
} from "@/lib/uploads/slide-content-upload";
import { formatUploadCap } from "./formatUploadCap";

const ACCEPT =
  ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation";
// Derived from cap constants — single source of truth.
const HELP_TEXT = `PowerPoint .pptx only. Up to ${formatUploadCap(PPTX_MAX_BYTES)} (over ${formatUploadCap(COMPRESS_WARN_THRESHOLD_BYTES)} will be auto-compressed).`;

function formatSize(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PptxUploadField({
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
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastSize, setLastSize] = useState<number | undefined>(undefined);
  const [compressed, setCompressed] = useState(false);
  const [originalSize, setOriginalSize] = useState<number | undefined>(undefined);

  const url = value ?? field.default ?? "";
  const filename = url ? url.split("/").pop() ?? url : "";

  const triggerPicker = () => {
    if (disabled || busy) return;
    inputRef.current?.click();
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    setProgress(0);
    setUploadError(null);
    setLastSize(file.size);
    setOriginalSize(file.size);
    setCompressed(false);
    try {
      const result = await uploadFileWithProgress({
        chapterId,
        slideId,
        fieldKey: field.key,
        file,
        onProgress: setProgress,
      });
      onChange(result.fileUrl);
      // Server returns compressed=true + smaller size when /compress-pptx
      // shrunk the deck. Show this so the user knows the file on disk
      // isn't the same size as what they uploaded.
      if (typeof result.size === "number") setLastSize(result.size);
      if (result.compressed) setCompressed(true);
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      setProgress(0);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = () => {
    if (disabled || busy) return;
    onChange("");
    setUploadError(null);
    setLastSize(undefined);
    setOriginalSize(undefined);
    setCompressed(false);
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
          <div className="flex items-center gap-2">
            <Presentation className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
            <p className="text-sm truncate flex-1" title={filename}>
              {filename}
            </p>
            {lastSize ? (
              <span className="text-xs text-muted-foreground shrink-0">{formatSize(lastSize)}</span>
            ) : null}
          </div>
          {compressed && originalSize && lastSize ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Auto-compressed from {formatSize(originalSize)} to {formatSize(lastSize)}
              {originalSize > 0
                ? ` (${Math.round((1 - lastSize / originalSize) * 100)}% smaller)`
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
              aria-label="Replace presentation"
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
              aria-label="Remove presentation"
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
            <span>Uploading… {progress}%</span>
          </div>
          <Progress value={progress} aria-label="Upload progress" />
        </div>
      ) : (
        <button
          type="button"
          onClick={triggerPicker}
          disabled={disabled || busy}
          aria-label="Upload .pptx"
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
          <Presentation className="h-5 w-5" aria-hidden="true" />
          <span>Click to upload .pptx</span>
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
