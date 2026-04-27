"use client";

import { useState, useRef, forwardRef, useImperativeHandle } from "react";
import { Loader2, Image as ImageIcon, Film } from "lucide-react";

type FileCategory = "photo" | "logo" | "video" | "product";

export interface FileUploadHandle {
  /** Open the native file picker. Used by MediaPreviewCard's "Replace" button. */
  openPicker: () => void;
}

interface FileUploadProps {
  token: string;
  memberId: string;
  category: FileCategory;
  index?: number;
  value: string;
  onChange: (url: string) => void;
  label?: string;
  hint?: string;
  accept?: string;
}

/**
 * Compact upload control used inside <MediaPreviewCard/>. Renders a dashed-
 * border button that opens the native file picker, plus a hidden <input
 * type="file"> and an inline error line. The card around it is responsible
 * for showing the format-aware preview and the Replace/Remove overlay.
 *
 * History note: this component used to ship a standard "all-in-one" mode
 * (image/video preview baked in, hover-to-remove, etc.). After the Task 4
 * MediaPreviewCard swap, no caller used standard mode any more. The dead
 * mode was removed in 2026-04-27 (commit message: "remove FileUpload's
 * now-dead standard mode") to drop ~100 lines of maintenance liability and
 * one no-img-element lint warning. If you ever need the old behaviour back,
 * resurrect it from git history rather than re-inferring it from the
 * MediaPreviewCard wrapper — the standard mode handled local-preview
 * cleanup and load-state semantics that aren't in MediaPreviewCard.
 */
export const FileUpload = forwardRef<FileUploadHandle, FileUploadProps>(
  function FileUpload(
    { token, memberId, category, index, value, onChange, label, hint, accept },
    ref,
  ) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [localPreview, setLocalPreview] = useState<string | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    useImperativeHandle(ref, () => ({
      openPicker: () => inputRef.current?.click(),
    }));

    const defaultAccept = {
      photo: "image/jpeg,image/png,image/webp,image/svg+xml",
      logo: "image/jpeg,image/png,image/webp,image/svg+xml",
      video: "video/mp4,video/webm,video/quicktime",
      product: "image/jpeg,image/png,image/webp,image/gif",
    }[category];

    async function handleFile(file: File) {
      setError("");
      setLoading(true);

      // Hold a local preview URL for the duration of the upload so the
      // MediaPreviewCard wrapper can show *something* the moment the user
      // picks a file. We don't render it ourselves, but parents that wrap
      // the value with their own preview pick up the new value once the
      // server URL replaces it.
      const previewUrl = URL.createObjectURL(file);
      setLocalPreview(previewUrl);

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("memberId", memberId);
        formData.append("category", category);
        if (index !== undefined) formData.append("index", String(index));

        const res = await fetch(`/api/public/${token}/upload`, {
          method: "POST",
          body: formData,
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Upload failed");
        }

        const { url } = await res.json();
        onChange(url);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Upload failed");
        setLocalPreview(null);
      } finally {
        setLoading(false);
        // Revoke the local object URL once the server URL is in place. We
        // don't render it, but holding it would leak browser memory.
        if (previewUrl) {
          // Defer one tick so any consumer that DID render it has a chance
          // to swap to the server URL first.
          setTimeout(() => URL.revokeObjectURL(previewUrl), 0);
        }
      }
    }

    const isVideo = category === "video";
    const hasValue = !!value || !!localPreview;

    return (
      <div>
        {label && (
          <label className="block text-sm font-medium text-foreground mb-1.5">
            {label}
          </label>
        )}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={loading}
          className="w-full rounded-xl border-2 border-dashed border-border hover:border-primary/40 bg-card hover:bg-primary/5 transition-colors p-4 min-h-[120px] flex flex-col items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {loading ? (
            <Loader2 className="w-6 h-6 text-primary animate-spin" />
          ) : isVideo ? (
            <Film className="w-6 h-6 text-muted-foreground" />
          ) : (
            <ImageIcon className="w-6 h-6 text-muted-foreground" />
          )}
          <span className="text-sm text-muted-foreground">
            {loading ? "Uploading..." : hasValue ? "Replace file" : "Click to upload"}
          </span>
          {hint && !loading && (
            <span className="text-[11px] text-muted-foreground text-center leading-tight">
              {hint}
            </span>
          )}
        </button>

        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={accept || defaultAccept}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
            if (inputRef.current) inputRef.current.value = "";
          }}
        />

        {error && <p className="mt-1.5 text-xs text-destructive">{error}</p>}
      </div>
    );
  },
);
