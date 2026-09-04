"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Type,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Trash2,
  Edit3,
  Image as ImageIcon,
  Upload,
  Palette,
  Minus,
  Plus,
  ChevronDown,
} from "lucide-react";
import type { LayoutElement, LayoutSlot, LayoutFontSpec } from "@/lib/ppt/master-layout";
import type { ChapterThemeData } from "../hooks/useChapterTheme";
import { toast } from "sonner";

type XYFn = (xIn: number, yIn: number) => { x: number; y: number };
type DimFn = (n: number) => number;

interface FloatingSelectionToolbarProps {
  selectionId: string;
  elements: LayoutElement[];
  slots: LayoutSlot[];
  chapterTheme: ChapterThemeData | null;
  xy: XYFn;
  dim: DimFn;
  zoom: number;
  viewport: { w: number; h: number };
  onUpdateElement: (id: string, partial: Partial<LayoutElement>) => void;
  onRemoveElement: (id: string) => void;
  onUpdateSlot: (id: string, partial: Partial<LayoutSlot>) => void;
  onRemoveSlot: (id: string) => void;
  onUpdateChapterTheme: (patch: Partial<ChapterThemeData>) => void;
  onStartEditingText: (id: string) => void;
  chapterId?: string | null;
  theme?: "dark" | "light";
}

const PRESET_COLORS = [
  { name: "BNI Crimson", hex: "#C8102E" },
  { name: "Charcoal Black", hex: "#222222" },
  { name: "Pure White", hex: "#FFFFFF" },
  { name: "Navy Blue", hex: "#1E3A8A" },
  { name: "Emerald Green", hex: "#059669" },
  { name: "Amber Gold", hex: "#D97706" },
  { name: "Slate Gray", hex: "#64748B" },
];

const POPULAR_FONTS = ["Calibri", "Arial", "Montserrat", "Inter", "Roboto", "Georgia", "Trebuchet MS"];

