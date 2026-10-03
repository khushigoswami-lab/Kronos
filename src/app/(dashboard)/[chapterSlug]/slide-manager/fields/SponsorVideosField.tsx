"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FilmIcon, Loader2, RefreshCw, Trash2, Users, Info } from "lucide-react";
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
const VIDEO_CAP_LABEL = formatUploadCap(VIDEO_MAX_BYTES);
const COMPRESS_THRESHOLD_LABEL = formatUploadCap(COMPRESS_WARN_THRESHOLD_BYTES);

interface Sponsor {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  company: string;
}

interface SponsorsResponse {
  data: {
    roleId: string | null;
    roleName: string | null;
    members: Sponsor[];
  };
}

/** Map of memberId → uploaded video URL. Stored as the field value. */
type SponsorVideosMap = Record<string, string>;

function formatSize(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function fetchSponsors(chapterId: string, slideId: string): Promise<SponsorsResponse> {
  const res = await fetch(
    `/api/chapters/${encodeURIComponent(chapterId)}/slide-definitions/${encodeURIComponent(slideId)}/sponsors`,
  );
  if (!res.ok) throw new Error("Failed to load sponsors for this slide");
  return res.json();
}

/**
 * SponsorVideosField — per-sponsor video upload row, labeled by member name.
 *
 * The slide-manager schema declares a single field of type "sponsor_videos"
 * for sponsor_video_sequence slides. This component:
 *   1. Fetches the sponsors assigned to the role mapped to this slide
 *      (GET /api/chapters/:c/slide-definitions/:s/sponsors)
 *   2. Renders one upload row per sponsor with their name as the label
 *   3. Stores the uploaded URLs as { [memberId]: "/uploads/..." }
 *
 * The generator (designation-core.mjs::emitSponsorSequence) reads this map
 * via SlideDefinition.config.sponsor_videos[memberId] BEFORE falling back to
 * the legacy MemberProfile.productServiceVideo.
 */
export function SponsorVideosField({
  field,
  value,
  onChange,
  error,
  chapterId,
  slideId,
  disabled,
}: FieldProps<SponsorVideosMap>) {
  const id = useId();
  const map: SponsorVideosMap = value ?? {};

  const { data, isLoading, error: queryError } = useQuery({
    queryKey: ["slide-sponsors", chapterId, slideId],
    queryFn: () => fetchSponsors(chapterId, slideId),
    staleTime: 5 * 60 * 1000,
  });

  const sponsors = data?.data.members ?? [];

  const setSponsorVideo = (memberId: string, url: string) => {
    const next = { ...map };
    if (url) {
      next[memberId] = url;
    } else {
      delete next[memberId];
    }
    onChange(next);
  };

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium flex items-center gap-2">
        <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        {field.label}
      </Label>

      {isLoading ? (
        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>Loading assigned sponsors…</span>
        </div>
      ) : queryError ? (
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          {queryError instanceof Error ? queryError.message : "Failed to load sponsors"}
        </div>
      ) : sponsors.length === 0 ? (
        <div className="rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground flex items-start gap-2">
          <Info className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            No sponsors are assigned to this slot yet. Open <code className="text-xs">/designations</code> first
            to assign members, then return here to upload their videos.
          </div>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {sponsors.map((sponsor) => (
            <li
              key={sponsor.id}
              className="rounded-md border border-border bg-muted/20 p-3 flex flex-col gap-2"
            >
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-sm font-medium">{sponsor.fullName}</span>
                {sponsor.company ? (
                  <span className="text-xs text-muted-foreground truncate">— {sponsor.company}</span>
                ) : null}
              </div>
              <SponsorVideoUploader
                chapterId={chapterId}
                slideId={slideId}
                fieldKey={`${field.key}-${sponsor.id}`}
                value={map[sponsor.id] ?? ""}
                onChange={(url) => setSponsorVideo(sponsor.id, url)}
                disabled={disabled}
              />
            </li>
          ))}
        </ul>
      )}

      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">{error}</p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        One video per sponsor. MP4 / WebM / MOV. Up to {VIDEO_CAP_LABEL}; over {COMPRESS_THRESHOLD_LABEL} is auto-compressed to ~5 Mbps.
        Sponsors with no upload simply skip their video slide in the deck.
      </p>
    </div>
  );
}

