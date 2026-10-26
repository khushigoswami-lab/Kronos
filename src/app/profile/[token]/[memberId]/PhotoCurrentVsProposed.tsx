"use client";

/**
 * PhotoCurrentVsProposed
 *
 * Two-pane view of the member's photo:
 *   - "Current (live)": the photo as it exists in MemberProfile right now,
 *     captured as a snapshot at form load. Read-only PhotoPillView at the
 *     saved crop coords.
 *   - "Proposed": the editable PhotoPositioner mirroring the form state.
 *     Has the drag/zoom controls, a Replace button, and a Revert button
 *     that snaps the form back to the original.
 *
 * When the proposed photo equals the current (no diff), we collapse to a
 * single editable pane — no point showing two identical pills. Same when
 * there's no original at all (first-time member): single Proposed pane
 * with the existing "+ Add photo" affordance, no Revert button.
 *
 * Why this exists: the live photo doesn't update until the chapter admin
 * approves the submission. Without this view, a member who replaces their
 * photo can't tell "what's live" from "what I just changed". The amber
 * "Pending review" badge on the Proposed pane closes the loop.
 */

import { useCallback } from "react";
import { Undo2, RefreshCw, X, Upload, Trash2 } from "lucide-react";
import { PhotoPositioner } from "./PhotoPositioner";
import { PhotoPillView } from "./PhotoPillView";

export interface PhotoSnapshot {
  url: string;
  cropX: number | null;
  cropY: number | null;
  cropZoom: number | null;
}

export interface PhotoCurrentVsProposedProps {
  token: string;
  memberId: string;
  /** Live MemberProfile snapshot at form load. NULL = first-time member. */
  original: PhotoSnapshot | null;
  /** Currently editable values (form state). */
  url: string;
  cropX: number | null;
  cropY: number | null;
  cropZoom: number | null;
  /** Fired when the user drags / zooms / replaces / reverts. */
  onChange: (next: PhotoSnapshot) => void;
  /** Fired when the empty-frame "+ Add photo" affordance is clicked OR
   *  when the explicit Replace button on the Proposed pane is clicked.
   *  Parent opens the FileUpload picker. */
  onUploadClick?: () => void;
  /** Fired when the Remove button on the Proposed pane is clicked.
   *  Parent clears the photo URL. Optional: when omitted NO Remove control is
   *  rendered (member photos are replace-only; Revert still cancels a
   *  pending replacement back to the approved photo). */
  onRemove?: () => void;
  /** Optional header label (e.g. "Member's Photo"). */
  label?: string;
  /** Optional helper text under the label. */
  hint?: string;
  /** Visual marker only (red asterisk). */
  required?: boolean;
}

const DEFAULT_X = 0.5;
const DEFAULT_Y = 0.5;
const DEFAULT_ZOOM = 1;

/**
 * Equality test between two photo snapshots, normalising NULL crop fields to
 * their PhotoPositioner defaults so a profile loaded with no crop coords
 * matches form state where the user hasn't touched the controls.
 *
 * Exported for testability — see PhotoCurrentVsProposed.test.tsx.
 */
export function photosEqual(
  a: PhotoSnapshot | null,
  b: PhotoSnapshot | null,
): boolean {
  if (!a || !b) return false;
  if (a.url !== b.url) return false;
  if ((a.cropX ?? DEFAULT_X) !== (b.cropX ?? DEFAULT_X)) return false;
  if ((a.cropY ?? DEFAULT_Y) !== (b.cropY ?? DEFAULT_Y)) return false;
  if ((a.cropZoom ?? DEFAULT_ZOOM) !== (b.cropZoom ?? DEFAULT_ZOOM)) return false;
  return true;
}

/** Convert upload path to a serveable URL (matches MediaPreviewCard.toServeUrl). */
function toServeUrl(uploadPath: string): string {
  if (!uploadPath) return "";
  if (uploadPath.startsWith("/api/")) return uploadPath;
  if (uploadPath.startsWith("/uploads/")) return `/api${uploadPath}`;
  return uploadPath;
}

