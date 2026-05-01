"use client";

/**
 * MediaPreviewCard
 *
 * Format-aware "what you upload is what gets printed" preview card. Wraps
 * <FileUpload> and renders a category-specific preview frame next to the
 * upload control:
 *
 *   - photo   → 3.8/4.5 portrait crop (matches single-person PPT slide layout
 *               at ppt-service/templates_person.py:140-145; uses object-cover
 *               so the member sees the actual crop, not the un-cropped source).
 *   - logo    → 3/2 white card with object-contain (logos are designed for
 *               white backgrounds in the PPT template; padded so transparent /
 *               square logos breathe).
 *   - video   → 16/9 inline HTML5 player on a black backdrop.
 *   - product → 2/4 grid of square thumbnails up to maxItems; each populated
 *               tile opens a Radix Dialog lightbox at full size.
 *
 * Layout:
 *   - Mobile (< sm): stacked — upload on top, preview below (both visible so
 *     the member sees the crop while choosing the file).
 *   - sm and up: 2-column grid — upload left, preview right.
 *
 * This is a pure presentational component; all upload state (loading, error)
 * lives inside FileUpload. The Replace control re-uses FileUpload's own hidden
 * <input type="file"> via a ref handle; Remove just calls onChange("").
 */

import { useRef, useState, useCallback, forwardRef } from "react";
import {
  Image as ImageIcon,
  Film,
  RefreshCw,
  X,
  Maximize2,
  Upload,
  Loader2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { FileUpload, type FileUploadHandle } from "./FileUpload";
import { PhotoPositioner } from "./PhotoPositioner";
import {
  PhotoCurrentVsProposed,
  type PhotoSnapshot,
} from "./PhotoCurrentVsProposed";

type SingleMediaCategory = "photo" | "logo" | "video";
type MediaCategory = SingleMediaCategory | "product";

interface CommonProps {
  token: string;
  memberId: string;
  label?: string;
  hint?: string;
  /** Visual marker only (red asterisk); validation happens elsewhere. */
  required?: boolean;
}

interface SingleMediaProps extends CommonProps {
  category: SingleMediaCategory;
  value: string;
  onChange: (url: string) => void;
  /**
   * Photo crop positioning — only consumed by the `category="photo"` branch
   * (PhotoPositioner). Other categories ignore these props. NULL on all
   * three = render exactly like before (centered, fit-cover, no zoom).
   */
  photoCropX?: number | null;
  photoCropY?: number | null;
  photoCropZoom?: number | null;
  onCropChange?: (crop: { x: number; y: number; zoom: number }) => void;
  /**
   * Snapshot of the live MemberProfile photo at form-load time. Drives the
   * two-pane Current vs Proposed view in the photo branch. Pass `null` for
   * a first-time member (renders single editable pane only). Other media
   * categories ignore this prop.
   */
  originalPhoto?: PhotoSnapshot | null;
}

interface ProductMediaProps extends CommonProps {
  category: "product";
  values: string[];
  onChangeMulti: (urls: string[]) => void;
  /** Max number of tiles. Defaults to 8. */
  maxItems?: number;
}

export type MediaPreviewCardProps = SingleMediaProps | ProductMediaProps;

/**
 * Convert upload path to serveable URL.
 * Mirrors FileUpload's internal helper so previews work whether the value is
 * a stored upload path (/uploads/...) or already a serve URL (/api/uploads/...).
 */
function toServeUrl(uploadPath: string): string {
  if (!uploadPath) return "";
  if (uploadPath.startsWith("/api/")) return uploadPath;
  if (uploadPath.startsWith("/uploads/")) return `/api${uploadPath}`;
  return uploadPath;
}

/**
 * Pure helper extracted for unit testing — returns the Tailwind classes for
 * the preview frame for a given category. Kept outside the component so it can
 * be tested without rendering React.
 */
export function getPreviewFrameClasses(category: MediaCategory): string {
  switch (category) {
    case "photo":
      // Mirrors ppt-service single-person slide photo (3.8" x 4.5"). Use
      // object-cover on the <img> below so members see the actual crop.
      return "aspect-[3.8/4.5] rounded-2xl bg-muted shadow-sm overflow-hidden";
    case "logo":
      // White card matches BNI/PPT background; object-contain preserves the
      // brand mark; p-4 gives transparent / square logos breathing room.
      return "aspect-[3/2] rounded-2xl bg-white border border-border shadow-sm overflow-hidden p-4 flex items-center justify-center";
    case "video":
      // 16:9 black backdrop, like a video player.
      return "aspect-video rounded-2xl bg-black shadow-sm overflow-hidden";
    case "product":
      // The product grid renders its own per-tile frames; this branch is
      // unused in practice but kept exhaustive for type safety.
      return "rounded-2xl bg-muted shadow-sm overflow-hidden";
  }
}

/** Tiny circular control (Replace / Remove) overlaid on top-right of preview. */
function OverlayButton({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="p-1.5 rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 cursor-pointer"
    >
      {children}
    </button>
  );
}

/** Empty placeholder shown inside the preview frame when no value is set. */
function EmptyPreviewPlaceholder({ category }: { category: SingleMediaCategory }) {
  const Icon = category === "video" ? Film : ImageIcon;
  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-muted-foreground">
      <Icon className="w-8 h-8 opacity-60" aria-hidden="true" />
      <span className="text-xs">Preview will appear here</span>
    </div>
  );
}

