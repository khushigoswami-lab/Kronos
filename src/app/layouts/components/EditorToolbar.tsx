"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Sun,
  Moon,
  Eye,
  Save,
  Undo2,
  Redo2,
  Check,
  AlertTriangle,
  MousePointer2,
  Type,
  Square,
  Circle,
  Minus,
  Image as ImageIcon,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowRight,
  ChevronDown,
  List,
  ListOrdered,
  RectangleHorizontal,
  Shapes,
  Table as TableIcon,
  Video as VideoIcon,
} from "lucide-react";
import type { SaveStatus } from "../hooks/useLayoutLibrary";
import type { EditorTool } from "../hooks/useEditorTool";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import type { LayoutDocumentState } from "../hooks/useLayoutDocument";
import type { LayoutElement, LayoutSlot, LayoutFontSpec } from "@/lib/ppt/master-layout";
import { SlideTargetDropdown, type SlideTargetSelection } from "./SlideTargetDropdown";

// Top header bar. After the A2.9 restructure, this owns global UI status
// (undo/redo, unsaved indicator) alongside the back link, theme toggle and
// Save action — consolidating chrome that previously lived in a mid bar
// above the canvas.
//
// Insert-tool buttons (select/text/shape/line/image) live here too — the
// tools themselves (useEditorTool) already worked via keyboard shortcuts
// only (V/T/R/O/L/I); this just gives them a visible, clickable home,
// grouped the way Google Slides groups its arrow/textbox/shape/line/image
// icons in its toolbar.

const DRAW_TOOLS: { tool: EditorTool; label: string; icon: React.ReactNode }[] = [
  { tool: "select", label: "Select (V)", icon: <MousePointer2 size={15} /> },
  { tool: "text", label: "Text box (T)", icon: <Type size={15} /> },
  { tool: "rect", label: "Rectangle (R)", icon: <Square size={15} /> },
  { tool: "ellipse", label: "Ellipse (O)", icon: <Circle size={15} /> },
  { tool: "line", label: "Line (L)", icon: <Minus size={15} /> },
  { tool: "arrow", label: "Arrow (A)", icon: <ArrowRight size={15} /> },
];

const INSERT_TOOLS: { tool: EditorTool; label: string; icon: React.ReactNode }[] = [
  { tool: "image", label: "Image (I)", icon: <ImageIcon size={15} /> },
  { tool: "table", label: "Table (B)", icon: <TableIcon size={15} /> },
  { tool: "media", label: "Media / Video (M)", icon: <VideoIcon size={15} /> },
];