/** Tiny circular control overlaid on a pill (Replace / Remove). */
function OverlayButton({
  onClick,
  title,
  children,
}: {
  onClick?: () => void;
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

export function PhotoCurrentVsProposed({
  original,
  url,
  cropX,
  cropY,
  cropZoom,
  onChange,
  onUploadClick,
  onRemove,
  label,
  hint,
  required,
}: PhotoCurrentVsProposedProps) {
  const proposed: PhotoSnapshot = { url, cropX, cropY, cropZoom };
  const showSinglePane = original === null || photosEqual(original, proposed);

  const handlePositionerChange = useCallback(
    (crop: { x: number; y: number }) => {
      onChange({
        url,
        cropX: crop.x,
        cropY: crop.y,
        cropZoom: cropZoom,
      });
    },
    [onChange, url, cropZoom],
  );

  const handleRevert = useCallback(() => {
    if (!original) return;
    onChange({
      url: original.url,
      cropX: original.cropX,
      cropY: original.cropY,
      cropZoom: original.cropZoom,
    });
  }, [onChange, original]);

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

      {showSinglePane ? (
        <div className="max-w-[240px] mx-auto sm:mx-0">
          <PhotoPositioner
            url={url ? toServeUrl(url) : ""}
            cropX={cropX}
            cropY={cropY}
            onChange={handlePositionerChange}
            onUploadClick={onUploadClick}
            label={label}
            pillOverlay={
              url ? (
                <div
                  data-testid="photo-pill-controls"
                  className="absolute top-3 left-1/2 -translate-x-1/2 flex gap-1.5"
                >
                  <OverlayButton onClick={onUploadClick} title="Replace">
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  </OverlayButton>
                  {onRemove && (
                    <OverlayButton onClick={onRemove} title="Remove">
                      <X className="w-4 h-4" aria-hidden="true" />
                    </OverlayButton>
                  )}
                </div>
              ) : null
            }
          />
        </div>
      ) : (
        <div
          data-testid="photo-current-vs-proposed-grid"
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          {/* Current (live) — read-only pill */}
          <div className="flex flex-col gap-2 max-w-[240px] mx-auto sm:mx-0">
            <PhotoPillView
              url={original ? toServeUrl(original.url) : ""}
              cropX={original?.cropX ?? null}
              cropY={original?.cropY ?? null}
              cropZoom={original?.cropZoom ?? null}
              alt="Current member photo (live)"
              ariaLabel="Current member photo (read-only)"
            />
            <div className="px-1">
              <p className="text-xs font-medium text-muted-foreground">
                Current
              </p>
              <p className="text-[11px] text-muted-foreground/80">
                Shown on slides today.
              </p>
            </div>
          </div>

          {/* Proposed — editable, with Pending badge + Revert */}
          <div className="flex flex-col gap-2 max-w-[240px] mx-auto sm:mx-0">
            <PhotoPositioner
              url={url ? toServeUrl(url) : ""}
              cropX={cropX}
              cropY={cropY}
              onChange={handlePositionerChange}
              onUploadClick={onUploadClick}
              label={label}
              pillOverlay={
                <>
                  {url && (
                    <div
                      data-testid="photo-pill-controls"
                      className="absolute top-3 left-1/2 -translate-x-1/2 flex gap-1.5"
                    >
                      <OverlayButton onClick={onUploadClick} title="Replace">
                        <RefreshCw className="w-4 h-4" aria-hidden="true" />
                      </OverlayButton>
                      {onRemove && (
                        <OverlayButton onClick={onRemove} title="Remove">
                          <X className="w-4 h-4" aria-hidden="true" />
                        </OverlayButton>
                      )}
                    </div>
                  )}
                  {/* Pending badge sits at bottom-center of the visible pill,
                      INSIDE the pill frame so absolute bottom-3 anchors to
                      the pill's bottom — not to the bottom of the outer
                      wrapper which would put it under the slider. */}
                  <span
                    aria-label="Pending review"
                    data-testid="photo-pending-badge"
                    className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-status-warning text-status-warning-foreground text-xs px-2 py-0.5 rounded-full font-medium shadow-md"
                  >
                    Pending review
                  </span>
                </>
              }
            />
            <div className="px-1 flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-foreground">Proposed</p>
                <p className="text-[11px] text-muted-foreground/80">
                  Awaiting chapter admin approval.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRevert}
                title="Revert to current"
                aria-label="Revert"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 cursor-pointer"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                Revert
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit upload affordance below the pill(s). Discoverable text
          buttons supplementing the icon-only Replace/Remove inside the
          pill — members reported the in-pill icons weren't obvious enough
          to find when looking for "how do I change my photo". */}
      <div className="mt-3 sm:mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-border/60">
        <button
          type="button"
          onClick={onUploadClick}
          data-testid="photo-replace-button"
          className="inline-flex items-center gap-1.5 px-3 h-10 rounded-lg bg-primary text-primary-foreground hover:bg-primary/85 transition-colors text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
        >
          <Upload className="w-4 h-4" aria-hidden="true" />
          {url ? "Replace photo" : "Upload photo"}
        </button>
        {url && onRemove && (
          <button
            type="button"
            onClick={onRemove}
            data-testid="photo-remove-button"
            className="inline-flex items-center gap-1.5 px-3 h-10 rounded-lg bg-card border border-border text-foreground hover:bg-muted hover:border-destructive/30 hover:text-destructive transition-colors text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Remove
          </button>
        )}
        <p className="text-[11px] text-muted-foreground/80 ml-auto">
          JPEG, PNG, WebP — Max 5 MB
        </p>
      </div>
    </div>
  );
}
