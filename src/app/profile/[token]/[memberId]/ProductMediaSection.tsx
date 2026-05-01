"use client";

/**
 * ProductMediaSection
 *
 * Single picker for the "Products / Services Showcase" — the member chooses
 * EITHER a video OR up to 8 photos, never both. Backed by a DB CHECK
 * constraint and a zod .refine() so the rule survives bad clients too.
 *
 * Layout:
 *   - Inline header: title + "Choose photos OR a video" hint + segmented
 *     control (Photos | Video) on the right.
 *   - Below: exactly one MediaPreviewCard is mounted at a time, the one
 *     matching the active mode. The other mode's data is preserved in
 *     parent form state until the user switches and confirms — at which
 *     point we clear it (so we never submit both).
 *
 * Mode is derived from current data on first mount:
 *   - video set        → video
 *   - photos non-empty → photos
 *   - neither          → photos (default; product photos is the more
 *                                 common case)
 *
 * Switching modes when the current mode has data opens a confirm dialog
 * — better than silently nuking what they uploaded. Confirming clears the
 * current mode's data and switches.
 */

import { useState } from "react";
import { Image as ImageIcon, Film, AlertTriangle } from "lucide-react";
import { MediaPreviewCard } from "./MediaPreviewCard";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export type ProductMediaMode = "photos" | "video";

export interface ProductMediaSectionProps {
  token: string;
  memberId: string;
  videoUrl: string;
  onVideoChange: (url: string) => void;
  productPhotos: string[];
  onProductPhotosChange: (urls: string[]) => void;
}

function deriveInitialMode(
  videoUrl: string,
  productPhotos: string[],
): ProductMediaMode {
  if (videoUrl) return "video";
  if (productPhotos.length > 0) return "photos";
  return "photos";
}

export function ProductMediaSection({
  token,
  memberId,
  videoUrl,
  onVideoChange,
  productPhotos,
  onProductPhotosChange,
}: ProductMediaSectionProps) {
  const [mode, setMode] = useState<ProductMediaMode>(() =>
    deriveInitialMode(videoUrl, productPhotos),
  );
  // When the user clicks the inactive segment AND the active mode has
  // data, we hold the requested switch here until they confirm.
  const [pendingSwitchTo, setPendingSwitchTo] = useState<ProductMediaMode | null>(
    null,
  );

  function activeModeHasData(m: ProductMediaMode): boolean {
    return m === "video" ? !!videoUrl : productPhotos.length > 0;
  }

  function tryToSwitch(next: ProductMediaMode) {
    if (next === mode) return;
    if (activeModeHasData(mode)) {
      setPendingSwitchTo(next);
    } else {
      setMode(next);
    }
  }

  function confirmSwitch() {
    if (!pendingSwitchTo) return;
    // Clear the OUTGOING mode's data so we never end up with both set.
    if (mode === "video") {
      onVideoChange("");
    } else {
      onProductPhotosChange([]);
    }
    setMode(pendingSwitchTo);
    setPendingSwitchTo(null);
  }

  function cancelSwitch() {
    setPendingSwitchTo(null);
  }

  return (
    <div className="space-y-3" data-testid="product-media-section">
      {/* Inline header + segmented control. No outer card so the inner
          MediaPreviewCard's own card framing reads as the actual section. */}
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <h3 className="text-sm font-medium text-foreground">
            Products / Services Showcase
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Choose <span className="font-medium text-foreground">photos</span>{" "}
            <span className="text-muted-foreground/80">OR</span>{" "}
            <span className="font-medium text-foreground">a video</span>{" "}
            — not both.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Showcase media type"
          className="inline-flex rounded-full bg-muted p-1 shrink-0"
          data-testid="product-media-mode-picker"
        >
          <ModeButton
            mode="photos"
            active={mode === "photos"}
            onClick={() => tryToSwitch("photos")}
            icon={<ImageIcon className="w-4 h-4" aria-hidden="true" />}
            label="Photos"
          />
          <ModeButton
            mode="video"
            active={mode === "video"}
            onClick={() => tryToSwitch("video")}
            icon={<Film className="w-4 h-4" aria-hidden="true" />}
            label="Video"
          />
        </div>
      </div>

      {/* Active mode — only one mounted at a time. */}
      {mode === "photos" ? (
        <MediaPreviewCard
          key="photos"
          token={token}
          memberId={memberId}
          category="product"
          values={productPhotos}
          onChangeMulti={onProductPhotosChange}
          maxItems={8}
          hint="JPEG, PNG, WebP, GIF · Max 10 MB each · Up to 8 images"
        />
      ) : (
        <MediaPreviewCard
          key="video"
          token={token}
          memberId={memberId}
          category="video"
          value={videoUrl}
          onChange={onVideoChange}
          hint="MP4, WebM, MOV · Max 100 MB · 30 seconds recommended"
        />
      )}

      {/* Switch confirmation. Better than silently nuking uploads. */}
      <Dialog open={pendingSwitchTo !== null} onOpenChange={(o) => !o && cancelSwitch()}>
        <DialogContent className="max-w-md">
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-status-warning-foreground" aria-hidden="true" />
            Switch to {pendingSwitchTo === "video" ? "Video" : "Photos"}?
          </DialogTitle>
          <DialogDescription className="text-sm">
            This will remove the{" "}
            {mode === "video"
              ? "video you've uploaded"
              : productPhotos.length > 1
                ? `${productPhotos.length} product photos you've uploaded`
                : "product photo you've uploaded"}
            . You can switch back later, but the file{" "}
            {mode === "photos" && productPhotos.length > 1 ? "s" : ""} will need
            to be re-uploaded.
          </DialogDescription>
          <DialogFooter className="gap-2 sm:gap-2 mt-2">
            <Button variant="outline" onClick={cancelSwitch}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmSwitch} data-testid="product-media-confirm-switch">
              Switch and clear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface ModeButtonProps {
  mode: ProductMediaMode;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

function ModeButton({ mode, active, onClick, icon, label }: ModeButtonProps) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      data-mode={mode}
      onClick={onClick}
      className={[
        "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer",
        active
          ? "bg-card text-foreground shadow-sm"
          : "text-muted-foreground hover:text-foreground",
      ].join(" ")}
    >
      {icon}
      {label}
    </button>
  );
}
