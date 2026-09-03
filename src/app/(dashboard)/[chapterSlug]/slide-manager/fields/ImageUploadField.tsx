"use client";

import { useId, useRef, useState } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { FieldProps } from "./types";
import { uploadFile } from "./upload";
import { IMAGE_MAX_BYTES } from "@/lib/uploads/slide-content-upload";
import { formatUploadCap } from "./formatUploadCap";

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif";
// Help text is derived from the cap constants in slide-content-upload.mjs
// so the UI never desyncs from the real validator (C21: 50 MB, was 10 MB).
const HELP_TEXT = `JPG, PNG, WebP, GIF. Up to ${formatUploadCap(IMAGE_MAX_BYTES)}.`;

export function ImageUploadField({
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
  const [uploadError, setUploadError] = useState<string | null>(null);

  const url = value ?? field.default ?? "";
  const filename = url ? url.split("/").pop() ?? url : "";

  const triggerPicker = () => {
    if (disabled || busy) return;
    inputRef.current?.click();
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    setUploadError(null);
    try {
      const result = await uploadFile({
        chapterId,
        slideId,
        fieldKey: field.key,
        file,
      });
      onChange(result.fileUrl);
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = () => {
    if (disabled || busy) return;
    onChange("");
    setUploadError(null);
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

      {url ? (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-3">
          <div className="relative w-full max-h-32 overflow-hidden rounded">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={field.label}
              className="max-h-32 w-auto rounded object-contain"
            />
          </div>
          <p className="text-xs text-muted-foreground truncate" title={filename}>
            {filename}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={triggerPicker}
              disabled={disabled || busy}
              className="cursor-pointer min-h-[44px] sm:min-h-0"
              aria-label="Replace image"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Replace
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleRemove}
              disabled={disabled || busy}
              className="cursor-pointer text-destructive hover:text-destructive min-h-[44px] sm:min-h-0"
              aria-label="Remove image"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={triggerPicker}
          disabled={disabled || busy}
          aria-label="Upload image"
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
          {busy ? (
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          ) : (
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
          )}
          <span>{busy ? "Uploading…" : "Click to upload image"}</span>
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