export function EditorToolbar({
  docState,
  theme,
  onToggleTheme,
  layoutName,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  isDirty,
  onSave,
  saveStatus,
  activeTool,
  onSelectTool,
  targetScope,
  onTargetScopeChange,
  slides,
  targetSelection,
  onTargetSelectionChange,
  workspaceMode,
  onWorkspaceModeChange,
  onExportPPTX,
  onBack,
  onApplyToAllSlides,
  layoutContext,
  onPreviewDraft,
}: {
  docState?: LayoutDocumentState;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  layoutName: string;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  isDirty: boolean;
  onSave: () => void | Promise<void>;
  saveStatus: SaveStatus;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  targetScope?: "ALL" | "MEMBER_SLIDES" | "STATIC_SLIDES";
  onTargetScopeChange?: (scope: "ALL" | "MEMBER_SLIDES" | "STATIC_SLIDES") => void;
  slides?: SlideDefinition[];
  targetSelection?: SlideTargetSelection;
  onTargetSelectionChange?: (sel: SlideTargetSelection) => void;
  onApplyToAllSlides?: () => Promise<void>;
  workspaceMode?: "presentation" | "layouts";
  onWorkspaceModeChange?: (mode: "presentation" | "layouts") => void;
  onExportPPTX?: () => void | Promise<void>;
  onBack?: () => void;
  layoutContext?: {
    chapterName: string | null;
    currentPptLayoutLabel: string;
    applicationStatus: "Unsaved" | "Saved, not applied" | "Applied";
  };
  onPreviewDraft?: () => void | Promise<void>;
}) {
  const saving = saveStatus.kind === "saving";
  const isStale = saveStatus.kind === "stale";
  const saveLabel = saving ? "Saving…" : isStale ? "Sync & Save" : "Save";
  const saveDisabled = saving || (!isDirty && !isStale);

  const selectionId = docState?.selectionId;
  const selectedElement = docState?.doc.elements.find((e) => e.id === selectionId);
  const selectedSlot = docState?.doc.slots.find((s) => s.id === selectionId);

  const isTextElement = selectedElement?.type === "text";
  const isTextSlot =
    selectedSlot &&
    (selectedSlot.kind === "title" ||
      selectedSlot.kind === "subtitle" ||
      selectedSlot.kind === "body" ||
      selectedSlot.kind === "names");

  const font: LayoutFontSpec | null = isTextElement
    ? (selectedElement as Extract<LayoutElement, { type: "text" }>).font
    : isTextSlot
    ? ((selectedSlot as Extract<LayoutSlot, { kind: "title" | "subtitle" | "body" | "names" }>).defaultFont ?? null)
    : null;

  const align: "left" | "center" | "right" = isTextElement
    ? (selectedElement as Extract<LayoutElement, { type: "text" }>).align ?? "left"
    : isTextSlot
    ? ((selectedSlot as { align?: "left" | "center" | "right" }).align ?? "left")
    : "left";

  const isBold = font ? font.weight >= 600 : false;
  const isItalic = font ? Boolean(font.italic) : false;

  const toggleBold = () => {
    if (!font) return;
    const newWeight = isBold ? 400 : 700;
    if (isTextElement && selectedElement) {
      docState?.updateElement(selectedElement.id, {
        font: { ...font, weight: newWeight },
      });
    } else if (isTextSlot && selectedSlot) {
      docState?.updateSlot(selectedSlot.id, {
        defaultFont: { ...font, weight: newWeight },
      } as Partial<LayoutSlot>);
    }
  };

  const toggleItalic = () => {
    if (!font) return;
    const newItalic = !isItalic;
    if (isTextElement && selectedElement) {
      docState?.updateElement(selectedElement.id, {
        font: { ...font, italic: newItalic },
      });
    } else if (isTextSlot && selectedSlot) {
      docState?.updateSlot(selectedSlot.id, {
        defaultFont: { ...font, italic: newItalic },
      } as Partial<LayoutSlot>);
    }
  };

  const setAlign = (newAlign: "left" | "center" | "right") => {
    if (isTextElement && selectedElement) {
      docState?.updateElement(selectedElement.id, { align: newAlign });
    } else if (isTextSlot && selectedSlot) {
      docState?.updateSlot(selectedSlot.id, { align: newAlign } as Partial<LayoutSlot>);
    }
  };

  const textContent = isTextElement
    ? (selectedElement as Extract<LayoutElement, { type: "text" }>).text
    : "";

  const toggleBullet = (prefix: "• " | "➔ " | "1. ") => {
    if (!isTextElement || !selectedElement) return;
    const currentText = (selectedElement as Extract<LayoutElement, { type: "text" }>).text;
    const lines = currentText.split("\n");
    const alreadyHasPrefix = lines.every((line) => line.startsWith(prefix) || line.trim() === "");

    const newLines = lines.map((line, idx) => {
      if (!line.trim()) return line;
      const cleaned = line.replace(/^(?:•|➔|✔|\d+\.)\s*/, "");
      if (alreadyHasPrefix) {
        return cleaned;
      }
      const actualPrefix = prefix === "1. " ? `${idx + 1}. ` : prefix;
      return `${actualPrefix}${cleaned}`;
    });

    docState?.updateElement(selectedElement.id, { text: newLines.join("\n") });
  };

  return (
    <header
      style={{
        minHeight: 56,
        background: "var(--panel)",
        borderBottom: "1px solid var(--border)",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
        padding: "8px 16px",
        maxWidth: "100%",
        boxSizing: "border-box",
        flexShrink: 0,
      }}
    >
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          title="Back to Slide Manager"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            color: "var(--text-secondary)",
            background: "none",
            border: "none",
            cursor: "pointer",
            fontSize: 13,
            fontWeight: 500,
            padding: 0,
          }}
        >
          <ArrowLeft size={16} />
          Back
        </button>
      ) : (
        <Link
          href="/"
          title="Back to dashboard"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            color: "var(--text-secondary)",
            textDecoration: "none",
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          <ArrowLeft size={16} />
          Back
        </Link>
      )}

      <div style={{ width: 1, height: 24, background: "var(--border)" }} />

      {/* Mode Switcher */}
      {onWorkspaceModeChange ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            background: theme === "light" ? "#E2E8F0" : "var(--panel-alt, #0F172A)",
            border: theme === "light" ? "1px solid #CBD5E1" : "1px solid var(--border)",
            borderRadius: 6,
            padding: 3,
            gap: 2,
          }}
        >
          <button
            type="button"
            onClick={() => onWorkspaceModeChange("presentation")}
            style={{
              padding: "4px 10px",
              borderRadius: 4,
              fontSize: 12,
              fontWeight: 600,
              border: "none",
              cursor: "pointer",
              background: workspaceMode === "presentation" ? "#2563EB" : "transparent",
              color: workspaceMode === "presentation" ? "#FFFFFF" : (theme === "light" ? "#334155" : "var(--text-secondary)"),
              display: "flex",
              alignItems: "center",
              gap: 5,
              transition: "all 0.15s ease",
            }}
          >
            <Shapes size={13} />
            Presentation Deck
          </button>
          <button
            type="button"
            onClick={() => onWorkspaceModeChange("layouts")}
            style={{
              padding: "4px 10px",
              borderRadius: 4,
              fontSize: 12,
              fontWeight: 600,
              border: "none",
              cursor: "pointer",
              background: workspaceMode === "layouts" ? "#2563EB" : "transparent",
              color: workspaceMode === "layouts" ? "#FFFFFF" : (theme === "light" ? "#334155" : "var(--text-secondary)"),
              display: "flex",
              alignItems: "center",
              gap: 5,
              transition: "all 0.15s ease",
            }}
          >
            <RectangleHorizontal size={13} />
            Master Layouts
          </button>
        </div>
      ) : null}

      <div style={{ flex: "1 0 100%", order: -1, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, minWidth: 0 }}>
        <span
          style={{
            fontSize: 12,
            color: "var(--text-muted)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            maxWidth: 360,
          }}
        >
          {layoutContext ? `Editing: ${layoutName}` : layoutName}
        </span>
        {layoutContext ? (
          <span
            aria-label={`Chapter: ${layoutContext.chapterName ?? "No chapter selected"}; Current PPT layout: ${layoutContext.currentPptLayoutLabel}; ${layoutContext.applicationStatus}`}
            style={{
              fontSize: 11,
              color: "var(--text-secondary)",
              whiteSpace: "normal",
              overflowWrap: "anywhere",
              flex: "1 1 auto",
              minWidth: 0,
            }}
          >
            {layoutContext.chapterName ? `Chapter: ${layoutContext.chapterName} · ` : ""}
            {`Current PPT layout: ${layoutContext.currentPptLayoutLabel} · ${layoutContext.applicationStatus}`}
          </span>
        ) : null}
      </div>

      <ToolButtonGroup tools={DRAW_TOOLS} activeTool={activeTool} onSelectTool={onSelectTool} />
      <div style={{ width: 1, height: 24, background: "var(--border)" }} />
      <ToolButtonGroup tools={INSERT_TOOLS} activeTool={activeTool} onSelectTool={onSelectTool} />

      <div style={{ width: 1, height: 24, background: "var(--border)" }} />

      {/* PowerPoint Typography & Quick Style Bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <IconHeaderButton
          title="Bold text"
          active={isBold}
          disabled={!font}
          onClick={toggleBold}
        >
          <Bold size={14} />
        </IconHeaderButton>
        <IconHeaderButton
          title="Italic text"
          active={isItalic}
          disabled={!font}
          onClick={toggleItalic}
        >
          <Italic size={14} />
        </IconHeaderButton>
        <IconHeaderButton
          title="Align Left"
          active={align === "left"}
          disabled={!isTextElement && !isTextSlot}
          onClick={() => setAlign("left")}
        >
          <AlignLeft size={14} />
        </IconHeaderButton>
        <IconHeaderButton
          title="Align Center"
          active={align === "center"}
          disabled={!isTextElement && !isTextSlot}
          onClick={() => setAlign("center")}
        >
          <AlignCenter size={14} />
        </IconHeaderButton>
        <IconHeaderButton
          title="Align Right"
          active={align === "right"}
          disabled={!isTextElement && !isTextSlot}
          onClick={() => setAlign("right")}
        >
          <AlignRight size={14} />
        </IconHeaderButton>

        <div style={{ width: 1, height: 16, background: "var(--border)", margin: "0 2px" }} />

        <IconHeaderButton
          title="Dot Bullets (•)"
          active={Boolean(textContent && textContent.split("\n").some((l) => l.trim().startsWith("•")))}
          disabled={!isTextElement}
          onClick={() => toggleBullet("• ")}
        >
          <List size={14} />
        </IconHeaderButton>

        <IconHeaderButton
          title="Arrow Bullets (➔)"
          active={Boolean(textContent && textContent.split("\n").some((l) => l.trim().startsWith("➔")))}
          disabled={!isTextElement}
          onClick={() => toggleBullet("➔ ")}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 1, fontSize: 13, fontWeight: "bold" }}>
            <ArrowRight size={13} />
          </div>
        </IconHeaderButton>

        <IconHeaderButton
          title="Numbered List (1.)"
          active={Boolean(textContent && textContent.split("\n").some((l) => /^\d+\.\s/.test(l.trim())))}
          disabled={!isTextElement}
          onClick={() => toggleBullet("1. ")}
        >
          <ListOrdered size={14} />
        </IconHeaderButton>
      </div>

      <div style={{ width: 1, height: 24, background: "var(--border)" }} />

      <IconHeaderButton
        title="Undo (Cmd/Ctrl + Z)"
        onClick={onUndo}
        disabled={!canUndo}
      >
        <Undo2 size={15} />
      </IconHeaderButton>
      <IconHeaderButton
        title="Redo (Cmd/Ctrl + Shift + Z)"
        onClick={onRedo}
        disabled={!canRedo}
      >
        <Redo2 size={15} />
      </IconHeaderButton>

      <SaveStatusPill isDirty={isDirty} status={saveStatus} onSave={onSave} />

      <div style={{ width: 1, height: 24, background: "var(--border)" }} />

      <SlideTargetDropdown
        slides={slides ?? []}
        selection={
          targetSelection ?? {
            scope: targetScope ?? "ALL",
            selectedSlideKeys: [],
          }
        }
        onChange={(newSel) => {
          if (onTargetSelectionChange) {
            onTargetSelectionChange(newSel);
          } else if (onTargetScopeChange && (newSel.scope === "ALL" || newSel.scope === "MEMBER_SLIDES" || newSel.scope === "STATIC_SLIDES")) {
            onTargetScopeChange(newSel.scope);
          }
        }}
      />

      {onApplyToAllSlides && (
        <button
          type="button"
          onClick={() => void onApplyToAllSlides()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "var(--brand, #3B82F6)",
            color: "white",
            border: "none",
            borderRadius: 4,
            padding: "0 12px",
            height: 32,
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
          title="Apply this layout to all matching slides in the chapter"
        >
          <Check size={16} />
          Apply Layout
        </button>
      )}

      <div style={{ width: 1, height: 24, background: "var(--border)" }} />

      <ToolbarButton
        onClick={onToggleTheme}
        title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
      >
        {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      </ToolbarButton>
      <ToolbarButton
        onClick={() => void onPreviewDraft?.()}
        title={onPreviewDraft ? "Preview this unsaved draft" : "No slide is available for this layout preview"}
        disabled={!onPreviewDraft}
      >
        <Eye size={16} />
        Preview draft
      </ToolbarButton>
      <ToolbarButton
        onClick={() => {
          if (!saveDisabled) void onSave();
        }}
        title={saveDisabled ? "Nothing to save" : "Save changes"}
        disabled={saveDisabled}
      >
        <Save size={16} />
        {saveLabel}
      </ToolbarButton>

      {onExportPPTX ? (
        <button
          type="button"
          onClick={() => void onExportPPTX()}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 14px",
            borderRadius: 6,
            background: "#2563EB",
            color: "#FFFFFF",
            fontSize: 13,
            fontWeight: 600,
            border: "none",
            cursor: "pointer",
          }}
        >
          Export PPTX
        </button>
      ) : null}
    </header>
  );
}

function SaveStatusPill({
  isDirty,
  status,
  onSave,
}: {
  isDirty: boolean;
  status: SaveStatus;
  onSave?: () => void;
}) {
  if (status.kind === "saving") {
    return <Pill color="var(--text-secondary)">Saving…</Pill>;
  }
  if (status.kind === "saved" && !isDirty) {
    return (
      <Pill color="var(--success)">
        <Check size={13} />
        Saved
      </Pill>
    );
  }
  if (status.kind === "error") {
    return (
      <Pill color="var(--danger)" title={status.message}>
        <AlertTriangle size={13} />
        Save failed
      </Pill>
    );
  }
  if (status.kind === "stale") {
    return (
      <button
        type="button"
        onClick={() => onSave?.()}
        style={{
          background: "rgba(239, 68, 68, 0.15)",
          border: "1px solid var(--danger, #ef4444)",
          borderRadius: 4,
          padding: "2px 8px",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          fontSize: 12,
          color: "var(--danger, #ef4444)",
          fontWeight: 600,
        }}
        title="Server has a newer version. Click to sync and save."
      >
        <AlertTriangle size={13} />
        Out of date (Click to Sync)
      </button>
    );
  }
  if (isDirty) {
    return <Pill color="var(--slot-accent)">Unsaved changes</Pill>;
  }
  return null;
}

function Pill({
  children,
  color,
  title,
}: {
  children: React.ReactNode;
  color: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        fontSize: 12,
        color,
        padding: "0 6px",
        whiteSpace: "nowrap",
        fontWeight: 500,
      }}
    >
      {children}
    </span>
  );
}

function ToolbarButton({
  children,
  onClick,
  title,
  disabled,
  primary,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  title?: string;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      disabled={disabled}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        height: 32,
        padding: "0 12px",
        borderRadius: 4,
        background: primary ? "var(--selection)" : "transparent",
        color: primary ? "#FFFFFF" : "var(--text-primary)",
        border: primary ? "none" : "1px solid var(--border-strong)",
        fontSize: 13,
        fontWeight: 500,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        fontFamily: "inherit",
        transition: "background-color 150ms, color 150ms",
      }}
    >
      {children}
    </button>
  );
}

function ToolButtonGroup({
  tools,
  activeTool,
  onSelectTool,
}: {
  tools: { tool: EditorTool; label: string; icon: React.ReactNode }[];
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
}) {
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {tools.map(({ tool, label, icon }) => {
        const active = activeTool === tool;
        return (
          <button
            key={tool}
            type="button"
            onClick={() => onSelectTool(tool)}
            title={label}
            aria-pressed={active}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 32,
              height: 32,
              background: active ? "var(--selection)" : "transparent",
              color: active ? "#FFFFFF" : "var(--text-primary)",
              border: active ? "1px solid var(--selection)" : "1px solid transparent",
              borderRadius: 4,
              cursor: "pointer",
              fontFamily: "inherit",
              transition: "background-color 150ms, border-color 150ms",
            }}
            onMouseEnter={(e) => {
              if (!active) e.currentTarget.style.background = "var(--raised)";
            }}
            onMouseLeave={(e) => {
              if (!active) e.currentTarget.style.background = "transparent";
            }}
          >
            {icon}
          </button>
        );
      })}
    </div>
  );
}

function IconHeaderButton({
  children,
  onClick,
  disabled,
  active,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 32,
        height: 32,
        background: active ? "var(--selection, #6366f1)" : "transparent",
        color: active ? "#FFFFFF" : disabled ? "var(--text-muted)" : "var(--text-primary)",
        border: `1px solid ${active ? "var(--selection, #6366f1)" : "var(--border-strong)"}`,
        borderRadius: 4,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.4 : 1,
        fontFamily: "inherit",
        transition: "all 150ms",
      }}
      onMouseEnter={(e) => {
        if (!disabled && !active) e.currentTarget.style.background = "var(--raised)";
      }}
      onMouseLeave={(e) => {
        if (!active) e.currentTarget.style.background = "transparent";
      }}
    >
      {children}
    </button>
  );
}

const dropdownItemStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 8,
  width: "100%",
  padding: "6px 10px",
  fontSize: 13,
  fontWeight: 500,
  color: "var(--text-primary)",
  background: "transparent",
  border: "none",
  borderRadius: 4,
  cursor: "pointer",
  textAlign: "left",
};

function ShapePickerDropdown({ docState }: { docState?: LayoutDocumentState }) {
  const [isOpen, setIsOpen] = useState(false);

  const insertShape = (kind: "rect" | "rounded_rect" | "ellipse" | "line") => {
    setIsOpen(false);
    if (!docState) return;
    const id = `shape-${Date.now()}`;
    if (kind === "rect") {
      docState.addElement({
        id,
        type: "rect",
        bbox: { x: 4.5, y: 2.5, w: 3.0, h: 2.0 },
        fill: { type: "solid", color: "#2563EB" },
      });
    } else if (kind === "rounded_rect") {
      docState.addElement({
        id,
        type: "rect",
        bbox: { x: 4.5, y: 2.5, w: 3.0, h: 2.0 },
        fill: { type: "solid", color: "#2563EB" },
        cornerRadius: 0.2,
      });
    } else if (kind === "ellipse") {
      docState.addElement({
        id,
        type: "ellipse",
        bbox: { x: 5.0, y: 2.5, w: 2.0, h: 2.0 },
        fill: { type: "solid", color: "#DC2626" },
      });
    } else if (kind === "line") {
      docState.addElement({
        id,
        type: "line",
        from: { x: 4.0, y: 3.5 },
        to: { x: 8.0, y: 3.5 },
        stroke: { color: "#000000", width: 2 },
      });
    }
  };

  return (
    <div style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setIsOpen((v: boolean) => !v)}
        title="Insert Shape or Arrow"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          height: 32,
          padding: "0 10px",
          borderRadius: 6,
          border: "1px solid var(--border)",
          background: isOpen ? "var(--raised, #2563eb1a)" : "transparent",
          color: "var(--text-primary)",
          fontSize: 13,
          fontWeight: 500,
          cursor: "pointer",
        }}
      >
        <Shapes size={15} />
        <span>Shapes</span>
        <ChevronDown size={12} />
      </button>

      {isOpen && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            marginTop: 4,
            width: 180,
            background: "var(--panel, #ffffff)",
            border: "1px solid var(--border)",
            borderRadius: 8,
            boxShadow: "0 10px 25px -5px rgba(0,0,0,0.25)",
            zIndex: 999,
            padding: 4,
          }}
        >
          <div style={{ padding: "4px 8px", fontSize: 10, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Basic Shapes
          </div>
          <button
            type="button"
            onClick={() => insertShape("rect")}
            style={dropdownItemStyle}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--raised)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <Square size={14} /> Rectangle
          </button>
          <button
            type="button"
            onClick={() => insertShape("rounded_rect")}
            style={dropdownItemStyle}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--raised)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <RectangleHorizontal size={14} /> Rounded Rect
          </button>
          <button
            type="button"
            onClick={() => insertShape("ellipse")}
            style={dropdownItemStyle}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--raised)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <Circle size={14} /> Circle / Oval
          </button>
          <div style={{ height: 1, background: "var(--border)", margin: "4px 0" }} />
          <div style={{ padding: "4px 8px", fontSize: 10, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Lines & Arrows
          </div>
          <button
            type="button"
            onClick={() => insertShape("line")}
            style={dropdownItemStyle}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--raised)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <Minus size={14} /> Straight Line
          </button>
        </div>
      )}
    </div>
  );
}


