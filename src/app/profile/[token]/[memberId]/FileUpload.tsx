"use client";

import { useState, useRef, forwardRef, useImperativeHandle } from "react";
import { X, Loader2, Image as ImageIcon, Film } from "lucide-react";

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
  /**
   * When true, render only the upload control (no built-in preview / value display).
   * The parent (e.g. MediaPreviewCard) is responsible for rendering the preview
   * and Replace/Remove affordances.
   */
  compact?: boolean;
}

/**
 * Convert upload path to serveable URL
 * /uploads/chapterId/memberId/photo-v1.jpg → /api/uploads/chapterId/memberId/photo-v1.jpg
 */
function toServeUrl(uploadPath: string): string {
  if (!uploadPath) return "";
  if (uploadPath.startsWith("/api/")) return uploadPath;
  if (uploadPath.startsWith("/uploads/")) {
    return `/api${uploadPath}`;
  }
  return uploadPath;
}

export const FileUpload = forwardRef<FileUploadHandle, FileUploadProps>(function FileUpload(
  {
    token,
    memberId,
    category,
    index,
    value,
    onChange,
    label,
    hint,
    accept,
    compact = false,
  },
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

    // Create instant local preview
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
      // Keep local preview until server URL loads
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
      setLocalPreview(null);
    } finally {
      setLoading(false);
    }
  }

  function handleRemove() {
    if (localPreview) {
      URL.revokeObjectURL(localPreview);
      setLocalPreview(null);
    }
    onChange("");
    if (inputRef.current) inputRef.current.value = "";
  }

  const isVideo = category === "video";
  const hasValue = !!value || !!localPreview;
  const displayUrl = localPreview || toServeUrl(value);

  // ── Compact mode ────────────────────────────────────────────────────────
  // Used by MediaPreviewCard, which renders its own format-aware preview.
  // We render only the upload affordance (a smaller dashed-border button or
  // a loading spinner) plus the hidden file input + error text.
  if (compact) {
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

        {error && (
          <p className="mt-1.5 text-xs text-destructive">{error}</p>
        )}
      </div>
    );
  }

  // ── Standard mode (legacy, all-in-one) ──────────────────────────────────
  return (
    <div>
      {label && (
        <label className="block text-sm font-medium text-foreground mb-1.5">
          {label}
        </label>
      )}

      {hasValue ? (
        <div className="relative group rounded-xl overflow-hidden border border-border bg-muted">
          {isVideo ? (
            <video
              src={displayUrl}
              controls
              className="w-full max-h-64 bg-black"
              preload="metadata"
            >
              Your browser does not support the video tag.
            </video>
          ) : (
            <div className="relative aspect-[4/3] max-h-48 bg-card flex items-center justify-center">
              <img
                src={displayUrl}
                alt={label || "Upload"}
                className="max-w-full max-h-full object-contain"
                onLoad={() => {
                  // Once server image loads, revoke local preview
                  if (localPreview && value) {
                    URL.revokeObjectURL(localPreview);
                    setLocalPreview(null);
                  }
                }}
              />
              {loading && (
                <div className="absolute inset-0 bg-white/70 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 text-primary animate-spin" />
                </div>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={handleRemove}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors opacity-0 group-hover:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            style={{ opacity: undefined }}
            title="Remove"
          >
            <X className="w-4 h-4" />
          </button>
          {/* Always-visible remove on mobile */}
          <button
            type="button"
            onClick={handleRemove}
            className="sm:hidden absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white"
            title="Remove"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={loading}
          className="w-full rounded-xl border-2 border-dashed border-border hover:border-primary/40 bg-card hover:bg-primary/5 transition-all p-6 flex flex-col items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-wait"
        >
          {loading ? (
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
          ) : isVideo ? (
            <Film className="w-8 h-8 text-muted-foreground" />
          ) : (
            <ImageIcon className="w-8 h-8 text-muted-foreground" />
          )}
          <span className="text-sm text-muted-foreground">
            {loading ? "Uploading..." : "Click to upload"}
          </span>
          {hint && !loading && (
            <span className="text-xs text-muted-foreground">{hint}</span>
          )}
        </button>
      )}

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

      {error && (
        <p className="mt-1.5 text-xs text-destructive">{error}</p>
      )}
    </div>
  );
});
