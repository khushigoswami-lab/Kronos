"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Upload, Eye, EyeOff, Palette, Music, Trash2, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useChapterAudioTrack, useDeleteChapterAudioTrack } from "@/hooks/useChapterAudioTrack";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChapterThemeData, LogoEntry, StoredThemeSettings, ThemeSaveStatus } from "../hooks/useChapterTheme";
import { normalizeLogos } from "@/lib/ppt/chapter-theme-elements";
import { useResolvedAssetUrl, useUrlImage } from "../lib/seed-assets";
import { useChapterAssets, type ChapterAsset } from "../lib/assets-context";
import { COLOR_PRESETS } from "../lib/theme-presets";
import { extractDominantColors } from "../lib/extract-colors";
import { ROW_THEME_ID, useThemePresetEditor } from "../hooks/useThemePresetEditor";
import { listLayouts } from "../lib/api-client";
import {
  MAX_KEEP_OUT_ZONES,
  parseThemeSettings,
  type ChapterThemeSettings,
  type KeepOutZone,
  type PageNumberSettings,
} from "@/lib/ppt/chapter-theme-settings";
import {
  FONT_SUGGESTIONS,
  PHOTO_SHAPE_OPTIONS,
  TIMER_FONTS,
  TIMER_SHAPE_OPTIONS,
  addKeepOutZone,
  mergeKeepOutZone,
  mergePageNumber,
  patchStoredSettings,
  removeKeepOutZone,
  withPageNumberIcon,
  withoutPageNumberIcon,
} from "../lib/theme-settings-form";

// Mini preview dimensions match a 16:9 slide thumbnail
const PREVIEW_W = 228;
const PREVIEW_H = 128;
const PX_PER_IN = PREVIEW_W / 13.333; // ≈ 17.1 px/in

const GRAD_DIR_CSS: Record<string, string> = {
  to_bottom: "to bottom",
  to_top: "to top",
  to_right: "to right",
  to_left: "to left",
};