export function MediaPreviewCard(props: MediaPreviewCardProps) {
  if (props.category === "product") {
    return <ProductGridCard {...props} />;
  }
  return <SingleMediaCard {...props} />;
}

// ─── Single-media card (photo / logo / video) ──────────────────────────────

function SingleMediaCard({
  token,
  memberId,
  category,
  value,
  onChange,
  label,
  hint,
  required,
  photoCropX,
  photoCropY,
  photoCropZoom,
  onCropChange,
  originalPhoto,
}: SingleMediaProps) {
  const uploadRef = useRef<FileUploadHandle>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const hasValue = !!value;
  const displayUrl = toServeUrl(value);
  const altText = label
    ? `${label} preview`
    : category === "photo"
      ? "Member photo preview"
      : category === "logo"
        ? "Company logo preview"
        : "Video preview";

  function handleReplace() {
    uploadRef.current?.openPicker();
  }

  function handleRemove() {
    onChange("");
  }

  // Photo branch is handled by a dedicated wrapper that owns its own card
  // shell (Current vs Proposed two-pane). Render that path early so the
  // logo/video/EmptyPreviewPlaceholder shell below stays focused on those
  // categories. We still mount the FileUpload (visually hidden) so the
  // picker is available — uploadRef.openPicker() is what Replace / Add
  // photo trigger.
  if (category === "photo") {
    return (
      <>
        <PhotoCurrentVsProposed
          token={token}
          memberId={memberId}
          original={originalPhoto ?? null}
          url={value}
          cropX={photoCropX ?? null}
          cropY={photoCropY ?? null}
          cropZoom={photoCropZoom ?? null}
          onChange={(next) => {
            if (next.url !== value) onChange(next.url);
            onCropChange?.({
              x: next.cropX ?? 0.5,
              y: next.cropY ?? 0.5,
              zoom: next.cropZoom ?? 1,
            });
          }}
          onUploadClick={handleReplace}
          onRemove={handleRemove}
          label={label}
          hint={hint}
          required={required}
        />
        <div className="hidden">
          <FileUpload
            ref={uploadRef}
            token={token}
            memberId={memberId}
            category={category}
            value={value}
            onChange={(newUrl) => {
              // Replacing the photo with a new file → reset crop coords so a
              // stale (cropX, cropY, zoom) from the previous photo doesn't
              // make the new one look off-center. We only reset on an actual
              // URL change to a non-empty value (initial form load also fires
              // onChange with the saved url; that's not a user upload).
              if (newUrl && newUrl !== value) {
                onCropChange?.({ x: 0.5, y: 0.5, zoom: 1 });
              }
              onChange(newUrl);
            }}
          />
        </div>
      </>
    );
  }

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm p-4 sm:p-5">
      {label && (
        <div className="mb-3">
          <label className="block text-sm font-medium text-foreground">
            {label}
            {required && <span className="text-primary ml-0.5">*</span>}
          </label>
          {hint && (
            <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Upload control (left on sm+, top on mobile) */}
        <div>
          <FileUpload
            ref={uploadRef}
            token={token}
            memberId={memberId}
            category={category}
            value={value}
            onChange={onChange}
          />
        </div>

        {/* Preview frame (right on sm+, bottom on mobile) */}
        <div className="relative">
          <div
            className={getPreviewFrameClasses(category)}
            data-testid="media-preview-frame"
          >
            {hasValue ? (
              category === "video" ? (
                <video
                  src={displayUrl}
                  controls
                  preload="metadata"
                  className="w-full h-full object-contain bg-black"
                  data-testid="media-preview-video"
                >
                  Your browser does not support the video tag.
                </video>
              ) : (
                // Logo previews are click-to-zoom — same pattern as product
                // tiles. Members reported they couldn't see fine detail in
                // the small preview frame, so we expand to a full-size
                // dialog on click. (Photo branch handled separately above.)
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  data-testid="media-preview-zoom-button"
                  aria-label={`Open ${altText} at full size`}
                  className="group relative w-full h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 cursor-zoom-in"
                >
                  {/* Member-uploaded files served at runtime; next/image
                      optimization doesn't apply to dynamic upload paths. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={displayUrl}
                    alt={altText}
                    className="w-full h-full object-contain"
                    data-testid="media-preview-image"
                  />
                  <span className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                    <Maximize2
                      className="w-5 h-5 text-foreground/70 drop-shadow"
                      aria-hidden="true"
                    />
                  </span>
                </button>
              )
            ) : (
              <EmptyPreviewPlaceholder category={category} />
            )}
          </div>

          {hasValue && (
            <div className="absolute top-2 right-2 flex gap-1.5">
              <OverlayButton onClick={handleReplace} title="Replace">
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
              </OverlayButton>
              <OverlayButton onClick={handleRemove} title="Remove">
                <X className="w-4 h-4" aria-hidden="true" />
              </OverlayButton>
            </div>
          )}
        </div>
      </div>

      {/* Logo lightbox — click preview to view full-size. Only mounted for
          the logo branch (video has its own controls; photo uses
          PhotoCurrentVsProposed). */}
      {category === "logo" && (
        <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
          <DialogContent className="max-w-[90vw] sm:max-w-3xl p-0 overflow-hidden bg-white border-none">
            <DialogTitle className="sr-only">{altText}</DialogTitle>
            <DialogDescription className="sr-only">
              Full-size company logo. Press Escape to close.
            </DialogDescription>
            {hasValue && (
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={displayUrl}
                  alt={`${altText} (full size)`}
                  className="w-full max-h-[85vh] object-contain bg-white p-6"
                />
                <div className="absolute top-3 left-3 flex gap-2">
                  <OverlayButton
                    onClick={() => {
                      setLightboxOpen(false);
                      // Defer one tick so the dialog unmounts before the
                      // file picker opens — same pattern as ProductGridCard.
                      setTimeout(() => uploadRef.current?.openPicker(), 0);
                    }}
                    title="Replace"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  </OverlayButton>
                  <OverlayButton
                    onClick={() => {
                      handleRemove();
                      setLightboxOpen(false);
                    }}
                    title="Remove"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </OverlayButton>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// ─── Product grid card (multi, with lightbox) ──────────────────────────────

function ProductGridCard({
  token,
  memberId,
  values,
  onChangeMulti,
  label,
  hint,
  required,
  maxItems = 8,
}: ProductMediaProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  // One ref per slot so each tile's "Replace" can target its own input.
  const uploadRefs = useRef<Array<FileUploadHandle | null>>([]);
  // Bulk-upload: a separate hidden <input multiple> that lets the member
  // pick several photos in one OS file dialog and uploads them all to the
  // next available empty slots. Faster than clicking each tile.
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(
    null,
  );

  const setRef = useCallback(
    (i: number) => (h: FileUploadHandle | null) => {
      uploadRefs.current[i] = h;
    },
    [],
  );

  const remainingSlots = Math.max(0, maxItems - values.length);

  async function handleBulkFiles(fileList: FileList) {
    if (remainingSlots <= 0) return;
    // Cap at remaining slots; ignore any extras the member picked.
    const files = Array.from(fileList).slice(0, remainingSlots);
    if (files.length === 0) return;

    setBulkProgress({ done: 0, total: files.length });
    const newUrls: string[] = [];

    for (const file of files) {
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("memberId", memberId);
        formData.append("category", "product");
        const res = await fetch(`/api/public/${token}/upload`, {
          method: "POST",
          body: formData,
        });
        if (res.ok) {
          const { url } = (await res.json()) as { url: string };
          newUrls.push(url);
        }
      } catch {
        /* swallow per-file failures so the rest of the batch still uploads */
      }
      setBulkProgress((p) => (p ? { ...p, done: p.done + 1 } : null));
    }

    if (newUrls.length > 0) {
      onChangeMulti?.([...values, ...newUrls]);
    }
    setBulkProgress(null);
  }

  // Render exactly maxItems tiles: populated ones for indices 0..values.length,
  // then empty upload tiles up to maxItems.
  const tiles: Array<{ kind: "filled" | "empty"; index: number; url: string }> = [];
  for (let i = 0; i < maxItems; i++) {
    const url = values[i] ?? "";
    tiles.push({ kind: url ? "filled" : "empty", index: i, url });
  }

  function handleTileChange(i: number) {
    return (newUrl: string) => {
      const next = [...values];
      if (newUrl) {
        next[i] = newUrl;
      } else {
        next.splice(i, 1);
      }
      onChangeMulti?.(next);
    };
  }

  function handleRemove(i: number) {
    const next = values.filter((_, idx) => idx !== i);
    onChangeMulti?.(next);
    setLightboxIndex(null);
  }

  function handleReplaceFromLightbox(i: number) {
    setLightboxIndex(null);
    // Defer to next tick so the dialog unmounts before the file picker opens.
    setTimeout(() => uploadRefs.current[i]?.openPicker(), 0);
  }

  const lightboxUrl =
    lightboxIndex !== null ? toServeUrl(values[lightboxIndex] ?? "") : "";

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm p-4 sm:p-5">
      {label && (
        <div className="mb-3">
          <label className="block text-sm font-medium text-foreground">
            {label}
            {required && <span className="text-primary ml-0.5">*</span>}
          </label>
          {hint && (
            <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>
          )}
        </div>
      )}

      {/* Bulk upload row — picks N files in one OS dialog, fills consecutive
          empty slots. Hides itself when the grid is full. */}
      {remainingSlots > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-3 pb-3 border-b border-border/60">
          <button
            type="button"
            onClick={() => bulkInputRef.current?.click()}
            disabled={bulkProgress !== null}
            data-testid="product-bulk-upload"
            className="inline-flex items-center gap-1.5 px-3 h-10 rounded-lg bg-primary text-primary-foreground hover:bg-primary/85 transition-colors text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60 disabled:cursor-wait cursor-pointer"
          >
            {bulkProgress ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Uploading {bulkProgress.done}/{bulkProgress.total}…
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" aria-hidden="true" />
                Upload up to {remainingSlots} {remainingSlots === 1 ? "photo" : "photos"} at once
              </>
            )}
          </button>
          <p className="text-[11px] text-muted-foreground">
            JPEG, PNG, WebP, GIF — Max 10 MB each
          </p>
          <input
            ref={bulkInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void handleBulkFiles(e.target.files);
              }
              // Reset so picking the same file twice still fires onChange.
              if (bulkInputRef.current) bulkInputRef.current.value = "";
            }}
          />
        </div>
      )}

      <div
        className="grid grid-cols-2 sm:grid-cols-4 gap-2"
        data-testid="product-grid"
      >
        {tiles.map((tile) => {
          if (tile.kind === "filled") {
            return (
              <div
                key={tile.index}
                className="relative group aspect-square rounded-lg overflow-hidden bg-muted border border-border"
                data-testid="product-tile-filled"
              >
                <button
                  type="button"
                  onClick={() => setLightboxIndex(tile.index)}
                  className="absolute inset-0 w-full h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 cursor-pointer"
                  aria-label={`Open product image ${tile.index + 1} at full size`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={toServeUrl(tile.url)}
                    alt={`Product image ${tile.index + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                    <Maximize2
                      className="w-5 h-5 text-white drop-shadow"
                      aria-hidden="true"
                    />
                  </span>
                </button>
                <div className="absolute top-1.5 right-1.5 flex gap-1">
                  <OverlayButton
                    onClick={() =>
                      uploadRefs.current[tile.index]?.openPicker()
                    }
                    title="Replace"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  </OverlayButton>
                  <OverlayButton
                    onClick={() => handleRemove(tile.index)}
                    title="Remove"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </OverlayButton>
                </div>
                {/* Hidden FileUpload provides the picker for the Replace button. */}
                <div className="hidden">
                  <FileUpload
                    ref={setRef(tile.index)}
                    token={token}
                    memberId={memberId}
                    category="product"
                    index={tile.index}
                    value={tile.url}
                    onChange={handleTileChange(tile.index)}
                  />
                </div>
              </div>
            );
          }

          // Empty tile — visible dashed-border upload control.
          return (
            <div
              key={tile.index}
              className="aspect-square"
              data-testid="product-tile-empty"
            >
              <EmptyProductTile
                ref={setRef(tile.index)}
                token={token}
                memberId={memberId}
                index={tile.index}
                onChange={handleTileChange(tile.index)}
              />
            </div>
          );
        })}
      </div>

      {/* Lightbox */}
      <Dialog
        open={lightboxIndex !== null}
        onOpenChange={(open) => {
          if (!open) setLightboxIndex(null);
        }}
      >
        <DialogContent className="max-w-[90vw] sm:max-w-4xl p-0 overflow-hidden bg-black border-none">
          <DialogTitle className="sr-only">
            Product image {lightboxIndex !== null ? lightboxIndex + 1 : ""}
          </DialogTitle>
          <DialogDescription className="sr-only">
            Full-size product image. Press Escape to close.
          </DialogDescription>
          {lightboxIndex !== null && lightboxUrl && (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxUrl}
                alt={`Product image ${lightboxIndex + 1} (full size)`}
                className="w-full max-h-[85vh] object-contain bg-black"
              />
              <div className="absolute top-3 left-3 flex gap-2">
                <OverlayButton
                  onClick={() => handleReplaceFromLightbox(lightboxIndex)}
                  title="Replace"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                </OverlayButton>
                <OverlayButton
                  onClick={() => handleRemove(lightboxIndex)}
                  title="Remove"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </OverlayButton>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Empty-tile helper: square dashed-border upload button ─────────────────

interface EmptyProductTileProps {
  token: string;
  memberId: string;
  index: number;
  onChange: (url: string) => void;
}

/**
 * Wraps the FileUpload so it fills its square parent. Tailwind descendant
 * selectors override FileUpload's default min-height so the dashed box
 * matches the populated-tile aspect-square dimensions.
 */
const EmptyProductTile = forwardRef<FileUploadHandle, EmptyProductTileProps>(
  function EmptyProductTile({ token, memberId, index, onChange }, ref) {
    return (
      <div className="w-full h-full [&>div]:h-full [&_button]:h-full [&_button]:min-h-0 [&_button]:p-2">
        <FileUpload
          ref={ref}
          token={token}
          memberId={memberId}
          category="product"
          index={index}
          value=""
          onChange={onChange}
        />
        <span className="sr-only">Upload product image {index + 1}</span>
      </div>
    );
  },
);
