"use client";

import { useCallback, useRef, useState } from "react";
import { Upload, Eye, EyeOff, Palette, ChevronDown, ChevronRight } from "lucide-react";
import type { ChapterThemeData, ThemeSaveStatus } from "../hooks/useChapterTheme";
import { useResolvedAssetUrl, useUrlImage } from "../lib/seed-assets";
import { useChapterAssets, type ChapterAsset } from "../lib/assets-context";
import { COLOR_PRESETS } from "../lib/theme-presets";
import { extractDominantColors } from "../lib/extract-colors";

// Mini preview dimensions match a 16:9 slide thumbnail
const PREVIEW_W = 228;
const PREVIEW_H = 128;
const PX_PER_IN = PREVIEW_W / 13.333; // ≈ 17.1 px/in

function clamp(min: number, max: number, v: number) {
  return Math.min(max, Math.max(min, v));
}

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

// ─────────────────────────────────────────────────────────────
// Sub-component: drag-and-drop mini slide preview
// ─────────────────────────────────────────────────────────────
function SlidePreview({
  theme,
  onUpdate,
}: {
  theme: ChapterThemeData;
  onUpdate: (patch: Partial<ChapterThemeData>) => void;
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

  const headerH = (theme.headerHeightIn ?? 1.0) * PX_PER_IN;
  const footerH = (theme.footerHeightIn ?? 0.5) * PX_PER_IN;

  const chNameX = (theme.chapterNameXIn ?? 0.5) * PX_PER_IN;
  const chNameY = (theme.chapterNameYIn ?? 6.5) * PX_PER_IN;
  const chNameSize = ((theme.chapterNameSizePt ?? 11) * PX_PER_IN) / 72;
  const accentH = (theme.accentLineThickIn ?? 0.05) * PX_PER_IN;

  const startDrag = useCallback(
    (kind: "header-resize" | "footer-resize" | "chname-move", e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const t = themeRef.current;
      const startHeaderH = t.headerHeightIn ?? 1.0;
      const startFooterH = t.footerHeightIn ?? 0.5;
      const startChNameX = t.chapterNameXIn ?? 0.5;
      const startChNameY = t.chapterNameYIn ?? 6.5;

      const onMove = (me: MouseEvent) => {
        const dy = me.clientY - startClientY;
        const dx = me.clientX - startClientX;
        if (kind === "header-resize") {
          onUpdate({ headerHeightIn: clamp(0.1, 3.5, startHeaderH + dy / PX_PER_IN) });
        } else if (kind === "footer-resize") {
          onUpdate({ footerHeightIn: clamp(0.1, 3.5, startFooterH - dy / PX_PER_IN) });
        } else if (kind === "chname-move") {
          onUpdate({
            chapterNameXIn: clamp(0, 13.333, startChNameX + dx / PX_PER_IN),
            chapterNameYIn: clamp(0, 7.5, startChNameY + dy / PX_PER_IN),
          });
        }
      };

      const onUp = () => {
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [onUpdate],
  );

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
          {/* Resize handle */}
          <div
            onMouseDown={(e) => startDrag("header-resize", e)}
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              height: 6,
              cursor: "ns-resize",
              background: "rgba(255,255,255,0.25)",
            }}
            title="Drag to resize header height"
          />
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
          {/* Resize handle */}
          <div
            onMouseDown={(e) => startDrag("footer-resize", e)}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              height: 6,
              cursor: "ns-resize",
              background: "rgba(255,255,255,0.25)",
            }}
            title="Drag to resize footer height"
          />
        </div>
      )}

      {/* Chapter name text */}
      {theme.chapterNameEnabled && theme.chapterName && (
        <div
          onMouseDown={(e) => startDrag("chname-move", e)}
          style={{
            position: "absolute",
            left: chNameX,
            top: chNameY,
            fontSize: chNameSize,
            color: theme.chapterNameColor ?? "#FFFFFF",
            cursor: "move",
            whiteSpace: "nowrap",
            textShadow: "0 1px 2px rgba(0,0,0,0.6)",
            fontWeight: 600,
            lineHeight: 1,
          }}
          title="Drag to reposition chapter name"
        >
          {theme.chapterName}
        </div>
      )}

      {/* Logo preview */}
      {logoUrl ? (
        <div style={{
          position: "absolute",
          left: (theme.logoXIn ?? 0.5) * PX_PER_IN,
          top: (theme.logoYIn ?? 6.0) * PX_PER_IN,
          width: (theme.logoWidthIn ?? 1.5) * PX_PER_IN,
          height: logoImg
            ? (theme.logoWidthIn ?? 1.5) * PX_PER_IN / (logoImg.naturalWidth / logoImg.naturalHeight)
            : (theme.logoWidthIn ?? 1.5) * PX_PER_IN,
          opacity: theme.logoOpacity ?? 1,
          pointerEvents: "none",
        }}>
          <img src={logoUrl} alt="Logo" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
        </div>
      ) : (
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
      )}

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
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
      <label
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
// Sub-component: collapsible section header
// ─────────────────────────────────────────────────────────────
function SectionHeader({
  label,
  enabled,
  onToggle,
  open,
  onOpenToggle,
}: {
  label: string;
  enabled: boolean;
  onToggle: () => void;
  open: boolean;
  onOpenToggle: () => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        height: 28,
        cursor: "pointer",
        userSelect: "none",
      }}
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onOpenToggle(); }}
        style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--text-muted)", display: "inline-flex", padding: 0 }}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
      </button>
      <span
        onClick={onOpenToggle}
        style={{ fontSize: 10, color: "var(--text-secondary)", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, flex: 1 }}
      >
        {label}
      </span>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggle(); }}
        style={{ background: "transparent", border: "none", cursor: "pointer", color: enabled ? "var(--selection)" : "var(--text-muted)", display: "inline-flex", padding: 0 }}
        title={enabled ? `Disable ${label}` : `Enable ${label}`}
      >
        {enabled ? <Eye size={12} /> : <EyeOff size={12} />}
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Main ThemeTab component
// ─────────────────────────────────────────────────────────────
export function ThemeTab({
  theme,
  saveStatus,
  chapterId,
  onUpdate,
  onSave,
  timerRunning,
  timerDisplay,
  onTimerStart,
  onTimerPause,
  onTimerReset,
}: {
  theme: ChapterThemeData | null;
  saveStatus: ThemeSaveStatus;
  chapterId: string | null;
  onUpdate: (patch: Partial<ChapterThemeData>) => void;
  onSave: (data?: Partial<Omit<ChapterThemeData, "id" | "chapterId">>) => void | Promise<void>;
  timerRunning?: boolean;
  timerDisplay?: number;
  onTimerStart?: () => void;
  onTimerPause?: () => void;
  onTimerReset?: () => void;
}) {
  const [section, setSection] = useState<"brand" | "colors">("brand");
  const [openGradient, setOpenGradient] = useState(false);
  const [openAccent, setOpenAccent] = useState(false);
  const [openChName, setOpenChName] = useState(false);
  const [openTimer, setOpenTimer] = useState(false);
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
    headerHeightIn: 1.0,
    headerEnabled: false,
    headerOpacity: null,
    footerAssetId: null,
    footerHeightIn: 0.5,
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

  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Section tabs */}
      <div style={{ display: "flex", borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
        {(["brand", "colors"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSection(s)}
            style={{
              flex: 1,
              height: 32,
              fontSize: 11,
              fontWeight: 600,
              background: "transparent",
              border: "none",
              borderBottom: section === s ? "2px solid var(--selection)" : "2px solid transparent",
              color: section === s ? "var(--text-primary)" : "var(--text-muted)",
              cursor: "pointer",
              textTransform: "uppercase",
              letterSpacing: 0.4,
              fontFamily: "inherit",
            }}
          >
            {s === "brand" ? "Brand" : "Colors"}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: "10px 10px 12px" }}>
        {section === "brand" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Mini preview */}
            <SlidePreview theme={t} onUpdate={onUpdate} />

            {/* Logo */}
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={labelStyle}>Logo</span>
                {t.logoAssetId && (
                  <button type="button" onClick={() => onUpdate({ logoAssetId: null })} title="Remove logo"
                    style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--danger, #dc2626)", fontSize: 14, lineHeight: 1, padding: 0, display: "inline-flex" }}>
                    ×
                  </button>
                )}
              </div>
              <AssetUploadZone label="Upload logo" assetId={t.logoAssetId} chapterId={chapterId}
                onUploaded={(id) => onUpdate({ logoAssetId: id })} />
              {t.logoAssetId && (
                <OpacityRow label="Opacity" value={t.logoOpacity} onChange={(v) => onUpdate({ logoOpacity: v })} />
              )}
              {t.logoAssetId && (
                <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                  Click logo on slide to select · drag to move · handles to resize
                </span>
              )}
            </div>

            {/* Asset upload grid */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={labelStyle}>Header</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    {t.headerAssetId && (
                      <button type="button" onClick={() => onUpdate({ headerAssetId: null })} title="Remove header image"
                        style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--danger, #dc2626)", fontSize: 14, lineHeight: 1, padding: 0, display: "inline-flex" }}>
                        ×
                      </button>
                    )}
                    <EyeBtn enabled={t.headerEnabled} onToggle={() => onUpdate({ headerEnabled: !t.headerEnabled })} />
                  </div>
                </div>
                <AssetUploadZone
                  label="Upload header"
                  assetId={t.headerAssetId}
                  chapterId={chapterId}
                  onUploaded={(id) => onUpdate({ headerAssetId: id })}
                />
                {t.headerEnabled && (
                  <OpacityRow label="Band opacity" value={t.headerOpacity} onChange={(v) => onUpdate({ headerOpacity: v })} />
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={labelStyle}>Footer</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    {t.footerAssetId && (
                      <button type="button" onClick={() => onUpdate({ footerAssetId: null, footerEnabled: false })} title="Remove footer image"
                        style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--danger, #dc2626)", fontSize: 14, lineHeight: 1, padding: 0, display: "inline-flex" }}>
                        ×
                      </button>
                    )}
                    <EyeBtn enabled={t.footerEnabled} onToggle={() => onUpdate({ footerEnabled: !t.footerEnabled })} />
                  </div>
                </div>
                <AssetUploadZone
                  label="Upload footer"
                  assetId={t.footerAssetId}
                  chapterId={chapterId}
                  onUploaded={(id) => onUpdate({ footerAssetId: id })}
                />
                {t.footerEnabled && (
                  <OpacityRow label="Band opacity" value={t.footerOpacity} onChange={(v) => onUpdate({ footerOpacity: v })} />
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={labelStyle}>Background</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    {t.bgAssetId && (
                      <button type="button" onClick={() => onUpdate({ bgAssetId: null, bgEnabled: false })} title="Remove background image"
                        style={{ background: "transparent", border: "none", cursor: "pointer", color: "var(--danger, #dc2626)", fontSize: 14, lineHeight: 1, padding: 0, display: "inline-flex" }}>
                        ×
                      </button>
                    )}
                    <EyeBtn enabled={t.bgEnabled} onToggle={() => onUpdate({ bgEnabled: !t.bgEnabled })} />
                  </div>
                </div>
                <AssetUploadZone
                  label="Upload background"
                  assetId={t.bgAssetId}
                  chapterId={chapterId}
                  onUploaded={(id) => onUpdate({ bgAssetId: id, bgEnabled: true })}
                />
              </div>
            </div>

            {/* Header text — full-width section */}
            <div style={sectionBox}>
              <div style={{ ...labelStyle, marginBottom: 8 }}>Header text</div>
              <input
                type="text"
                value={t.headerText ?? ""}
                onChange={(e) => onUpdate({ headerText: e.target.value || null })}
                placeholder="Text displayed on header band…"
                style={{ fontSize: 12, padding: "5px 8px", borderRadius: 3, border: "1px solid var(--border)", background: "var(--raised)", color: "var(--text-primary)", width: "100%", boxSizing: "border-box" }}
              />
              {t.headerText && (
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                  <ColorRow label="Text color" value={t.headerTextColor ?? "#FFFFFF"} onChange={(v) => onUpdate({ headerTextColor: v })} />
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Size (pt)</span>
                    <input type="range" min={6} max={48} step={1} value={t.headerTextSize ?? 12}
                      onChange={(e) => onUpdate({ headerTextSize: Number(e.target.value) })}
                      style={{ flex: 3 }} />
                    <span style={{ fontSize: 11, width: 24, textAlign: "right" }}>{t.headerTextSize ?? 12}</span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" onClick={() => onUpdate({ headerTextBold: !t.headerTextBold })}
                      style={{ fontSize: 11, padding: "3px 12px", border: "1px solid var(--border)", borderRadius: 3, fontWeight: 700,
                        background: t.headerTextBold ? "var(--selection)" : "var(--raised)", color: t.headerTextBold ? "#fff" : "var(--text-primary)", cursor: "pointer" }}>B</button>
                    <button type="button" onClick={() => onUpdate({ headerTextItalic: !t.headerTextItalic })}
                      style={{ fontSize: 11, padding: "3px 12px", border: "1px solid var(--border)", borderRadius: 3, fontStyle: "italic",
                        background: t.headerTextItalic ? "var(--selection)" : "var(--raised)", color: t.headerTextItalic ? "#fff" : "var(--text-primary)", cursor: "pointer" }}>I</button>
                  </div>
                </div>
              )}
            </div>

            {/* Footer text — full-width section */}
            <div style={sectionBox}>
              <div style={{ ...labelStyle, marginBottom: 8 }}>Footer text</div>
              <input
                type="text"
                value={t.footerText ?? ""}
                onChange={(e) => onUpdate({ footerText: e.target.value || null })}
                placeholder="Text displayed on footer band…"
                style={{ fontSize: 12, padding: "5px 8px", borderRadius: 3, border: "1px solid var(--border)", background: "var(--raised)", color: "var(--text-primary)", width: "100%", boxSizing: "border-box" }}
              />
              {t.footerText && (
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                  <ColorRow label="Text color" value={t.footerTextColor ?? "#FFFFFF"} onChange={(v) => onUpdate({ footerTextColor: v })} />
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Size (pt)</span>
                    <input type="range" min={6} max={48} step={1} value={t.footerTextSize ?? 12}
                      onChange={(e) => onUpdate({ footerTextSize: Number(e.target.value) })}
                      style={{ flex: 3 }} />
                    <span style={{ fontSize: 11, width: 24, textAlign: "right" }}>{t.footerTextSize ?? 12}</span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" onClick={() => onUpdate({ footerTextBold: !t.footerTextBold })}
                      style={{ fontSize: 11, padding: "3px 12px", border: "1px solid var(--border)", borderRadius: 3, fontWeight: 700,
                        background: t.footerTextBold ? "var(--selection)" : "var(--raised)", color: t.footerTextBold ? "#fff" : "var(--text-primary)", cursor: "pointer" }}>B</button>
                    <button type="button" onClick={() => onUpdate({ footerTextItalic: !t.footerTextItalic })}
                      style={{ fontSize: 11, padding: "3px 12px", border: "1px solid var(--border)", borderRadius: 3, fontStyle: "italic",
                        background: t.footerTextItalic ? "var(--selection)" : "var(--raised)", color: t.footerTextItalic ? "#fff" : "var(--text-primary)", cursor: "pointer" }}>I</button>
                  </div>
                </div>
              )}
            </div>

            {/* Background controls — shown when bgAssetId is set */}
            {t.bgAssetId && (
              <div style={sectionBox}>
                <div style={{ ...labelStyle, marginBottom: 8 }}>Background controls</div>
                <OpacityRow
                  label="Opacity"
                  value={t.bgOpacity}
                  onChange={(v) => onUpdate({ bgOpacity: v })}
                />
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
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

            <div style={{ borderTop: "1px solid var(--border)" }} />

            {/* Gradient overlay */}
            <div style={sectionBox}>
              <SectionHeader
                label="Gradient overlay"
                enabled={t.gradientEnabled}
                onToggle={() => onUpdate({ gradientEnabled: !t.gradientEnabled })}
                open={openGradient || t.gradientEnabled}
                onOpenToggle={() => setOpenGradient((p) => !p)}
              />
              {(openGradient || t.gradientEnabled) && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                  <ColorRow
                    label="Color"
                    value={t.gradientColor}
                    onChange={(v) => onUpdate({ gradientColor: v })}
                  />
                  <OpacityRow
                    label="Opacity"
                    value={t.gradientOpacity}
                    onChange={(v) => onUpdate({ gradientOpacity: v })}
                  />
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Direction</span>
                    <div style={{ display: "flex", gap: 3 }}>
                      {([["to_bottom", "↓"], ["to_top", "↑"], ["to_right", "→"], ["to_left", "←"]] as const).map(
                        ([dir, arrow]) => (
                          <button
                            key={dir}
                            type="button"
                            onClick={() => onUpdate({ gradientDir: dir })}
                            style={{
                              width: 24,
                              height: 24,
                              border: "1px solid var(--border-strong)",
                              borderRadius: 3,
                              background: (t.gradientDir ?? "to_bottom") === dir ? "var(--selection)" : "var(--raised)",
                              color: (t.gradientDir ?? "to_bottom") === dir ? "#fff" : "var(--text-secondary)",
                              cursor: "pointer",
                              fontSize: 12,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            {arrow}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Accent line */}
            <div style={sectionBox}>
              <SectionHeader
                label="Accent line"
                enabled={t.accentLineEnabled}
                onToggle={() => onUpdate({ accentLineEnabled: !t.accentLineEnabled })}
                open={openAccent || t.accentLineEnabled}
                onOpenToggle={() => setOpenAccent((p) => !p)}
              />
              {(openAccent || t.accentLineEnabled) && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                  <ColorRow
                    label="Color"
                    value={t.accentLineColor}
                    onChange={(v) => onUpdate({ accentLineColor: v })}
                  />
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Thickness</label>
                    <input
                      type="range"
                      min={1}
                      max={50}
                      value={Math.round((t.accentLineThickIn ?? 0.05) * 100)}
                      onChange={(e) => onUpdate({ accentLineThickIn: Number(e.target.value) / 100 })}
                      style={{ flex: 2, accentColor: "var(--selection)" }}
                    />
                    <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "monospace", width: 36, textAlign: "right" }}>
                      {((t.accentLineThickIn ?? 0.05) * 72).toFixed(0)}pt
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Timer */}
            <div style={sectionBox}>
              <SectionHeader
                label="Timer"
                enabled={t.timerEnabled}
                onToggle={() => onUpdate({ timerEnabled: !t.timerEnabled })}
                open={openTimer || t.timerEnabled}
                onOpenToggle={() => setOpenTimer((p) => !p)}
              />
              {(openTimer || t.timerEnabled) && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Duration</label>
                    <input
                      type="number"
                      min={1}
                      max={600}
                      value={t.timerSeconds ?? 30}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(600, parseInt(e.target.value, 10) || 1));
                        onUpdate({ timerSeconds: v });
                      }}
                      style={{
                        width: 60,
                        padding: "2px 6px",
                        fontSize: 12,
                        fontFamily: "monospace",
                        background: "var(--raised)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border)",
                        borderRadius: 3,
                        textAlign: "right",
                      }}
                    />
                    <span style={{ fontSize: 11, color: "var(--text-muted)" }}>sec</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Size</label>
                    <input
                      type="range"
                      min={30}
                      max={300}
                      value={Math.round((t.timerSizeIn ?? 1.0) * 100)}
                      onChange={(e) => onUpdate({ timerSizeIn: Number(e.target.value) / 100 })}
                      style={{ flex: 2, accentColor: "var(--selection)" }}
                    />
                    <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "monospace", width: 36, textAlign: "right" }}>
                      {((t.timerSizeIn ?? 1.0) * 2.54).toFixed(1)}cm
                    </span>
                  </div>
                  <ColorRow label="Background" value={t.timerBgColor} onChange={(v) => onUpdate({ timerBgColor: v })} />
                  <ColorRow label="Number color" value={t.timerTextColor} onChange={(v) => onUpdate({ timerTextColor: v })} />
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Corners</label>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      value={Math.round((t.timerBorderRadius ?? 0.08) * 100)}
                      onChange={(e) => onUpdate({ timerBorderRadius: Number(e.target.value) / 100 })}
                      style={{ flex: 2, accentColor: "var(--selection)" }}
                    />
                    <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "monospace", width: 30, textAlign: "right" }}>
                      {Math.round((t.timerBorderRadius ?? 0.08) * 100)}%
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Shape</label>
                    <div style={{ display: "flex", gap: 4 }}>
                      {(["rect", "circle"] as const).map((shape) => (
                        <button
                          key={shape}
                          type="button"
                          onClick={() => onUpdate({ timerShape: shape })}
                          style={{
                            padding: "2px 8px",
                            fontSize: 10,
                            fontFamily: "inherit",
                            background: (t.timerShape ?? "rect") === shape ? "var(--selection)" : "var(--raised)",
                            color: (t.timerShape ?? "rect") === shape ? "#fff" : "var(--text-primary)",
                            border: "1px solid var(--border)",
                            borderRadius: 3,
                            cursor: "pointer",
                          }}
                        >
                          {shape === "rect" ? "Square" : "Circle"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Font</label>
                    <select
                      value={t.timerFontFamily ?? "Calibri"}
                      onChange={(e) => onUpdate({ timerFontFamily: e.target.value })}
                      style={{
                        flex: 2,
                        fontSize: 11,
                        padding: "3px 6px",
                        background: "var(--raised)",
                        color: "var(--text-primary)",
                        border: "1px solid var(--border)",
                        borderRadius: 3,
                        fontFamily: "inherit",
                      }}
                    >
                      {["Calibri", "Arial", "Georgia", "Poppins", "JetBrains Mono"].map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Direction</label>
                    <div style={{ display: "flex", gap: 4 }}>
                      {(["down", "up"] as const).map((dir) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => onUpdate({ timerDirection: dir })}
                          style={{
                            padding: "2px 8px",
                            fontSize: 10,
                            fontFamily: "inherit",
                            background: (t.timerDirection ?? "down") === dir ? "var(--selection)" : "var(--raised)",
                            color: (t.timerDirection ?? "down") === dir ? "#fff" : "var(--text-primary)",
                            border: "1px solid var(--border)",
                            borderRadius: 3,
                            cursor: "pointer",
                          }}
                        >
                          {dir === "down" ? "Count down" : "Count up"}
                        </button>
                      ))}
                    </div>
                  </div>
                  {t.timerEnabled && (onTimerStart || onTimerPause || onTimerReset) && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                      <span style={{
                        fontFamily: "monospace",
                        fontSize: 20,
                        fontWeight: 700,
                        color: timerRunning ? "var(--selection)" : "var(--text-primary)",
                        minWidth: 44,
                        textAlign: "center",
                      }}>
                        {String(timerDisplay ?? (t.timerSeconds ?? 30)).padStart(2, "0")}
                      </span>
                      <div style={{ display: "flex", gap: 4, flex: 1 }}>
                        {timerRunning ? (
                          <button type="button" onClick={onTimerPause} style={timerBtnStyle("#6B7280")}>⏸ Pause</button>
                        ) : (
                          <button type="button" onClick={onTimerStart} style={timerBtnStyle("var(--selection)")}>▶ Start</button>
                        )}
                        <button type="button" onClick={onTimerReset} style={timerBtnStyle("var(--raised)", "var(--text-secondary)", "1px solid var(--border)")}>↺</button>
                      </div>
                    </div>
                  )}
                  <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                    Click timer on slide · drag to move · handles to resize
                  </span>
                </div>
              )}
            </div>

            {/* Chapter name */}
            <div style={sectionBox}>
              <SectionHeader
                label="Chapter name"
                enabled={t.chapterNameEnabled}
                onToggle={() => onUpdate({ chapterNameEnabled: !t.chapterNameEnabled })}
                open={openChName || t.chapterNameEnabled}
                onOpenToggle={() => setOpenChName((p) => !p)}
              />
              {(openChName || t.chapterNameEnabled) && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                  <input
                    type="text"
                    value={t.chapterName ?? ""}
                    onChange={(e) => onUpdate({ chapterName: e.target.value || null })}
                    placeholder="e.g. BNI Kronos Chapter"
                    style={{
                      width: "100%",
                      height: 28,
                      fontSize: 11,
                      padding: "0 8px",
                      background: "var(--raised)",
                      border: "1px solid var(--border-strong)",
                      borderRadius: 3,
                      color: "var(--text-primary)",
                      fontFamily: "inherit",
                      boxSizing: "border-box",
                    }}
                  />
                  <div style={{ display: "flex", gap: 8 }}>
                    <div style={{ flex: 1 }}>
                      <ColorRow
                        label="Color"
                        value={t.chapterNameColor}
                        onChange={(v) => onUpdate({ chapterNameColor: v })}
                      />
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, height: 28 }}>
                    <label style={{ fontSize: 11, color: "var(--text-secondary)", flex: 1 }}>Size</label>
                    <input
                      type="range"
                      min={6}
                      max={36}
                      value={Math.round(t.chapterNameSizePt ?? 11)}
                      onChange={(e) => onUpdate({ chapterNameSizePt: Number(e.target.value) })}
                      style={{ flex: 2, accentColor: "var(--selection)" }}
                    />
                    <span style={{ fontSize: 10, color: "var(--text-muted)", fontFamily: "monospace", width: 30, textAlign: "right" }}>
                      {Math.round(t.chapterNameSizePt ?? 11)}pt
                    </span>
                  </div>
                  <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                    Drag text in preview above to reposition
                  </span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <button
              type="button"
              disabled={!logoImgForExtract}
              onClick={handleExtractColors}
              title={logoImgForExtract ? "Extract dominant colors from logo" : "Upload a logo first"}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                height: 30,
                padding: "0 10px",
                background: logoImgForExtract ? "var(--raised)" : "transparent",
                border: "1px solid var(--border-strong)",
                borderRadius: 4,
                color: logoImgForExtract ? "var(--text-primary)" : "var(--text-muted)",
                cursor: logoImgForExtract ? "pointer" : "not-allowed",
                fontSize: 11,
                fontFamily: "inherit",
                opacity: logoImgForExtract ? 1 : 0.5,
              }}
            >
              <Palette size={12} />
              Extract from logo
            </button>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <ColorRow label="Primary" value={t.colorPrimary} onChange={(v) => onUpdate({ colorPrimary: v })} />
              <ColorRow label="Secondary" value={t.colorSecondary} onChange={(v) => onUpdate({ colorSecondary: v })} />
              <ColorRow label="Accent" value={t.colorAccent} onChange={(v) => onUpdate({ colorAccent: v })} />
              <ColorRow label="Text" value={t.colorText} onChange={(v) => onUpdate({ colorText: v })} />
              <ColorRow label="Background" value={t.colorBackground} onChange={(v) => onUpdate({ colorBackground: v })} />
            </div>

            <div>
              <div style={{ ...labelStyle, marginBottom: 6 }}>Presets</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      onUpdate({
                        colorPrimary: preset.colorPrimary,
                        colorSecondary: preset.colorSecondary,
                        colorAccent: preset.colorAccent,
                        colorText: preset.colorText,
                        colorBackground: preset.colorBackground,
                      })
                    }
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "5px 8px",
                      border: "1px solid var(--border)",
                      borderRadius: 4,
                      background: "var(--raised)",
                      cursor: "pointer",
                      fontFamily: "inherit",
                    }}
                    title={`Apply ${preset.name} preset`}
                  >
                    <div style={{ display: "flex", gap: 2, flexShrink: 0 }}>
                      {[preset.colorPrimary, preset.colorSecondary, preset.colorAccent].map((c) => (
                        <div key={c} style={{ width: 10, height: 10, borderRadius: 2, background: c }} />
                      ))}
                    </div>
                    <span style={{ fontSize: 10, color: "var(--text-secondary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {preset.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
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
// Helpers
// ─────────────────────────────────────────────────────────────

const labelStyle: React.CSSProperties = {
  fontSize: 10,
  color: "var(--text-muted)",
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: 0.4,
};

function timerBtnStyle(bg: string, color = "#fff", border = "none"): React.CSSProperties {
  return {
    flex: 1,
    padding: "3px 8px",
    fontSize: 11,
    fontFamily: "inherit",
    background: bg,
    color,
    border,
    borderRadius: 3,
    cursor: "pointer",
    fontWeight: 600,
  };
}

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