interface SponsorVideoUploaderProps {
  chapterId: string;
  slideId: string;
  fieldKey: string;
  value: string;
  onChange: (url: string) => void;
  disabled?: boolean;
}

/** Single-row video uploader scoped to one sponsor. Mirrors VideoUploadField's
 *  shape but is much smaller because we don't render a preview here (keeps the
 *  list compact when 6+ sponsors are listed). */
function SponsorVideoUploader({
  chapterId, slideId, fieldKey, value, onChange, disabled,
}: SponsorVideoUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [compressing, setCompressing] = useState(false);
  const [compressProgress, setCompressProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [originalSize, setOriginalSize] = useState<number | undefined>(undefined);
  const [finalSize, setFinalSize] = useState<number | undefined>(undefined);
  const [transcoded, setTranscoded] = useState(false);
  const [optimizedPreview, setOptimizedPreview] = useState<{ source: string; url: string } | null>(null);
  const transcodeAbortRef = useRef<AbortController | null>(null);
  const sourceVersionRef = useRef(value);

  // Reset stale upload metadata when the parent value clears or changes
  // independently (e.g. another tab saved).
  useEffect(() => {
    if (sourceVersionRef.current !== value) {
      transcodeAbortRef.current?.abort();
      sourceVersionRef.current = value;
      setOptimizedPreview((current) => current?.source === value ? current : null);
    }
    if (!value) {
      setOriginalSize(undefined);
      setFinalSize(undefined);
      setTranscoded(false);
    }
  }, [value]);

  useEffect(() => {
    transcodeAbortRef.current?.abort();
    sourceVersionRef.current = value;
    setOptimizedPreview(null);
  }, [chapterId, slideId]);

  useEffect(() => () => transcodeAbortRef.current?.abort(), []);

  const filename = value ? value.split("/").pop() ?? value : "";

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
        chapterId, slideId, fieldKey, file,
        isVideo: true,
        onCompressProgress: (pct) => {
          setCompressProgress(pct);
          if (pct >= 100) setCompressing(false);
        },
        onProgress: (pct) => {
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
  };

  return (
    <div className="space-y-1.5">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        disabled={disabled || busy}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFile(file);
        }}
      />

      {value && !busy ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <FilmIcon className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
            <span className="text-xs truncate flex-1" title={filename}>{filename}</span>
            {finalSize ? (
              <span className="text-xs text-muted-foreground shrink-0">{formatSize(finalSize)}</span>
            ) : null}
          </div>
          {transcoded && originalSize && finalSize ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Auto-compressed from {formatSize(originalSize)} to {formatSize(finalSize)}
              {originalSize > 0
                ? ` (${Math.round((1 - finalSize / originalSize) * 100)}% smaller)`
                : ""}
            </p>
          ) : null}
          {optimizedPreview?.source === value ? (
            <a
              href={optimizedPreview.url}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-primary underline underline-offset-2 w-fit"
            >
              Preview optimized video
            </a>
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button" variant="outline" size="sm"
              onClick={triggerPicker} disabled={disabled || busy}
              className="cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Replace
            </Button>
            <Button
              type="button" variant="ghost" size="sm"
              onClick={handleRemove} disabled={disabled || busy}
              className="cursor-pointer text-destructive hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove
            </Button>
          </div>
        </div>
      ) : busy ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            <span>
              {compressing
                ? `Compressing… ${compressProgress}%`
                : `Uploading… ${progress}%`}
            </span>
          </div>
          <Progress
            value={compressing ? compressProgress : progress}
            aria-label={compressing ? "Compression progress" : "Upload progress"}
            className="h-1.5"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={triggerPicker}
          disabled={disabled || busy}
          className={cn(
            "flex items-center justify-center gap-2 rounded-md border-2 border-dashed border-input",
            "px-3 py-2 text-xs text-muted-foreground transition-colors w-full",
            "hover:border-primary hover:bg-accent/40",
            "disabled:cursor-not-allowed disabled:opacity-50",
            "cursor-pointer min-h-[36px]"
          )}
        >
          <FilmIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Upload video</span>
        </button>
      )}

      {uploadError ? (
        <p className="text-xs text-destructive">{uploadError}</p>
      ) : null}
    </div>
  );
}