// ─────────────────────────────────────────────────────────────
// Sub-component: image upload zone (logo / header / footer / bg)
// ─────────────────────────────────────────────────────────────
function AssetUploadZone({
  label,
  assetId,
  chapterId,
  onUploaded,
}: {
  label: string;
  assetId: string | null;
  chapterId: string | null;
  onUploaded: (assetId: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const url = useResolvedAssetUrl(assetId);
  const { upsert } = useChapterAssets();

  const handleFile = async (file: File) => {
    setUploading(true);
    setUploadError(false);
    try {
      const form = new FormData();
      form.append("file", file);
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`, { method: "POST", body: form });
      if (!res.ok) throw new Error("Upload failed");
      const body = (await res.json()) as { asset: ChapterAsset };
      upsert(body.asset);
      onUploaded(body.asset.id);
    } catch {
      setUploadError(true);
    } finally {
      setUploading(false);
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  };

  return (
    <div
      onDrop={onDrop}
      onDragOver={(e) => e.preventDefault()}
      onClick={() => inputRef.current?.click()}
      title={`Upload ${label}`}
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "2.5 / 1",
        border: "1.5px dashed var(--border-strong)",
        borderRadius: 4,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        background: "var(--raised)",
        flexShrink: 0,
      }}
    >
      {url ? (
        <img
          src={url}
          alt={label}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
          <Upload size={14} color={uploadError ? "var(--danger)" : "var(--text-muted)"} />
          <span style={{ fontSize: 10, color: uploadError ? "var(--danger)" : "var(--text-muted)" }}>
            {uploading ? "Uploading…" : uploadError ? "Upload failed" : label}
          </span>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function PreviewLogoItem({ logo }: { logo: LogoEntry }) {
  const logoUrl = useResolvedAssetUrl(logo.assetId);
  const logoImg = useUrlImage(logoUrl);
  if (!logoUrl) return null;
  const widthPx = (logo.widthIn ?? 1.5) * PX_PER_IN;
  const heightPx = logoImg
    ? widthPx / (logoImg.naturalWidth / logoImg.naturalHeight)
    : widthPx * 0.5;
  return (
    <div
      style={{
        position: "absolute",
        left: (logo.xIn ?? 0.5) * PX_PER_IN,
        top: (logo.yIn ?? 6.0) * PX_PER_IN,
        width: widthPx,
        height: heightPx,
        opacity: logo.opacity ?? 1,
        pointerEvents: "none",
      }}
    >
      <img
        src={logoUrl}
        alt="Logo"
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Sub-component: drag-and-drop mini slide preview
// ─────────────────────────────────────────────────────────────
function SlidePreview({
  theme,
}: {
  theme: ChapterThemeData;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const themeRef = useRef(theme);
  // eslint-disable-next-line react-hooks/refs
  themeRef.current = theme;

  const bgUrl = useResolvedAssetUrl(theme.bgAssetId);
  const headerUrl = useResolvedAssetUrl(theme.headerAssetId);
  const footerUrl = useResolvedAssetUrl(theme.footerAssetId);
  const logoUrl = useResolvedAssetUrl(theme.logoAssetId);
  const logoImg = useUrlImage(logoUrl);

  const headerH = (theme.headerHeightIn ?? 0.6) * PX_PER_IN;
  const footerH = (theme.footerHeightIn ?? 1.1) * PX_PER_IN;

  const chNameX = (theme.chapterNameXIn ?? 0.5) * PX_PER_IN;
  const chNameY = (theme.chapterNameYIn ?? 6.5) * PX_PER_IN;
  const chNameSize = ((theme.chapterNameSizePt ?? 11) * PX_PER_IN) / 72;
  const accentH = (theme.accentLineThickIn ?? 0.05) * PX_PER_IN;

  const gradDir = theme.gradientDir ?? "to_bottom";
  const gradCss = GRAD_DIR_CSS[gradDir] ?? "to bottom";
  const gradColor = theme.gradientColor ?? "#000000";
  const gradOpacity = theme.gradientOpacity ?? 0.5;

  return (
    <div
      ref={containerRef}
      style={{
        width: PREVIEW_W,
        height: PREVIEW_H,
        position: "relative",
        borderRadius: 4,
        overflow: "hidden",
        background: theme.colorBackground ?? "#FFFFFF",
        border: "1px solid var(--border-strong)",
        flexShrink: 0,
        userSelect: "none",
      }}
    >
      {/* Background image */}
      {theme.bgEnabled && bgUrl && (
        <img
          src={bgUrl}
          alt=""
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: (theme.bgFit ?? "cover") as "cover" | "contain" | "fill",
            opacity: theme.bgOpacity ?? 1,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Gradient overlay */}
      {theme.gradientEnabled && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `linear-gradient(${gradCss}, ${hexWithAlpha(gradColor, gradOpacity)}, transparent)`,
            pointerEvents: "none",
          }}
        />
      )}

      {/* Header band */}
      {theme.headerEnabled && (
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: headerH,
            overflow: "hidden",
            cursor: "default",
            opacity: theme.headerOpacity ?? 1,
          }}
        >
          {headerUrl ? (
            <img src={headerUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "fill" }} />
          ) : (
            <div style={{ width: "100%", height: "100%", background: theme.colorPrimary ?? "#C41230" }} />
          )}
          {/* Accent line at bottom of header */}
          {theme.accentLineEnabled && (
            <div
              style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                right: 0,
                height: Math.max(1, accentH),
                background: theme.accentLineColor ?? theme.colorAccent ?? "#FFD700",
                pointerEvents: "none",
              }}
            />
          )}
        </div>
      )}

      {/* Footer band */}
      {theme.footerEnabled && (
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: footerH,
            overflow: "hidden",
            opacity: theme.footerOpacity ?? 1,
          }}
        >
          {footerUrl ? (
            <img src={footerUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "fill" }} />
          ) : (
            <div style={{ width: "100%", height: "100%", background: theme.colorSecondary ?? "#1A1A2E" }} />
          )}
        </div>
      )}

      {/* Chapter name text */}
      {theme.chapterNameEnabled && theme.chapterName && (
        <div
          style={{
            position: "absolute",
            left: chNameX,
            top: chNameY,
            fontSize: chNameSize,
            color: theme.chapterNameColor ?? "#FFFFFF",
            whiteSpace: "nowrap",
            textShadow: "0 1px 2px rgba(0,0,0,0.6)",
            fontWeight: 600,
            lineHeight: 1,
            pointerEvents: "none",
          }}
        >
          {theme.chapterName}
        </div>
      )}

      {/* Multi-Logo preview */}
      {(() => {
        const logoList = normalizeLogos(theme);
        if (logoList.length === 0) {
          return (
            <div style={{
              position: "absolute",
              left: 0.5 * PX_PER_IN, top: 6.0 * PX_PER_IN,
              width: 1.5 * PX_PER_IN, height: 0.75 * PX_PER_IN,
              border: "1px dashed rgba(255,255,255,0.3)", borderRadius: 2,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 7, color: "rgba(255,255,255,0.4)", pointerEvents: "none",
            }}>
              Logo
            </div>
          );
        }
        return logoList.map((logo, idx) => (
          <PreviewLogoItem key={`${logo.assetId}-${idx}`} logo={logo} />
        ));
      })()}

      {/* Timer preview */}
      {theme.timerEnabled && (() => {
        const timerSize = (theme.timerSizeIn ?? 1.0) * PX_PER_IN;
        const timerRadius = (theme.timerBorderRadius ?? 0.08) * timerSize;
        return (
          <div style={{
            position: "absolute",
            left: (theme.timerXIn ?? 6.0) * PX_PER_IN,
            top: (theme.timerYIn ?? 3.0) * PX_PER_IN,
            width: timerSize,
            height: timerSize,
            background: theme.timerBgColor ?? "#000000",
            borderRadius: theme.timerShape === "circle" ? "50%" : timerRadius,
            clipPath:
              theme.timerShape === "snip-top-left"
                ? "polygon(25% 0, 100% 0, 100% 100%, 0 100%, 0 25%)"
                : undefined,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}>
            <span style={{
              fontSize: timerSize * 0.55,
              fontWeight: 700,
              color: theme.timerTextColor ?? "#FFFFFF",
              lineHeight: 1,
              fontFamily: "inherit",
            }}>
              {String(theme.timerSeconds ?? 30).padStart(2, "0")}
            </span>
          </div>
        );
      })()}

    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Sub-component: single color swatch + picker
// ─────────────────────────────────────────────────────────────
function ColorRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (v: string) => void;
}) {
  const inputId = useId();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
      <label
        htmlFor={inputId}
        style={{
          fontSize: 11,
          color: "var(--text-secondary)",
          flex: 1,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {label}
      </label>
      <input
        id={inputId}
        type="color"
        value={value ?? "#000000"}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: 28,
          height: 22,
          padding: 1,
          border: "1px solid var(--border-strong)",
          borderRadius: 3,
          cursor: "pointer",
          background: "transparent",
        }}
      />
      <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "monospace", width: 56 }}>
        {value ?? "—"}
      </span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Sub-component: labelled opacity slider (0–100)
// ─────────────────────────────────────────────────────────────
function OpacityRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (v: number) => void;
}) {
  const pct = Math.round((value ?? 1) * 100);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
      <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1, whiteSpace: "nowrap" }}>
        {label}
      </label>
      <input
        type="range"
        min={0}
        max={100}
        value={pct}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        style={{ flex: 2, accentColor: "var(--selection)" }}
      />
      <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "monospace", width: 30, textAlign: "right" }}>
        {pct}%
      </span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Sub-component: meeting countdown soundtrack
// ─────────────────────────────────────────────────────────────
const ACCEPTED_AUDIO_MIMES = [
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/ogg",
  "audio/aac",
];
const MAX_AUDIO_BYTES = 30 * 1024 * 1024;

function formatAudioBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ThemeAudioSection({ chapterId }: { chapterId: string | null }) {
  const { data: track, isLoading } = useChapterAudioTrack(chapterId);
  const deleteTrack = useDeleteChapterAudioTrack();
  const queryClient = useQueryClient();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const handleUpload = async (file: File) => {
    if (!chapterId) return;
    if (!ACCEPTED_AUDIO_MIMES.includes(file.type)) {
      toast.error("Unsupported format. Please upload an MP3, WAV, AAC, OGG, or M4A file.");
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      toast.error(`Audio file too large (${formatAudioBytes(file.size)}). Max 30 MB.`);
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/chapters/${chapterId}/audio-tracks`, {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error ?? `Upload failed (${res.status})`);
      }
      await queryClient.invalidateQueries({ queryKey: ["chapter-audio-track", chapterId] });
      toast.success("Meeting soundtrack uploaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload audio");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async () => {
    if (!chapterId || !track || deleting) return;
    setDeleting(true);
    try {
      await deleteTrack.mutateAsync({ chapterId, trackId: track.id });
      toast.success("Meeting soundtrack removed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete audio");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={sectionBox}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Music size={13} style={{ color: "var(--selection)" }} />
          <span style={labelStyle}>Meeting Soundtrack</span>
        </div>
        {track && (
          <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
            {formatAudioBytes(track.sizeBytes)}
          </span>
        )}
      </div>

      <p style={{ fontSize: 10, color: "var(--text-muted)", margin: "0 0 8px 0", lineHeight: 1.3 }}>
        Background music for the 30-second Weekly Presentation countdown slides.
      </p>

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.aac,.ogg,.m4a"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleUpload(file);
          e.target.value = "";
        }}
      />

      {isLoading ? (
        <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 0", fontSize: 11, color: "var(--text-muted)" }}>
          <Loader2 size={12} className="animate-spin" />
          <span>Loading soundtrack&hellip;</span>
        </div>
      ) : track ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div
            style={{
              padding: "6px 8px",
              borderRadius: 4,
              background: "var(--raised)",
              border: "1px solid var(--border)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 6,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, overflow: "hidden" }}>
              <Music size={12} style={{ color: "var(--selection)", flexShrink: 0 }} />
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  color: "var(--text-primary)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
                title={track.filename}
              >
                {track.filename}
              </span>
            </div>
            <button
              type="button"
              title="Delete soundtrack"
              disabled={deleting}
              onClick={handleDelete}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 22,
                height: 22,
                borderRadius: 4,
                background: "transparent",
                color: "var(--danger)",
                border: "none",
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              {deleting ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={12} />}
            </button>
          </div>

          <audio
            controls
            src={track.streamUrl}
            style={{
              width: "100%",
              height: 28,
              borderRadius: 4,
            }}
          />

          <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                padding: "4px 8px",
                fontSize: 10,
                fontWeight: 600,
                borderRadius: 4,
                border: "1px solid var(--border)",
                background: "var(--raised)",
                color: "var(--text-primary)",
                cursor: "pointer",
              }}
            >
              {uploading ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}
              Replace Audio
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
                padding: "4px 8px",
                fontSize: 10,
                fontWeight: 600,
                borderRadius: 4,
                border: "1px solid var(--border)",
                background: "transparent",
                color: "var(--danger)",
                cursor: "pointer",
              }}
            >
              {deleting ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload meeting soundtrack"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleUpload(file);
          }}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            width: "100%",
            padding: "14px 8px",
            border: `1.5px dashed ${dragActive ? "var(--selection)" : "var(--border-strong)"}`,
            borderRadius: 6,
            background: dragActive ? "rgba(99, 102, 241, 0.05)" : "var(--raised)",
            color: "var(--text-muted)",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
        >
          {uploading ? (
            <>
              <Loader2 size={16} className="animate-spin" style={{ color: "var(--selection)" }} />
              <span style={{ fontSize: 11, color: "var(--text-primary)" }}>Uploading soundtrack&hellip;</span>
            </>
          ) : (
            <>
              <Music size={16} style={{ color: "var(--selection)" }} />
              <span style={{ fontSize: 11, fontWeight: 500, color: "var(--text-primary)" }}>
                Click to upload soundtrack
              </span>
              <span style={{ fontSize: 9, color: "var(--text-muted)" }}>
                MP3, WAV, AAC, M4A up to 30 MB
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main ThemeTab component
// ─────────────────────────────────────────────────────────────
export function ThemeTab({
  theme: activeTheme,
  saveStatus: activeSaveStatus,
  chapterId,
  onUpdate: onUpdateActive,
  onSave: onSaveActive,
  onFlush,
  onReload,
  onInsertImage,
}: {
  /** The chapter's ACTIVE theme (what `useChapterTheme` loads). */
  theme: ChapterThemeData | null;
  saveStatus: ThemeSaveStatus;
  chapterId: string | null;
  onUpdate: (patch: Partial<ChapterThemeData>) => void;
  onSave: (data?: Partial<Omit<ChapterThemeData, "id" | "chapterId">>) => void | Promise<void>;
  /** Saves a waiting edit of the active theme right now (before the theme being edited changes). */
  onFlush?: () => void | Promise<void>;
  /** Re-reads the active theme (after another theme was activated). */
  onReload?: () => void | Promise<void>;
  onInsertImage?: (assetId: string) => void;
}) {
  const presets = useThemePresetEditor({ chapterId, flushActive: onFlush, reloadActive: onReload });
  // A non-active named theme is edited through its own working copy (PATCH to that theme); the
  // active one keeps going through the chapter theme (PUT /theme) like before named themes existed.
  const editingPreset = !presets.isEditingActive;
  const theme = editingPreset ? presets.draft : activeTheme;
  const saveStatus = editingPreset ? presets.draftStatus : activeSaveStatus;
  const onUpdate = editingPreset ? presets.updateDraft : onUpdateActive;
  const onSave = editingPreset ? presets.saveDraft : onSaveActive;
  const [copyFlash, setCopyFlash] = useState(false);
  const [pasteFlash, setPasteFlash] = useState(false);

  const handleCopyTheme = () => {
    const { id: _id, chapterId: _cid, ...fields } = t;
    localStorage.setItem("kronos_theme_clipboard", JSON.stringify(fields));
    setCopyFlash(true);
    setTimeout(() => setCopyFlash(false), 1500);
  };

  const handlePasteTheme = () => {
    try {
      const raw = localStorage.getItem("kronos_theme_clipboard");
      if (!raw) return;
      const fields = JSON.parse(raw) as Partial<Omit<typeof t, "id" | "chapterId">>;
      onUpdate(fields);
      void onSave(fields);
      setPasteFlash(true);
      setTimeout(() => setPasteFlash(false), 1500);
    } catch {
      // corrupt clipboard — ignore
    }
  };

  const t: ChapterThemeData = theme ?? {
    id: "",
    chapterId: "",
    logoAssetId: null,
    logoXIn: 0.5,
    logoYIn: 6.0,
    logoWidthIn: 1.5,
    logoOpacity: null,
    logo2AssetId: null,
    logo2XIn: 2.5,
    logo2YIn: 6.0,
    logo2WidthIn: 1.5,
    logo2Opacity: null,
    logos: [],
    headerAssetId: null,
    headerHeightIn: 0.6,
    headerEnabled: false,
    headerOpacity: null,
    footerAssetId: null,
    footerHeightIn: 1.1,
    footerEnabled: false,
    footerOpacity: null,
    bgAssetId: null,
    bgFit: "cover",
    bgEnabled: false,
    bgOpacity: null,
    gradientEnabled: false,
    gradientColor: null,
    gradientOpacity: null,
    gradientDir: null,
    chapterNameEnabled: false,
    chapterName: null,
    chapterNameXIn: null,
    chapterNameYIn: null,
    chapterNameSizePt: null,
    chapterNameColor: null,
    accentLineEnabled: false,
    accentLineColor: null,
    accentLineThickIn: null,
    colorPrimary: null,
    colorSecondary: null,
    colorAccent: null,
    colorText: null,
    colorBackground: null,
    timerEnabled: false,
    timerSeconds: null,
    timerXIn: null,
    timerYIn: null,
    timerSizeIn: null,
    timerBgColor: null,
    timerTextColor: null,
    timerBorderRadius: null,
    timerShape: null,
    timerDirection: null,
    timerFontFamily: null,
    headerText: null,
    headerTextColor: null,
    headerTextSize: null,
    headerTextBold: false,
    headerTextItalic: false,
    headerTextXIn: null,
    headerTextYIn: null,
    footerText: null,
    footerTextColor: null,
    footerTextSize: null,
    footerTextBold: false,
    footerTextItalic: false,
    footerTextXIn: null,
    footerTextYIn: null,
  };

  // Structured settings: read tolerantly for display, but always written by spreading the stored
  // object so keys this form does not edit (or know) survive a save.
  const settings = useMemo(() => parseThemeSettings(t.settings ?? null), [t.settings]);
  const pageNumber = settings.pageNumber;
  const patchSettings = (patch: Partial<ChapterThemeSettings>) =>
    onUpdate({ settings: patchStoredSettings(t.settings, patch) as StoredThemeSettings });
  const patchPageNumber = (patch: Partial<PageNumberSettings>) =>
    patchSettings({ pageNumber: mergePageNumber(pageNumber, patch) });
  const keepOutZones = settings.keepOutZones;
  const patchKeepOutZone = (index: number, patch: Partial<KeepOutZone>) =>
    patchSettings({ keepOutZones: mergeKeepOutZone(keepOutZones, index, patch) });
  const overrideIds = Object.keys(settings.layoutOverrides);
  const masterLayouts = useQuery({
    queryKey: ["theme-tab-master-layouts", chapterId],
    enabled: Boolean(chapterId) && overrideIds.length > 0,
    queryFn: () => listLayouts(chapterId as string),
  });
  const overrideSummary = masterLayouts.data
    ? overrideIds
        .map((id) => masterLayouts.data.layouts.find((layout) => layout.id.toLowerCase() === id.toLowerCase())?.name ?? "a layout that is no longer available")
        .join(", ")
    : overrideIds.length + (overrideIds.length === 1 ? " master layout" : " master layouts");

  const logo0AssetId = (t.logos ?? [])[0]?.assetId ?? t.logoAssetId;
  const logoUrl = useResolvedAssetUrl(logo0AssetId ?? null);
  const logoImgForExtract = useUrlImage(logoUrl);
  const handleExtractColors = () => {
    if (!logoImgForExtract) return;
    const [primary, secondary, accent] = extractDominantColors(logoImgForExtract);
    onUpdate({ colorPrimary: primary, colorSecondary: secondary, colorAccent: accent });
  };

  const saveBtnLabel =
    saveStatus === "saving" ? "Saving…" : saveStatus === "saved" ? "Saved" : saveStatus === "error" ? "Error" : "Save Theme";

  if (editingPreset && !presets.draft) {
    return (
      <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "10px 10px 12px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <ThemeBar editor={presets} />
          {presets.loadingDraft ? (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-muted)" }}>
              <Loader2 size={12} className="animate-spin" />
              <span>Loading theme&hellip;</span>
            </div>
          ) : (
            <button type="button" onClick={presets.retryLoad} style={{ ...barButton, alignSelf: "flex-start" }}>
              Try again
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "10px 10px 12px" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Named themes: pick, activate, copy, rename, delete */}
            <ThemeBar editor={presets} />

            {/* Mini preview */}
            <SlidePreview theme={t} />

            {/* ----------------------------------------------------- */}
            {/* Slide chrome (how the theme pictures reach the slides) */}
            {/* ----------------------------------------------------- */}
            <div style={sectionBox}>
              <div style={{ ...labelStyle, marginBottom: 6 }}>Slide chrome</div>
              <div role="radiogroup" aria-label="Slide chrome" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {CHROME_OPTIONS.map((option) => (
                  <label
                    key={option.value}
                    style={{ display: "flex", alignItems: "flex-start", gap: 6, fontSize: 11, color: "var(--text-primary)", cursor: "pointer" }}
                  >
                    <input
                      type="radio"
                      name="theme-chrome-mode"
                      value={option.value}
                      checked={settings.chromeMode === option.value}
                      onChange={() => patchSettings({ chromeMode: option.value })}
                      style={{ marginTop: 2 }}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
              <p style={hintStyle}>Affects every slide in the deck.</p>
              {overrideIds.length > 0 ? (
                <p style={hintStyle}>Uses its own layouts for: {overrideSummary}</p>
              ) : null}
              {settings.replaceBackgroundAssetIds.length > 0 ? (
                <p style={hintStyle}>
                  Replaces {settings.replaceBackgroundAssetIds.length} old{" "}
                  {settings.replaceBackgroundAssetIds.length === 1 ? "background" : "backgrounds"}
                </p>
              ) : null}
            </div>

            {/* ----------------------------------------------------- */}
            {/* Font and colours by role */}
            {/* ----------------------------------------------------- */}
            <div style={sectionBox}>
              <div style={{ ...labelStyle, marginBottom: 6 }}>Font</div>
              <input
                type="text"
                aria-label="Font"
                list="theme-font-suggestions"
                maxLength={64}
                value={settings.fontFamily ?? ""}
                placeholder="Keep each slide's own font"
                onChange={(e) => patchSettings({ fontFamily: e.target.value.trim() ? e.target.value : null })}
                onBlur={(e) => {
                  const trimmed = e.target.value.trim();
                  if (trimmed && trimmed !== settings.fontFamily) patchSettings({ fontFamily: trimmed });
                }}
                style={textInputStyle}
              />
              <datalist id="theme-font-suggestions">
                {FONT_SUGGESTIONS.map((font) => (
                  <option key={font} value={font} />
                ))}
              </datalist>
              <p style={hintStyle}>Empty keeps the fonts of the slides. Used with the theme picture on every slide.</p>
            </div>

            {/* ----------------------------------------------------- */}
            {/* Person photos and areas kept clear of text */}
            {/* ----------------------------------------------------- */}
            <div style={sectionBox}>
              <div style={{ ...labelStyle, marginBottom: 6 }}>Person photos</div>
              <select
                aria-label="Person photos"
                value={settings.photoShape ?? ""}
                onChange={(e) => patchSettings({ photoShape: e.target.value === "rect" ? "rect" : null })}
                style={{ ...smallInputStyle, width: "100%" }}
              >
                {PHOTO_SHAPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p style={hintStyle}>Used with the theme picture on every slide.</p>
            </div>

            <div style={sectionBox}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: keepOutZones.length > 0 ? 8 : 0 }}>
                <span style={labelStyle}>Keep text out of these areas</span>
                <button
                  type="button"
                  onClick={() => patchSettings({ keepOutZones: addKeepOutZone(keepOutZones) })}
                  disabled={keepOutZones.length >= MAX_KEEP_OUT_ZONES}
                  style={{ ...barButton, opacity: keepOutZones.length >= MAX_KEEP_OUT_ZONES ? 0.5 : 1 }}
                >
                  Add area
                </button>
              </div>
              {keepOutZones.map((zone, index) => (
                <div key={index} style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Area {index + 1} (inches)</span>
                    <button
                      type="button"
                      aria-label={`Remove keep-out area ${index + 1}`}
                      onClick={() => patchSettings({ keepOutZones: removeKeepOutZone(keepOutZones, index) })}
                      style={{ ...barButton, color: "var(--danger, #dc2626)" }}
                    >
                      Remove
                    </button>
                  </div>
                  <div style={fieldGrid}>
                    <NumberField label={`Keep-out area ${index + 1} X (in)`} caption="X" value={zone.xIn} min={0} max={13.333} step={0.01} onCommit={(v) => patchKeepOutZone(index, { xIn: v })} />
                    <NumberField label={`Keep-out area ${index + 1} Y (in)`} caption="Y" value={zone.yIn} min={0} max={7.5} step={0.01} onCommit={(v) => patchKeepOutZone(index, { yIn: v })} />
                    <NumberField label={`Keep-out area ${index + 1} width (in)`} caption="Width" value={zone.widthIn} min={0.01} max={13.333} step={0.01} onCommit={(v) => patchKeepOutZone(index, { widthIn: v })} />
                    <NumberField label={`Keep-out area ${index + 1} height (in)`} caption="Height" value={zone.heightIn} min={0.01} max={7.5} step={0.01} onCommit={(v) => patchKeepOutZone(index, { heightIn: v })} />
                  </div>
                </div>
              ))}
              <p style={hintStyle}>Text boxes that touch an area are narrowed to stay clear of it (up to {MAX_KEEP_OUT_ZONES} areas). Used with the theme picture on every slide.</p>
            </div>

            <div style={sectionBox}>
              <div style={{ ...labelStyle, marginBottom: 6 }}>Colours</div>
              <ColorRow label="Main colour" value={t.colorPrimary} onChange={(v) => onUpdate({ colorPrimary: v })} />
              <ColorRow label="Text" value={t.colorText} onChange={(v) => onUpdate({ colorText: v })} />
              <ColorRow label="Secondary text" value={t.colorSecondary} onChange={(v) => onUpdate({ colorSecondary: v })} />
              <ColorRow label="Accent" value={t.colorAccent} onChange={(v) => onUpdate({ colorAccent: v })} />
              <ColorRow label="Background" value={t.colorBackground} onChange={(v) => onUpdate({ colorBackground: v })} />
              <p style={hintStyle}>Recolour the slides by role. Used with the theme picture on every slide.</p>
            </div>

            {/* Multi-Logo Management */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={labelStyle}>Logos ({normalizeLogos(t).length})</span>
              </div>

              {normalizeLogos(t).map((logo, idx) => (
                <div
                  key={`${logo.assetId}-${idx}`}
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    padding: 8,
                    background: "var(--raised)",
                    borderRadius: 6,
                    border: "1px solid var(--border)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-primary)" }}>
                      Logo #{idx + 1}
                    </span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {onInsertImage && logo.assetId ? (
                        <button
                          type="button"
                          onClick={() => onInsertImage(logo.assetId)}
                          title="Place this logo onto current slide canvas"
                          style={{
                            background: "var(--selection)",
                            color: "#fff",
                            border: "none",
                            borderRadius: 3,
                            fontSize: 10,
                            fontWeight: 600,
                            padding: "2px 6px",
                            cursor: "pointer",
                          }}
                        >
                          + Add to Slide
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => {
                          const currentLogos = normalizeLogos(t);
                          const nextLogos = currentLogos.filter((_, i) => i !== idx);
                          const patch = {
                            logos: nextLogos,
                            logoAssetId: nextLogos[0]?.assetId ?? null,
                            logoXIn: nextLogos[0]?.xIn ?? null,
                            logoYIn: nextLogos[0]?.yIn ?? null,
                            logoWidthIn: nextLogos[0]?.widthIn ?? null,
                            logoOpacity: nextLogos[0]?.opacity ?? null,
                            logo2AssetId: nextLogos[1]?.assetId ?? null,
                            logo2XIn: nextLogos[1]?.xIn ?? null,
                            logo2YIn: nextLogos[1]?.yIn ?? null,
                            logo2WidthIn: nextLogos[1]?.widthIn ?? null,
                            logo2Opacity: nextLogos[1]?.opacity ?? null,
                          };
                          onUpdate(patch);
                          void onSave(patch);
                        }}
                        title="Remove this logo from chapter theme"
                        style={{
                          background: "rgba(220, 38, 38, 0.12)",
                          border: "1px solid rgba(220, 38, 38, 0.3)",
                          borderRadius: 4,
                          cursor: "pointer",
                          color: "var(--danger, #dc2626)",
                          fontSize: 10,
                          fontWeight: 600,
                          padding: "2px 6px",
                          display: "flex",
                          alignItems: "center",
                          gap: 2,
                        }}
                      >
                        × Remove
                      </button>
                    </div>
                  </div>

                  <AssetUploadZone
                    label={`Replace Logo #${idx + 1}`}
                    assetId={logo.assetId}
                    chapterId={chapterId}
                    onUploaded={(newId) => {
                      const currentLogos = normalizeLogos(t);
                      const nextLogos = currentLogos.slice();
                      nextLogos[idx] = { ...nextLogos[idx], assetId: newId };
                      const patch = {
                        logos: nextLogos,
                        logoAssetId: nextLogos[0]?.assetId ?? null,
                        logoXIn: nextLogos[0]?.xIn ?? null,
                        logoYIn: nextLogos[0]?.yIn ?? null,
                        logoWidthIn: nextLogos[0]?.widthIn ?? null,
                        logoOpacity: nextLogos[0]?.opacity ?? null,
                        logo2AssetId: nextLogos[1]?.assetId ?? null,
                        logo2XIn: nextLogos[1]?.xIn ?? null,
                        logo2YIn: nextLogos[1]?.yIn ?? null,
                        logo2WidthIn: nextLogos[1]?.widthIn ?? null,
                        logo2Opacity: nextLogos[1]?.opacity ?? null,
                      };
                      onUpdate(patch);
                      void onSave(patch);
                    }}
                  />

                  <OpacityRow
                    label="Opacity"
                    value={logo.opacity ?? 1}
                    onChange={(v) => {
                      const currentLogos = normalizeLogos(t);
                      const nextLogos = currentLogos.slice();
                      nextLogos[idx] = { ...nextLogos[idx], opacity: v };
                      const patch = {
                        logos: nextLogos,
                        logoOpacity: nextLogos[0]?.opacity ?? null,
                      };
                      onUpdate(patch);
                    }}
                  />
                </div>
              ))}

              {/* Add New Logo Upload Zone */}
              <div style={{ marginTop: 2 }}>
                <AssetUploadZone
                  label="+ Add Logo"
                  assetId={null}
                  chapterId={chapterId}
                  onUploaded={(newId) => {
                    const currentLogos = normalizeLogos(t);
                    const offset = (currentLogos.length * 2.0 + 0.5) % 10.0;
                    const newLogo: LogoEntry = {
                      assetId: newId,
                      xIn: offset,
                      yIn: 6.0,
                      widthIn: 1.5,
                      opacity: 1,
                    };
                    const nextLogos = [...currentLogos, newLogo];
                    const patch = {
                      logos: nextLogos,
                      logoAssetId: nextLogos[0]?.assetId ?? null,
                      logoXIn: nextLogos[0]?.xIn ?? 0.5,
                      logoYIn: nextLogos[0]?.yIn ?? 6.0,
                      logoWidthIn: nextLogos[0]?.widthIn ?? 1.5,
                      logoOpacity: nextLogos[0]?.opacity ?? 1,
                      logo2AssetId: nextLogos[1]?.assetId ?? null,
                      logo2XIn: nextLogos[1]?.xIn ?? 2.5,
                      logo2YIn: nextLogos[1]?.yIn ?? 6.0,
                      logo2WidthIn: nextLogos[1]?.widthIn ?? 1.5,
                      logo2Opacity: nextLogos[1]?.opacity ?? 1,
                    };
                    onUpdate(patch);
                    void onSave(patch);
                  }}
                />
              </div>
              <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                Click any logo on slide canvas to drag & resize · Supports multiple co-sponsor logos
              </span>
            </div>

            {/* ----------------------------------------------------- */}
            {/* Header Section */}
            {/* ----------------------------------------------------- */}
            <div style={sectionBox}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={labelStyle}>Header</span>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {t.headerAssetId && (
                    <button
                      type="button"
                      onClick={() => {
                        const patch = { headerAssetId: null, headerEnabled: false };
                        onUpdate(patch);
                        void onSave(patch);
                      }}
                      title="Remove header image"
                      style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--danger, #dc2626)", fontSize: 14, lineHeight: 1, padding: 0, display: "inline-flex" }}
                    >
                      ×
                    </button>
                  )}
                  <EyeBtn enabled={t.headerEnabled} onToggle={() => onUpdate({ headerEnabled: !t.headerEnabled })} />
                </div>
              </div>
              
              <AssetUploadZone
                label="Upload header image"
                assetId={t.headerAssetId}
                chapterId={chapterId}
                onUploaded={(id) => {
                  const patch = { headerAssetId: id, headerEnabled: true };
                  onUpdate(patch);
                  void onSave(patch);
                }}
              />
              
              {t.headerEnabled && (
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                  <OpacityRow label="Band opacity" value={t.headerOpacity} onChange={(v) => onUpdate({ headerOpacity: v })} />
                  {/* Height slider */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1, whiteSpace: "nowrap" }}>Height (in)</span>
                    <input
                      type="range"
                      min={0.2}
                      max={2.5}
                      step={0.05}
                      value={t.headerHeightIn ?? 0.6}
                      onChange={(e) => onUpdate({ headerHeightIn: Number(e.target.value) })}
                      onMouseUp={() => void onSave({ headerHeightIn: t.headerHeightIn ?? 0.6 })}
                      style={{ flex: 2, accentColor: "var(--selection)" }}
                    />
                    <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "monospace", width: 36, textAlign: "right" }}>
                      {(t.headerHeightIn ?? 0.6).toFixed(2)}″
                    </span>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                <div style={{ ...labelStyle, marginBottom: 8 }}>Header text</div>
                <input
                  type="text"
                  value={t.headerText ?? ""}
                  onChange={(e) => onUpdate({ headerText: e.target.value || null })}
                  onBlur={() => void onSave({ headerText: t.headerText || null })}
                  placeholder="Text displayed on header band…"
                  style={{ fontSize: 12, padding: "5px 8px", borderRadius: 3, border: "1px solid var(--border)", background: "var(--raised)", color: "var(--text-primary)", width: "100%", boxSizing: "border-box" }}
                />
                {t.headerText && (
                  <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                    <ColorRow label="Text color" value={t.headerTextColor ?? "#FFFFFF"} onChange={(v) => { onUpdate({ headerTextColor: v }); void onSave({ headerTextColor: v }); }} />
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Size (pt)</span>
                      <input type="range" min={6} max={48} step={1} value={t.headerTextSize ?? 12}
                        onChange={(e) => onUpdate({ headerTextSize: Number(e.target.value) })}
                        onMouseUp={() => void onSave({ headerTextSize: t.headerTextSize ?? 12 })}
                        style={{ flex: 3 }} />
                      <span style={{ fontSize: 11, width: 24, textAlign: "right" }}>{t.headerTextSize ?? 12}</span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="button" onClick={() => { const next = !t.headerTextBold; onUpdate({ headerTextBold: next }); void onSave({ headerTextBold: next }); }}
                        style={{ fontSize: 11, padding: "3px 12px", border: "1px solid var(--border)", borderRadius: 3, fontWeight: 700,
                          background: t.headerTextBold ? "var(--selection)" : "var(--raised)", color: t.headerTextBold ? "#fff" : "var(--text-primary)", cursor: "pointer" }}>B</button>
                      <button type="button" onClick={() => { const next = !t.headerTextItalic; onUpdate({ headerTextItalic: next }); void onSave({ headerTextItalic: next }); }}
                        style={{ fontSize: 11, padding: "3px 12px", border: "1px solid var(--border)", borderRadius: 3, fontStyle: "italic",
                          background: t.headerTextItalic ? "var(--selection)" : "var(--raised)", color: t.headerTextItalic ? "#fff" : "var(--text-primary)", cursor: "pointer" }}>I</button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ----------------------------------------------------- */}
            {/* Footer Section */}
            {/* ----------------------------------------------------- */}
            <div style={sectionBox}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={labelStyle}>Footer</span>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {t.footerAssetId && (
                    <button
                      type="button"
                      onClick={() => {
                        const patch = { footerAssetId: null, footerEnabled: false };
                        onUpdate(patch);
                        void onSave(patch);
                      }}
                      title="Remove footer image"
                      style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--danger, #dc2626)", fontSize: 14, lineHeight: 1, padding: 0, display: "inline-flex" }}
                    >
                      ×
                    </button>
                  )}
                  <EyeBtn enabled={t.footerEnabled} onToggle={() => onUpdate({ footerEnabled: !t.footerEnabled })} />
                </div>
              </div>
              
              <AssetUploadZone
                label="Upload footer image"
                assetId={t.footerAssetId}
                chapterId={chapterId}
                onUploaded={(id) => {
                  const patch = { footerAssetId: id, footerEnabled: true };
                  onUpdate(patch);
                  void onSave(patch);
                }}
              />
              
              {t.footerEnabled && (
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                  <OpacityRow label="Band opacity" value={t.footerOpacity} onChange={(v) => onUpdate({ footerOpacity: v })} />
                  {/* Height slider */}
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1, whiteSpace: "nowrap" }}>Height (in)</span>
                    <input
                      type="range"
                      min={0.2}
                      max={2.5}
                      step={0.05}
                      value={t.footerHeightIn ?? 1.1}
                      onChange={(e) => onUpdate({ footerHeightIn: Number(e.target.value) })}
                      onMouseUp={() => void onSave({ footerHeightIn: t.footerHeightIn ?? 1.1 })}
                      style={{ flex: 2, accentColor: "var(--selection)" }}
                    />
                    <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "monospace", width: 36, textAlign: "right" }}>
                      {(t.footerHeightIn ?? 1.1).toFixed(2)}″
                    </span>
                  </div>
                </div>
              )}

              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                <div style={{ ...labelStyle, marginBottom: 8 }}>Footer text</div>
                <input
                  type="text"
                  value={t.footerText ?? ""}
                  onChange={(e) => onUpdate({ footerText: e.target.value || null })}
                  onBlur={() => void onSave({ footerText: t.footerText || null })}
                  placeholder="Text displayed on footer band…"
                  style={{ fontSize: 12, padding: "5px 8px", borderRadius: 3, border: "1px solid var(--border)", background: "var(--raised)", color: "var(--text-primary)", width: "100%", boxSizing: "border-box" }}
                />
                {t.footerText && (
                  <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                    <ColorRow label="Text color" value={t.footerTextColor ?? "#FFFFFF"} onChange={(v) => { onUpdate({ footerTextColor: v }); void onSave({ footerTextColor: v }); }} />
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Size (pt)</span>
                      <input type="range" min={6} max={48} step={1} value={t.footerTextSize ?? 12}
                        onChange={(e) => onUpdate({ footerTextSize: Number(e.target.value) })}
                        onMouseUp={() => void onSave({ footerTextSize: t.footerTextSize ?? 12 })}
                        style={{ flex: 3 }} />
                      <span style={{ fontSize: 11, width: 24, textAlign: "right" }}>{t.footerTextSize ?? 12}</span>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="button" onClick={() => { const next = !t.footerTextBold; onUpdate({ footerTextBold: next }); void onSave({ footerTextBold: next }); }}
                        style={{ fontSize: 11, padding: "3px 12px", border: "1px solid var(--border)", borderRadius: 3, fontWeight: 700,
                          background: t.footerTextBold ? "var(--selection)" : "var(--raised)", color: t.footerTextBold ? "#fff" : "var(--text-primary)", cursor: "pointer" }}>B</button>
                      <button type="button" onClick={() => { const next = !t.footerTextItalic; onUpdate({ footerTextItalic: next }); void onSave({ footerTextItalic: next }); }}
                        style={{ fontSize: 11, padding: "3px 12px", border: "1px solid var(--border)", borderRadius: 3, fontStyle: "italic",
                          background: t.footerTextItalic ? "var(--selection)" : "var(--raised)", color: t.footerTextItalic ? "#fff" : "var(--text-primary)", cursor: "pointer" }}>I</button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ----------------------------------------------------- */}
            {/* Background Section */}
            {/* ----------------------------------------------------- */}
            <div style={sectionBox}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={labelStyle}>Background</span>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {t.bgAssetId && (
                    <button
                      type="button"
                      onClick={() => {
                        const patch = { bgAssetId: null, bgEnabled: false };
                        onUpdate(patch);
                        void onSave(patch);
                      }}
                      title="Remove background image"
                      style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--danger, #dc2626)", fontSize: 14, lineHeight: 1, padding: 0, display: "inline-flex" }}
                    >
                      ×
                    </button>
                  )}
                  <EyeBtn enabled={t.bgEnabled} onToggle={() => onUpdate({ bgEnabled: !t.bgEnabled })} />
                </div>
              </div>
              
              <AssetUploadZone
                label="Upload background image"
                assetId={t.bgAssetId}
                chapterId={chapterId}
                onUploaded={(id) => {
                  const patch = { bgAssetId: id, bgEnabled: true };
                  onUpdate(patch);
                  void onSave(patch);
                }}
              />
              
              {t.bgAssetId && (
                <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                  <OpacityRow
                    label="Opacity"
                    value={t.bgOpacity}
                    onChange={(v) => onUpdate({ bgOpacity: v })}
                  />
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Fit</span>
                    <div style={{ display: "flex", gap: 4 }}>
                      {(["cover", "contain", "fill"] as const).map((fit) => (
                        <button
                          key={fit}
                          type="button"
                          onClick={() => onUpdate({ bgFit: fit })}
                          style={{
                            fontSize: 10,
                            padding: "3px 7px",
                            border: "1px solid var(--border-strong)",
                            borderRadius: 3,
                            background: (t.bgFit ?? "cover") === fit ? "var(--selection)" : "var(--raised)",
                            color: (t.bgFit ?? "cover") === fit ? "#fff" : "var(--text-secondary)",
                            cursor: "pointer",
                            fontFamily: "inherit",
                          }}
                        >
                          {fit.charAt(0).toUpperCase() + fit.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Page numbers */}
            <div style={sectionBox}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: pageNumber?.enabled ? 8 : 0 }}>
                <span style={labelStyle}>Page numbers</span>
                <input
                  type="checkbox"
                  aria-label="Show page numbers"
                  checked={Boolean(pageNumber?.enabled)}
                  onChange={(e) => patchPageNumber({ enabled: e.target.checked })}
                  style={{ cursor: "pointer" }}
                />
              </div>

              {pageNumber?.enabled ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <ColorRow
                    label="Page number colour"
                    value={pageNumber.color}
                    onChange={(v) => patchPageNumber({ color: v })}
                  />
                  <div style={fieldGrid}>
                    <NumberField label="Page number size (pt)" caption="Size (pt)" value={pageNumber.fontSizePt} min={6} max={96} step={1} onCommit={(v) => patchPageNumber({ fontSizePt: v })} />
                    <label style={fieldLabel}>
                      <span>Digits</span>
                      <select
                        aria-label="Page number digits"
                        value={String(pageNumber.minDigits)}
                        onChange={(e) => patchPageNumber({ minDigits: Number(e.target.value) as 1 | 2 | 3 })}
                        style={smallInputStyle}
                      >
                        <option value="1">1 (7)</option>
                        <option value="2">2 (07)</option>
                        <option value="3">3 (007)</option>
                      </select>
                    </label>
                    <label style={fieldLabel}>
                      <span>Align</span>
                      <select
                        aria-label="Page number alignment"
                        value={pageNumber.align}
                        onChange={(e) => patchPageNumber({ align: e.target.value as "left" | "center" | "right" })}
                        style={smallInputStyle}
                      >
                        <option value="left">Left</option>
                        <option value="center">Centre</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                    <label style={{ ...fieldLabel, flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <input
                        type="checkbox"
                        aria-label="Page number bold"
                        checked={pageNumber.bold}
                        onChange={(e) => patchPageNumber({ bold: e.target.checked })}
                      />
                      <span>Bold</span>
                    </label>
                  </div>

                  <div style={{ ...labelStyle, marginTop: 4 }}>Box (inches)</div>
                  <div style={fieldGrid}>
                    <NumberField label="Page number X (in)" caption="X" value={pageNumber.xIn} min={0} max={13.333} step={0.01} onCommit={(v) => patchPageNumber({ xIn: v })} />
                    <NumberField label="Page number Y (in)" caption="Y" value={pageNumber.yIn} min={0} max={7.5} step={0.01} onCommit={(v) => patchPageNumber({ yIn: v })} />
                    <NumberField label="Page number width (in)" caption="Width" value={pageNumber.widthIn} min={0.01} max={13.333} step={0.01} onCommit={(v) => patchPageNumber({ widthIn: v })} />
                    <NumberField label="Page number height (in)" caption="Height" value={pageNumber.heightIn} min={0.01} max={7.5} step={0.01} onCommit={(v) => patchPageNumber({ heightIn: v })} />
                  </div>

                  <div style={{ ...labelStyle, marginTop: 4 }}>Icon (optional, png or jpeg)</div>
                  <AssetUploadZone
                    label="Page number icon"
                    assetId={pageNumber.iconAssetId}
                    chapterId={chapterId}
                    onUploaded={(id) =>
                      patchSettings({
                        pageNumber: pageNumber.iconAssetId
                          ? mergePageNumber(pageNumber, { iconAssetId: id })
                          : withPageNumberIcon(pageNumber, id),
                      })
                    }
                  />
                  {pageNumber.iconAssetId ? (
                    <>
                      <div style={fieldGrid}>
                        <NumberField label="Icon X (in)" caption="X" value={pageNumber.iconXIn ?? 0} min={0} max={13.333} step={0.01} onCommit={(v) => patchPageNumber({ iconXIn: v })} />
                        <NumberField label="Icon Y (in)" caption="Y" value={pageNumber.iconYIn ?? 0} min={0} max={7.5} step={0.01} onCommit={(v) => patchPageNumber({ iconYIn: v })} />
                        <NumberField label="Icon width (in)" caption="Width" value={pageNumber.iconWidthIn ?? 0.3} min={0.01} max={13.333} step={0.01} onCommit={(v) => patchPageNumber({ iconWidthIn: v })} />
                        <NumberField label="Icon height (in)" caption="Height" value={pageNumber.iconHeightIn ?? 0.3} min={0.01} max={7.5} step={0.01} onCommit={(v) => patchPageNumber({ iconHeightIn: v })} />
                      </div>
                      <button
                        type="button"
                        onClick={() => patchSettings({ pageNumber: withoutPageNumberIcon(pageNumber) })}
                        style={{ ...barButton, color: "var(--danger, #dc2626)", alignSelf: "flex-start" }}
                      >
                        Remove icon
                      </button>
                    </>
                  ) : null}
                </div>
              ) : null}
              <p style={hintStyle}>Used with the theme picture on every slide.</p>
            </div>

            {/* Countdown Timer Section */}
            <div style={sectionBox}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: t.timerEnabled ? 8 : 0 }}>
                <span style={labelStyle}>Countdown Timer</span>
                <input
                  type="checkbox"
                  checked={Boolean(t.timerEnabled)}
                  onChange={(e) => onUpdate({ timerEnabled: e.target.checked })}
                  style={{ cursor: "pointer" }}
                />
              </div>

              {t.timerEnabled && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>Timer Duration</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <input
                        type="number"
                        min={5}
                        max={300}
                        value={t.timerSeconds ?? 30}
                        onChange={(e) => onUpdate({ timerSeconds: parseInt(e.target.value, 10) || 30 })}
                        style={{
                          width: 54,
                          padding: "2px 4px",
                          fontSize: 11,
                          border: "1px solid var(--border)",
                          borderRadius: 4,
                          background: "var(--raised)",
                          color: "var(--text-primary)",
                          textAlign: "center",
                        }}
                      />
                      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>sec</span>
                    </div>
                  </div>

                  <ColorRow label="Timer background" value={t.timerBgColor} onChange={(v) => onUpdate({ timerBgColor: v })} />
                  <ColorRow label="Timer number colour" value={t.timerTextColor} onChange={(v) => onUpdate({ timerTextColor: v })} />
                  <div style={fieldGrid}>
                    <label style={fieldLabel}>
                      <span>Shape</span>
                      <select
                        aria-label="Timer shape"
                        value={t.timerShape ?? "rect"}
                        onChange={(e) => onUpdate({ timerShape: e.target.value })}
                        style={smallInputStyle}
                      >
                        {TIMER_SHAPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={fieldLabel}>
                      <span>Font</span>
                      <select
                        aria-label="Timer font"
                        value={t.timerFontFamily ?? "Calibri"}
                        onChange={(e) => onUpdate({ timerFontFamily: e.target.value })}
                        style={smallInputStyle}
                      >
                        {[...new Set([...TIMER_FONTS, t.timerFontFamily ?? "Calibri"])].map((font) => (
                          <option key={font} value={font}>
                            {font}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <p style={{ ...hintStyle, margin: 0 }}>Styles the countdown video when slides use the theme picture.</p>

                  {onInsertImage && (
                    <button
                      type="button"
                      onClick={() => onInsertImage("timer")}
                      style={{
                        width: "100%",
                        padding: "5px 8px",
                        fontSize: 11,
                        fontWeight: 600,
                        borderRadius: 4,
                        border: "1px solid var(--border)",
                        background: "var(--selection)",
                        color: "#FFFFFF",
                        cursor: "pointer",
                        marginTop: 4,
                        textAlign: "center",
                      }}
                    >
                      ⏱️ Place Timer on Active Slide
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Meeting Soundtrack Section */}
            <ThemeAudioSection chapterId={chapterId} />
          </div>
      </div>

      {/* Copy / Paste theme */}
      <div style={{ padding: "6px 10px 0", display: "flex", gap: 6, flexShrink: 0 }}>
        <button
          type="button"
          onClick={handleCopyTheme}
          title="Copy all theme settings to clipboard"
          style={{
            flex: 1,
            height: 28,
            fontSize: 11,
            border: "1px solid var(--border-strong)",
            borderRadius: 4,
            background: copyFlash ? "var(--selection)" : "var(--raised)",
            color: copyFlash ? "#fff" : "var(--text-secondary)",
            cursor: "pointer",
            fontFamily: "inherit",
          }}
        >
          {copyFlash ? "Copied!" : "Copy Theme"}
        </button>
        <button
          type="button"
          onClick={handlePasteTheme}
          title="Paste theme settings from clipboard"
          style={{
            flex: 1,
            height: 28,
            fontSize: 11,
            border: "1px solid var(--border-strong)",
            borderRadius: 4,
            background: pasteFlash ? "var(--selection)" : "var(--raised)",
            color: pasteFlash ? "#fff" : "var(--text-secondary)",
            cursor: "pointer",
            fontFamily: "inherit",
          }}
        >
          {pasteFlash ? "Pasted!" : "Paste Theme"}
        </button>
      </div>

      {/* Save button */}
      <div style={{ padding: "8px 10px", borderTop: "1px solid var(--border)", flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => onSave()}
          disabled={saveStatus === "saving"}
          style={{
            width: "100%",
            height: 32,
            background: saveStatus === "saved" ? "var(--success, #16a34a)" : saveStatus === "error" ? "var(--danger)" : "var(--selection)",
            color: "#FFFFFF",
            border: "none",
            borderRadius: 4,
            fontSize: 12,
            fontWeight: 600,
            cursor: saveStatus === "saving" ? "default" : "pointer",
            fontFamily: "inherit",
          }}
        >
          {saveBtnLabel}
        </button>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Theme bar: named themes (switch, copy, rename, delete)
// ─────────────────────────────────────────────────────────────
type ThemeEditor = ReturnType<typeof useThemePresetEditor>;

const barButton: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 600,
  padding: "3px 8px",
  borderRadius: 4,
  border: "1px solid var(--border-strong)",
  background: "var(--raised)",
  color: "var(--text-primary)",
  cursor: "pointer",
  fontFamily: "inherit",
};

function ThemeBar({ editor }: { editor: ThemeEditor }) {
  const [nameMode, setNameMode] = useState<"create" | "rename" | null>(null);
  const [name, setName] = useState("");
  const { presets, selected, activePreset, busy } = editor;
  const hasPresets = presets.length > 0;

  const openNameForm = (mode: "create" | "rename") => {
    setName(mode === "rename" ? (selected?.name ?? "") : "");
    setNameMode(mode);
  };

  const trimmedName = name.trim();
  const ownId = nameMode === "rename" ? selected?.id : null;
  const nameTaken = presets.some((p) => p.name === trimmedName && p.id !== ownId);
  const nameInvalid = trimmedName.length === 0 || trimmedName.length > 60 || nameTaken;

  const submitName = async () => {
    if (nameInvalid) return;
    const ok = nameMode === "rename" ? await editor.rename(trimmedName) : await editor.create(trimmedName);
    if (ok) setNameMode(null);
  };

  const statusText = !selected
    ? "Editing the current theme."
    : selected.isActive
      ? `Editing ${selected.name} (the active theme).`
      : `Editing ${selected.name} (not active). The chapter still uses ${activePreset?.name ?? "the current theme"}, and slides in the editor show that one.`;

  return (
    <div style={{ ...sectionBox, display: "flex", flexDirection: "column", gap: 6 }} data-testid="theme-bar">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <label htmlFor="theme-select" style={labelStyle}>
          Theme
        </label>
        {hasPresets ? (
          <select
            id="theme-select"
            value={editor.selectedId}
            disabled={busy}
            onChange={(e) => void editor.select(e.target.value)}
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 12,
              padding: "4px 6px",
              borderRadius: 3,
              border: "1px solid var(--border)",
              background: "var(--raised)",
              color: "var(--text-primary)",
            }}
          >
            {activePreset === null ? <option value={ROW_THEME_ID}>Current theme · active</option> : null}
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.isActive ? `${p.name} · active` : p.name}
              </option>
            ))}
          </select>
        ) : (
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>Current theme</span>
        )}
      </div>

      <div
        data-testid="theme-editing-status"
        style={{
          fontSize: 10,
          lineHeight: 1.35,
          color: selected && !selected.isActive ? "var(--warning, #b45309)" : "var(--text-muted)",
        }}
      >
        {statusText}
      </div>

      {nameMode ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitName();
          }}
          style={{ display: "flex", flexDirection: "column", gap: 4 }}
        >
          <input
            type="text"
            aria-label="Theme name"
            value={name}
            maxLength={60}
            autoFocus
            placeholder={nameMode === "create" ? "Name for the new theme" : "New name"}
            onChange={(e) => setName(e.target.value)}
            style={{
              fontSize: 12,
              padding: "4px 6px",
              borderRadius: 3,
              border: "1px solid var(--border)",
              background: "var(--raised)",
              color: "var(--text-primary)",
              width: "100%",
              boxSizing: "border-box",
            }}
          />
          {nameTaken ? (
            <span style={{ fontSize: 10, color: "var(--danger, #dc2626)" }}>That name is already used.</span>
          ) : null}
          <div style={{ display: "flex", gap: 6 }}>
            <button type="submit" disabled={busy || nameInvalid} style={barButton}>
              {nameMode === "create" ? "Create" : "Rename theme"}
            </button>
            <button type="button" onClick={() => setNameMode(null)} style={barButton}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {selected && !selected.isActive ? (
            <button
              type="button"
              disabled={busy}
              style={{ ...barButton, background: "var(--selection)", color: "#fff", border: "none" }}
              onClick={() => {
                if (window.confirm(`Switch the chapter to ${selected.name}? New decks will use it.`)) {
                  void editor.activate();
                }
              }}
            >
              Activate
            </button>
          ) : null}
          <button type="button" disabled={busy} style={barButton} onClick={() => openNameForm("create")}>
            Save as new…
          </button>
          {selected ? (
            <>
              <button type="button" disabled={busy} style={barButton} onClick={() => openNameForm("rename")}>
                Rename
              </button>
              <button
                type="button"
                disabled={busy || selected.isActive}
                title={selected.isActive ? "The active theme cannot be deleted" : undefined}
                style={{ ...barButton, color: selected.isActive ? "var(--text-muted)" : "var(--danger, #dc2626)" }}
                onClick={() => {
                  if (window.confirm(`Delete "${selected.name}"? This cannot be undone.`)) {
                    void editor.remove();
                  }
                }}
              >
                Delete
              </button>
            </>
          ) : null}
        </div>
      )}

      {editor.notice ? (
        <div
          role={editor.notice.kind === "error" ? "alert" : "status"}
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 6,
            fontSize: 10,
            lineHeight: 1.35,
            color: editor.notice.kind === "error" ? "var(--danger, #dc2626)" : "var(--text-secondary)",
          }}
        >
          <span>{editor.notice.text}</span>
          <button
            type="button"
            onClick={editor.dismissNotice}
            aria-label="Dismiss message"
            style={{ background: "transparent", border: "none", cursor: "pointer", color: "inherit", padding: 0 }}
          >
            ×
          </button>
        </div>
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

const CHROME_OPTIONS = [
  { value: "LEGACY", label: "Classic pieces (header, footer, background as separate layers)" },
  { value: "BASE_LAYOUT", label: "Theme picture on every slide" },
] as const;

const hintStyle: React.CSSProperties = {
  fontSize: 10,
  color: "var(--text-muted)",
  margin: "6px 0 0 0",
  lineHeight: 1.35,
};

const textInputStyle: React.CSSProperties = {
  fontSize: 12,
  padding: "5px 8px",
  borderRadius: 3,
  border: "1px solid var(--border)",
  background: "var(--raised)",
  color: "var(--text-primary)",
  width: "100%",
  boxSizing: "border-box",
};

const smallInputStyle: React.CSSProperties = {
  fontSize: 11,
  padding: "3px 4px",
  borderRadius: 3,
  border: "1px solid var(--border)",
  background: "var(--raised)",
  color: "var(--text-primary)",
  width: "100%",
  boxSizing: "border-box",
  minWidth: 0,
};

const fieldGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 6,
};

const fieldLabel: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 2,
  fontSize: 10,
  color: "var(--text-secondary)",
};

// Number box that keeps what is being typed until the field is left, and reports every valid number.
function NumberField({
  label,
  caption,
  value,
  min,
  max,
  step,
  onCommit,
}: {
  label: string;
  caption: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onCommit: (value: number) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <label style={fieldLabel}>
      <span>{caption}</span>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={typed ?? String(Number(value.toFixed(3)))}
        onChange={(e) => {
          setTyped(e.target.value);
          const parsed = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(parsed)) onCommit(parsed);
        }}
        onBlur={() => setTyped(null)}
        style={smallInputStyle}
      />
    </label>
  );
}

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  color: "var(--text-muted)",
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: 0.4,
};

const sectionBox: React.CSSProperties = {
  padding: "6px 8px",
  border: "1px solid var(--border)",
  borderRadius: 4,
  background: "var(--surface, var(--raised))",
};

function EyeBtn({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text-muted)", display: "inline-flex" }}
    >
      {enabled ? <Eye size={12} /> : <EyeOff size={12} />}
    </button>
  );
}

function hexWithAlpha(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}
