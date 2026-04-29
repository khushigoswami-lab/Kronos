"use client";

import Link from "next/link";
import { ArrowLeft, Sun, Moon, Eye, Save } from "lucide-react";

export function EditorToolbar({
  theme,
  onToggleTheme,
  isDirty,
}: {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  isDirty?: boolean;
}) {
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

      <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            fontSize: 14,
            fontWeight: 600,
            color: "var(--text-primary)",
          }}
        >
          Layouts
        </span>
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
          Default — multi_person
        </span>
        {isDirty ? (
          <span
            className="editor-mono"
            style={{ fontSize: 11, color: "var(--slot-accent)", marginLeft: 4 }}
          >
            ●dirty
          </span>
        ) : null}
      </div>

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
      <ToolbarButton title="Save (coming soon)" disabled primary>
        <Save size={16} />
        Save
      </ToolbarButton>
    </header>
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
