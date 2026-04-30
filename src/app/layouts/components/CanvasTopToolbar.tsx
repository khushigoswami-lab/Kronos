"use client";

import { Undo2, Redo2 } from "lucide-react";
import type { EditorTool } from "../hooks/useEditorTool";
import type { LayoutDocumentState } from "../hooks/useLayoutDocument";

// Compact toolbar above the canvas — tool selector + undo/redo. Mirrors
// the Tools section that used to live in the left rail (A2.6 and earlier).
// Top placement frees the right rail for tabs (Properties / Layers / Assets)
// and matches PPT slide-master ergonomics (top ribbon, side panels).

const TOOL_BUTTONS: ReadonlyArray<{ tool: EditorTool; key: string; label: string; disabled?: boolean }> = [
  { tool: "select", key: "V", label: "Select" },
  { tool: "rect", key: "R", label: "Rect" },
  { tool: "text", key: "T", label: "Text" },
  { tool: "image", key: "I", label: "Image", disabled: true },
  { tool: "line", key: "L", label: "Line" },
  { tool: "ellipse", key: "O", label: "Ellipse" },
];

export function CanvasTopToolbar({
  activeTool,
  onSelectTool,
  document: docState,
}: {
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  document: LayoutDocumentState;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        padding: "6px 12px",
        background: "var(--panel)",
        borderBottom: "1px solid var(--border)",
        flexShrink: 0,
        height: 40,
      }}
    >
      {TOOL_BUTTONS.map((t) => {
        const active = activeTool === t.tool;
        return (
          <button
            key={t.tool}
            type="button"
            onClick={() => !t.disabled && onSelectTool(t.tool)}
            disabled={t.disabled}
            title={
              t.disabled
                ? `${t.label} — use Assets panel to insert images`
                : `${t.label} (${t.key})`
            }
            style={{
              display: "inline-flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 1,
              minWidth: 44,
              height: 28,
              padding: "2px 8px",
              background: active ? "var(--selection)" : "transparent",
              color: active ? "#FFFFFF" : "var(--text-primary)",
              border: "1px solid",
              borderColor: active ? "var(--selection)" : "var(--border)",
              borderRadius: 3,
              fontSize: 10,
              fontWeight: 500,
              fontFamily: "inherit",
              cursor: t.disabled ? "not-allowed" : "pointer",
              opacity: t.disabled ? 0.4 : 1,
              transition: "background-color 150ms, color 150ms, border-color 150ms",
              lineHeight: 1.1,
            }}
          >
            <span className="editor-mono" style={{ fontWeight: 600, fontSize: 11 }}>
              {t.key}
            </span>
            <span style={{ fontSize: 9, opacity: 0.85 }}>{t.label}</span>
          </button>
        );
      })}

      <Divider />

      <IconButton
        title="Undo (Cmd/Ctrl + Z)"
        onClick={docState.undo}
        disabled={!docState.canUndo}
      >
        <Undo2 size={14} />
      </IconButton>
      <IconButton
        title="Redo (Cmd/Ctrl + Shift + Z)"
        onClick={docState.redo}
        disabled={!docState.canRedo}
      >
        <Redo2 size={14} />
      </IconButton>

      <Divider />

      {docState.isDirty ? (
        <span
          className="editor-mono"
          style={{
            fontSize: 10,
            color: "var(--slot-accent)",
            padding: "0 6px",
          }}
        >
          ● unsaved
        </span>
      ) : null}
    </div>
  );
}

function Divider() {
  return (
    <div
      style={{
        width: 1,
        height: 20,
        background: "var(--border)",
        margin: "0 4px",
      }}
    />
  );
}

function IconButton({
  children,
  onClick,
  disabled,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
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
        width: 28,
        height: 28,
        background: "transparent",
        color: disabled ? "var(--text-muted)" : "var(--text-primary)",
        border: "1px solid var(--border)",
        borderRadius: 3,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        fontFamily: "inherit",
        transition: "background-color 150ms",
      }}
      onMouseEnter={(e) => {
        if (!disabled) e.currentTarget.style.background = "var(--raised)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
      }}
    >
      {children}
    </button>
  );
}