export function FloatingSelectionToolbar({
  selectionId,
  elements,
  slots,
  chapterTheme,
  xy,
  dim,
  zoom,
  viewport,
  onUpdateElement,
  onRemoveElement,
  onUpdateSlot,
  onRemoveSlot,
  onUpdateChapterTheme,
  onStartEditingText,
  chapterId,
  theme = "dark",
}: FloatingSelectionToolbarProps) {
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showFontMenu, setShowFontMenu] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Close popovers on click outside
  const toolbarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setShowColorPicker(false);
        setShowFontMenu(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  // 1. Check if selection is an element
  const element = elements.find((e) => e.id === selectionId);
  // 2. Check if selection is a slot
  const slot = slots.find((s) => s.id === selectionId);
  // 3. Check if selection is chapter brand item
  const isBrandHeader = selectionId === "chapter-theme-header-text";
  const isBrandFooter = selectionId === "chapter-theme-footer-text";
  const isBrandLogo = selectionId.startsWith("chapter-theme-logo-");

  // Determine bbox for floating position
  let bbox: { x: number; y: number; w: number; h: number } | null = null;
  if (element && "bbox" in element) {
    bbox = element.bbox;
  } else if (slot) {
    bbox = slot.bbox;
  } else if (isBrandHeader && chapterTheme) {
    bbox = {
      x: chapterTheme.headerTextXIn ?? 0.5,
      y: chapterTheme.headerTextYIn ?? 0.2,
      w: 5.0,
      h: 0.6,
    };
  } else if (isBrandFooter && chapterTheme) {
    bbox = {
      x: chapterTheme.footerTextXIn ?? 2.5,
      y: chapterTheme.footerTextYIn ?? 6.8,
      w: 8.333,
      h: 0.5,
    };
  } else if (isBrandLogo && chapterTheme) {
    const idx = parseInt(selectionId.replace("chapter-theme-logo-", ""), 10);
    const logo = chapterTheme.logos?.[idx] || (idx === 0 ? {
      xIn: chapterTheme.logoXIn ?? 0.4,
      yIn: chapterTheme.logoYIn ?? 0.35,
      widthIn: chapterTheme.logoWidthIn ?? 1.5,
    } : null);
    if (logo) {
      bbox = {
        x: logo.xIn ?? 0.4,
        y: logo.yIn ?? 0.35,
        w: logo.widthIn ?? 1.5,
        h: logo.widthIn ?? 1.5,
      };
    }
  }

  if (!bbox) return null;

  // Calculate screen position
  const { x: screenX, y: screenY } = xy(bbox.x, bbox.y);
  const screenW = dim(bbox.w);
  const screenH = dim(bbox.h);

  // Position toolbar above element, or below if near top
  const barTop = screenY > 60 ? screenY - 50 : screenY + screenH + 12;
  const barLeft = Math.max(16, Math.min(viewport.w - 380, screenX + screenW / 2 - 180));

  // Handle replace image upload
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    const toastId = toast.loading("Uploading image…");

    try {
      const form = new FormData();
      form.append("file", file);
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`, {
        method: "POST",
        body: form,
        credentials: "include",
      });
      if (!res.ok) throw new Error("Upload failed");
      const data = await res.json();
      const assetId = data.asset?.id || data.assetId;

      if (element && element.type === "image") {
        onUpdateElement(element.id, { assetId, url: undefined });
        toast.success("Image updated on slide!", { id: toastId });
      } else if (isBrandLogo && chapterTheme) {
        const idx = parseInt(selectionId.replace("chapter-theme-logo-", ""), 10);
        const currentLogos = chapterTheme.logos ? [...chapterTheme.logos] : [];
        if (currentLogos[idx]) {
          currentLogos[idx] = { ...currentLogos[idx], assetId };
        }
        onUpdateChapterTheme({
          logos: currentLogos,
          ...(idx === 0 ? { logoAssetId: assetId } : {}),
        });
        toast.success("Logo updated on slide!", { id: toastId });
      }
    } catch (err) {
      toast.error("Failed to upload image", { id: toastId });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const isTextTarget =
    (element && element.type === "text") ||
    (slot && (slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "body")) ||
    isBrandHeader ||
    isBrandFooter;

  const isImageTarget = (element && element.type === "image") || isBrandLogo;

  // Resolve current text properties
  let font: LayoutFontSpec = { family: "Calibri", size: 24, weight: 400, color: "#222222" };
  let align: "left" | "center" | "right" = "left";

  if (element && element.type === "text") {
    font = element.font;
    align = element.align ?? "left";
  } else if (slot && "defaultFont" in slot && slot.defaultFont) {
    font = slot.defaultFont;
    align = ("align" in slot && typeof slot.align === "string") ? (slot.align as "left" | "center" | "right") : "left";
  } else if (isBrandHeader && chapterTheme) {
    font = {
      family: "Calibri",
      size: chapterTheme.headerTextSize ?? 12,
      weight: chapterTheme.headerTextBold ? 700 : 400,
      italic: chapterTheme.headerTextItalic ?? false,
      color: chapterTheme.headerTextColor || "#666666",
    };
    align = "left";
  } else if (isBrandFooter && chapterTheme) {
    font = {
      family: "Calibri",
      size: chapterTheme.footerTextSize ?? 12,
      weight: chapterTheme.footerTextBold ? 700 : 400,
      italic: chapterTheme.footerTextItalic ?? false,
      color: chapterTheme.footerTextColor || "#666666",
    };
    align = "center";
  }

  // Mutator helpers
  const updateFont = (partial: Partial<LayoutFontSpec>) => {
    const nextFont = { ...font, ...partial };
    if (element && element.type === "text") {
      onUpdateElement(element.id, { font: nextFont });
    } else if (slot && (slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "body")) {
      onUpdateSlot(slot.id, { defaultFont: nextFont });
    } else if (isBrandHeader) {
      onUpdateChapterTheme({
        headerTextSize: nextFont.size,
        headerTextBold: nextFont.weight >= 600,
        headerTextItalic: Boolean(nextFont.italic),
        headerTextColor: nextFont.color,
      });
    } else if (isBrandFooter) {
      onUpdateChapterTheme({
        footerTextSize: nextFont.size,
        footerTextBold: nextFont.weight >= 600,
        footerTextItalic: Boolean(nextFont.italic),
        footerTextColor: nextFont.color,
      });
    }
  };

  const updateAlign = (nextAlign: "left" | "center" | "right") => {
    if (element && element.type === "text") {
      onUpdateElement(element.id, { align: nextAlign });
    } else if (slot && (slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "names")) {
      onUpdateSlot(slot.id, { align: nextAlign } as Partial<LayoutSlot>);
    }
  };

  const handleDelete = () => {
    if (element) {
      onRemoveElement(element.id);
      toast.success("Element removed");
    } else if (slot) {
      onRemoveSlot(slot.id);
      toast.success("Slot removed");
    } else if (isBrandLogo && chapterTheme) {
      const idx = parseInt(selectionId.replace("chapter-theme-logo-", ""), 10);
      const currentLogos = chapterTheme.logos ? [...chapterTheme.logos] : [];
      const nextLogos = currentLogos.filter((_, i) => i !== idx);
      onUpdateChapterTheme({
        logos: nextLogos,
        logoAssetId: nextLogos[0]?.assetId ?? null,
      });
      toast.success("Logo removed");
    }
  };

  const isLight = theme === "light";

  return (
    <div
      ref={toolbarRef}
      className="floating-selection-toolbar animate-in fade-in zoom-in-95 duration-150"
      style={{
        position: "absolute",
        top: barTop,
        left: barLeft,
        zIndex: 250,
        display: "flex",
        alignItems: "center",
        gap: 4,
        padding: "4px 8px",
        borderRadius: 9999,
        background: isLight ? "rgba(255, 255, 255, 0.96)" : "rgba(15, 23, 42, 0.92)",
        backdropFilter: "blur(14px)",
        WebkitBackdropFilter: "blur(14px)",
        border: isLight ? "1px solid rgba(226, 232, 240, 0.9)" : "1px solid rgba(255, 255, 255, 0.15)",
        boxShadow: isLight
          ? "0 10px 25px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)"
          : "0 14px 34px -4px rgba(0, 0, 0, 0.5), 0 6px 12px -2px rgba(0, 0, 0, 0.3)",
        color: isLight ? "#1e293b" : "#f8fafc",
        fontSize: 12,
        userSelect: "none",
      }}
    >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept="image/*"
        style={{ display: "none" }}
      />

      {/* TEXT FORMATTING CONTROLS */}
      {isTextTarget && (
        <>
          {/* Direct Edit Button */}
          <button
            type="button"
            onClick={() => onStartEditingText(selectionId)}
            className="toolbar-btn primary-action"
            title="Type directly inside slide (or double click text)"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: "4px 10px",
              borderRadius: 9999,
              background: "#C8102E",
              color: "#ffffff",
              border: "none",
              fontWeight: 600,
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            <Edit3 size={13} />
            <span>Edit Text</span>
          </button>

          <div style={{ width: 1, height: 18, background: isLight ? "#e2e8f0" : "rgba(255,255,255,0.15)", margin: "0 2px" }} />

          {/* Font Family Selector */}
          <div style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setShowFontMenu(!showFontMenu)}
              className="toolbar-btn"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 8px",
                borderRadius: 6,
                background: "transparent",
                border: "none",
                color: "inherit",
                fontSize: 11,
                cursor: "pointer",
                maxWidth: 90,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title="Font Family"
            >
              <span>{font.family}</span>
              <ChevronDown size={11} opacity={0.7} />
            </button>

            {showFontMenu && (
              <div
                style={{
                  position: "absolute",
                  bottom: "100%",
                  left: 0,
                  marginBottom: 8,
                  background: isLight ? "#ffffff" : "#1e293b",
                  border: isLight ? "1px solid #e2e8f0" : "1px solid #334155",
                  borderRadius: 8,
                  boxShadow: "0 10px 25px rgba(0,0,0,0.25)",
                  padding: 4,
                  zIndex: 300,
                  minWidth: 130,
                  maxHeight: 200,
                  overflowY: "auto",
                }}
              >
                {POPULAR_FONTS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      updateFont({ family: f });
                      setShowFontMenu(false);
                    }}
                    style={{
                      display: "block",
                      width: "100%",
                      textAlign: "left",
                      padding: "6px 10px",
                      borderRadius: 4,
                      background: font.family === f ? (isLight ? "#f1f5f9" : "#334155") : "transparent",
                      border: "none",
                      color: "inherit",
                      fontSize: 12,
                      fontFamily: f,
                      cursor: "pointer",
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Font Size Stepper */}
          <div style={{ display: "flex", alignItems: "center", gap: 1 }}>
            <button
              type="button"
              onClick={() => updateFont({ size: Math.max(8, font.size - 2) })}
              className="toolbar-btn icon-btn"
              title="Decrease font size"
              style={{
                width: 22,
                height: 22,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 4,
                border: "none",
                background: "transparent",
                color: "inherit",
                cursor: "pointer",
              }}
            >
              <Minus size={11} />
            </button>
            <span style={{ fontSize: 11, fontWeight: 600, minWidth: 26, textAlign: "center" }}>
              {Math.round(font.size)}
            </span>
            <button
              type="button"
              onClick={() => updateFont({ size: Math.min(96, font.size + 2) })}
              className="toolbar-btn icon-btn"
              title="Increase font size"
              style={{
                width: 22,
                height: 22,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 4,
                border: "none",
                background: "transparent",
                color: "inherit",
                cursor: "pointer",
              }}
            >
              <Plus size={11} />
            </button>
          </div>

          <div style={{ width: 1, height: 18, background: isLight ? "#e2e8f0" : "rgba(255,255,255,0.15)", margin: "0 2px" }} />

          {/* Bold Button */}
          <button
            type="button"
            onClick={() => updateFont({ weight: font.weight >= 600 ? 400 : 700 })}
            className="toolbar-btn icon-btn"
            title="Bold"
            style={{
              width: 26,
              height: 26,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              border: "none",
              background: font.weight >= 600 ? (isLight ? "#e2e8f0" : "#334155") : "transparent",
              color: font.weight >= 600 ? "#C8102E" : "inherit",
              cursor: "pointer",
            }}
          >
            <Bold size={13} />
          </button>

          {/* Italic Button */}
          <button
            type="button"
            onClick={() => updateFont({ italic: !font.italic })}
            className="toolbar-btn icon-btn"
            title="Italic"
            style={{
              width: 26,
              height: 26,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              border: "none",
              background: font.italic ? (isLight ? "#e2e8f0" : "#334155") : "transparent",
              color: font.italic ? "#C8102E" : "inherit",
              cursor: "pointer",
            }}
          >
            <Italic size={13} />
          </button>

          {/* Color Picker Swatch Button */}
          <div style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setShowColorPicker(!showColorPicker)}
              className="toolbar-btn icon-btn"
              title="Text Color"
              style={{
                width: 26,
                height: 26,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 6,
                border: "none",
                background: "transparent",
                color: "inherit",
                cursor: "pointer",
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, lineHeight: 1 }}>A</span>
              <div
                style={{
                  width: 14,
                  height: 3,
                  borderRadius: 1,
                  background: font.color ?? "#222222",
                  marginTop: 1,
                }}
              />
            </button>

            {showColorPicker && (
              <div
                style={{
                  position: "absolute",
                  bottom: "100%",
                  left: "50%",
                  transform: "translateX(-50%)",
                  marginBottom: 8,
                  background: isLight ? "#ffffff" : "#1e293b",
                  border: isLight ? "1px solid #e2e8f0" : "1px solid #334155",
                  borderRadius: 8,
                  boxShadow: "0 10px 25px rgba(0,0,0,0.25)",
                  padding: 8,
                  zIndex: 300,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                  {PRESET_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => {
                        updateFont({ color: c.hex });
                        setShowColorPicker(false);
                      }}
                      title={c.name}
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: "50%",
                        background: c.hex,
                        border: "2px solid rgba(255,255,255,0.4)",
                        boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
                        cursor: "pointer",
                      }}
                    />
                  ))}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                  <label style={{ fontSize: 10, opacity: 0.7 }}>Custom:</label>
                  <input
                    type="color"
                    value={font.color?.startsWith("#") ? font.color : "#222222"}
                    onChange={(e) => updateFont({ color: e.target.value })}
                    style={{
                      width: 26,
                      height: 22,
                      border: "none",
                      borderRadius: 4,
                      background: "transparent",
                      cursor: "pointer",
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <div style={{ width: 1, height: 18, background: isLight ? "#e2e8f0" : "rgba(255,255,255,0.15)", margin: "0 2px" }} />

          {/* Alignment */}
          <button
            type="button"
            onClick={() => updateAlign("left")}
            className="toolbar-btn icon-btn"
            title="Align Left"
            style={{
              width: 26,
              height: 26,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              border: "none",
              background: align === "left" ? (isLight ? "#e2e8f0" : "#334155") : "transparent",
              color: "inherit",
              cursor: "pointer",
            }}
          >
            <AlignLeft size={13} />
          </button>

          <button
            type="button"
            onClick={() => updateAlign("center")}
            className="toolbar-btn icon-btn"
            title="Align Center"
            style={{
              width: 26,
              height: 26,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              border: "none",
              background: align === "center" ? (isLight ? "#e2e8f0" : "#334155") : "transparent",
              color: "inherit",
              cursor: "pointer",
            }}
          >
            <AlignCenter size={13} />
          </button>

          <button
            type="button"
            onClick={() => updateAlign("right")}
            className="toolbar-btn icon-btn"
            title="Align Right"
            style={{
              width: 26,
              height: 26,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              border: "none",
              background: align === "right" ? (isLight ? "#e2e8f0" : "#334155") : "transparent",
              color: "inherit",
              cursor: "pointer",
            }}
          >
            <AlignRight size={13} />
          </button>
        </>
      )}

      {/* IMAGE / LOGO CONTROLS */}
      {isImageTarget && (
        <>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="toolbar-btn primary-action"
            title="Replace image on slide"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              padding: "4px 10px",
              borderRadius: 9999,
              background: "#C8102E",
              color: "#ffffff",
              border: "none",
              fontWeight: 600,
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            <Upload size={13} />
            <span>{isUploading ? "Uploading…" : isBrandLogo ? "Replace Logo" : "Replace Image"}</span>
          </button>
        </>
      )}

      {/* SHAPE FILL/STROKE CONTROLS */}
      {element && (element.type === "rect" || element.type === "ellipse") && (
        <>
          <div style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setShowColorPicker(!showColorPicker)}
              className="toolbar-btn"
              title="Shape Fill Color"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 4,
                padding: "3px 8px",
                borderRadius: 6,
                border: "none",
                background: "transparent",
                color: "inherit",
                cursor: "pointer",
                fontSize: 11,
              }}
            >
              <Palette size={13} />
              <span>Color</span>
            </button>

            {showColorPicker && (
              <div
                style={{
                  position: "absolute",
                  bottom: "100%",
                  left: 0,
                  marginBottom: 8,
                  background: isLight ? "#ffffff" : "#1e293b",
                  border: isLight ? "1px solid #e2e8f0" : "1px solid #334155",
                  borderRadius: 8,
                  boxShadow: "0 10px 25px rgba(0,0,0,0.25)",
                  padding: 8,
                  zIndex: 300,
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: 6,
                }}
              >
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => {
                      onUpdateElement(element.id, {
                        fill: { type: "solid", color: c.hex },
                      });
                      setShowColorPicker(false);
                    }}
                    title={c.name}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 4,
                      background: c.hex,
                      border: "1px solid rgba(255,255,255,0.4)",
                      cursor: "pointer",
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* DELETE BUTTON */}
      <div style={{ width: 1, height: 18, background: isLight ? "#e2e8f0" : "rgba(255,255,255,0.15)", margin: "0 2px" }} />

      <button
        type="button"
        onClick={handleDelete}
        className="toolbar-btn icon-btn delete-action"
        title="Delete item (or press Delete/Backspace)"
        style={{
          width: 26,
          height: 26,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 6,
          border: "none",
          background: "transparent",
          color: isLight ? "#ef4444" : "#f87171",
          cursor: "pointer",
        }}
      >
        <Trash2 size={13} />
      </button>
    </div>
  );
}
