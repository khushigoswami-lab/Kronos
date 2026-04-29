"use client";

import { Plus, FolderOpen, Layers, Wrench } from "lucide-react";

// Phase A2.1 placeholder: structural shell only. Subsequent A2 chunks wire:
// - Library list (chapter MasterLayouts, click-to-load)
// - Layers panel (z-ordered shapes/slots in current layout)
// - Tools row (V/R/T/I/L/O selection state)
// - Asset library modal trigger

export function EditorLeftRail() {
  return (
    <aside
      style={{
        width: 280,
        flexShrink: 0,
        background: "var(--panel)",
        borderRight: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <Section title="Library" icon={<FolderOpen size={14} />} action={<NewButton />}>
        <Empty>No layouts yet.</Empty>
      </Section>
      <Section title="Layers" icon={<Layers size={14} />}>
        <Empty>Select a layout to see layers.</Empty>
      </Section>
      <Section title="Tools" icon={<Wrench size={14} />}>
        <ToolsPlaceholder />
      </Section>
    </aside>
  );
}

function Section({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        borderBottom: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        flex: title === "Layers" ? 1 : "0 0 auto",
        maxHeight: title === "Library" ? 240 : undefined,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "10px 12px",
          fontSize: 11,
          fontWeight: 600,
          color: "var(--text-secondary)",
          textTransform: "uppercase",
          letterSpacing: 0.5,
        }}
      >
        {icon}
        <span style={{ flex: 1 }}>{title}</span>
        {action}
      </div>
      <div style={{ overflow: "auto", padding: "0 12px 12px" }}>{children}</div>
    </div>
  );
}

function NewButton() {
  return (
    <button
      type="button"
      title="Create new layout (coming soon)"
      disabled
      style={{
        background: "transparent",
        border: "1px solid var(--border-strong)",
        borderRadius: 4,
        padding: "2px 6px",
        color: "var(--text-secondary)",
        cursor: "not-allowed",
        opacity: 0.5,
      }}
    >
      <Plus size={12} />
    </button>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "8px 4px" }}>
      {children}
    </div>
  );
}

const TOOL_HOTKEYS = [
  { key: "V", label: "Select" },
  { key: "R", label: "Rect" },
  { key: "T", label: "Text" },
  { key: "I", label: "Image" },
  { key: "L", label: "Line" },
  { key: "O", label: "Ellipse" },
];

function ToolsPlaceholder() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
      {TOOL_HOTKEYS.map((t) => (
        <div
          key={t.key}
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: 48,
            background: "var(--raised)",
            borderRadius: 4,
            border: "1px solid var(--border)",
            color: "var(--text-secondary)",
            fontSize: 11,
            opacity: 0.6,
          }}
          title={`${t.label} tool — coming soon`}
        >
          <span className="editor-mono" style={{ fontSize: 14, fontWeight: 600 }}>
            {t.key}
          </span>
          <span>{t.label}</span>
        </div>
      ))}
    </div>
  );
}
