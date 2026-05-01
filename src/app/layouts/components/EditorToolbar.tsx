"use client";

import Link from "next/link";
import { ArrowLeft, Sun, Moon, Eye, Save, Undo2, Redo2, Check, AlertTriangle } from "lucide-react";
import type { SaveStatus } from "../hooks/useLayoutLibrary";

// Top header bar. After the A2.9 restructure, this owns global UI status
// (undo/redo, unsaved indicator) alongside the back link, theme toggle and
// Save action — consolidating chrome that previously lived in a mid bar
// above the canvas. Tools moved to the right rail.

export function EditorToolbar({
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
}: {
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
}) {
  const saving = saveStatus.kind === "saving";
  const saveLabel = saving ? "Saving…" : "Save";
  const saveDisabled = saving || !isDirty;
  return (
    <header
      style={{
        height: 56,
        background: "var(--panel)",
        borderBottom: "1px solid var(--border)",
        display: "flex",
        alignItems: "center",
        gap: 16,
        padding: "0 16px",
        flexShrink: 0,
      }}
    >
      <Link
        href="/traffic-lights"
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

      <div style={{ width: 1, height: 24, background: "var(--border)" }} />

      <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
        <span
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: "var(--text-primary)",
          }}
        >
          Layouts
        </span>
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
          {layoutName}
        </span>
      </div>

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

      <SaveStatusPill isDirty={isDirty} status={saveStatus} />

      <div style={{ width: 1, height: 24, background: "var(--border)" }} />

      <ToolbarButton
        onClick={onToggleTheme}
        title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
      >
        {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      </ToolbarButton>
      <ToolbarButton title="Preview slide (coming soon)" disabled>
        <Eye size={16} />
        Preview
      </ToolbarButton>
      <ToolbarButton
        onClick={() => {
          if (!saveDisabled) void onSave();
        }}
        title={saveDisabled ? "Nothing to save" : "Save changes"}
        disabled={saveDisabled}
        primary
      >
        <Save size={16} />
        {saveLabel}
      </ToolbarButton>
    </header>
  );
}

function SaveStatusPill({
  isDirty,
  status,
}: {
  isDirty: boolean;
  status: SaveStatus;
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
      <Pill color="var(--danger)" title="Server has a newer version. Refresh to merge.">
        <AlertTriangle size={13} />
        Out of date
      </Pill>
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

function IconHeaderButton({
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
        width: 32,
        height: 32,
        background: "transparent",
        color: disabled ? "var(--text-muted)" : "var(--text-primary)",
        border: "1px solid var(--border-strong)",
        borderRadius: 4,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.4 : 1,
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
