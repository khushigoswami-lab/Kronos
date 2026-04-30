"use client";

import { Plus, FolderOpen, Layers, Wrench, Image as ImageIcon } from "lucide-react";
import type { TemplateKey } from "@/lib/ppt/template-slots";
import type { LibraryItem } from "../LayoutsEditor";
import type { EditorTool } from "../hooks/useEditorTool";
import { LayoutThumbnail } from "./LayoutThumbnail";
import { AssetLibraryPanel } from "./AssetLibraryPanel";

// PPT slide-master style library: every layout in the chapter shown as a
// scannable thumbnail. Click to switch the active layout in the canvas.
//
// Categories mirror the plan's grouping (docs/plans/2026-04-29-...) so admins
// can find related templates quickly. Section headers are non-interactive.

const CATEGORY_ORDER: ReadonlyArray<{ label: string; keys: ReadonlyArray<TemplateKey> }> = [
  {
    label: "People",
    keys: [
      "multi_person",
      "single_person",
      "side_by_side",
      "presenter_card",
      "champion",
      "sponsor",
      "visitor_welcome",
    ],
  },
  {
    label: "Stats",
    keys: ["stats", "member_stats", "person_stats", "big_value"],
  },
  {
    label: "Content",
    keys: [
      "welcome",
      "text_content",
      "title_only",
      "i_have",
      "ethics",
      "core_values",
      "speaker_rotation",
      "image_slide",
      "renewal_columns",
      "investment_card",
    ],
  },
  {
    label: "Bespoke",
    keys: ["weekly_presentation", "referrals_testimonials"],
  },
  {
    label: "External",
    keys: ["external_pptx", "video", "sponsor_video_sequence"],
  },
];

export function EditorLeftRail({
  library,
  activeKey,
  onSelect,
  activeTool,
  onSelectTool,
  onInsertAsset,
}: {
  library: LibraryItem[];
  activeKey: TemplateKey;
  onSelect: (key: TemplateKey) => void;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  onInsertAsset: (assetId: string) => void;
}) {
  const byKey = new Map(library.map((l) => [l.templateKey, l]));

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
      <Section title="Library" icon={<FolderOpen size={14} />} action={<NewButton />} flex>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {CATEGORY_ORDER.map(({ label, keys }) => (
            <div key={label}>
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  color: "var(--text-muted)",
                  textTransform: "uppercase",
                  letterSpacing: 0.5,
                  margin: "8px 4px 4px",
                }}
              >
                {label}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {keys.map((key) => {
                  const item = byKey.get(key);
                  if (!item) return null;
                  return (
                    <LibraryRow
                      key={key}
                      item={item}
                      active={activeKey === key}
                      onClick={() => onSelect(key)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Assets" icon={<ImageIcon size={14} />}>
        <AssetLibraryPanel onInsertAsset={onInsertAsset} />
      </Section>
      <Section title="Layers" icon={<Layers size={14} />}>
        <Empty>Layers panel lands in A2.8.</Empty>
      </Section>
      <Section title="Tools" icon={<Wrench size={14} />}>
        <ToolsGrid activeTool={activeTool} onSelectTool={onSelectTool} />
      </Section>
    </aside>
  );
}

function LibraryRow({
  item,
  active,
  onClick,
}: {
  item: LibraryItem;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={item.name}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        gap: 6,
        padding: 6,
        background: active ? "var(--raised)" : "transparent",
        border: "1px solid",
        borderColor: active ? "var(--selection)" : "var(--border)",
        borderRadius: 4,
        cursor: "pointer",
        textAlign: "left",
        color: "inherit",
        fontFamily: "inherit",
        transition: "background-color 150ms, border-color 150ms",
      }}
    >
      <LayoutThumbnail doc={item.document} width={232} active={active} />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: "var(--text-primary)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            flex: 1,
          }}
        >
          {item.name.replace(/^Default\s*—\s*/, "")}
        </span>
        <span
          className="editor-mono"
          style={{
            fontSize: 9,
            color: "var(--text-muted)",
            background: "var(--raised)",
            padding: "2px 5px",
            borderRadius: 2,
            border: "1px solid var(--border)",
          }}
        >
          {item.document.slots.length}s · {item.document.elements.length}e
        </span>
      </div>
    </button>
  );
}

function Section({
  title,
  icon,
  action,
  children,
  flex,
}: {
  title: string;
  icon: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  flex?: boolean;
}) {
  return (
    <div
      style={{
        borderBottom: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        flex: flex ? "1 1 0" : "0 0 auto",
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
          flexShrink: 0,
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
      title="Create new layout (A2.4)"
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

const TOOL_BUTTONS: ReadonlyArray<{ tool: EditorTool; key: string; label: string; disabled?: boolean }> = [
  { tool: "select", key: "V", label: "Select" },
  { tool: "rect", key: "R", label: "Rect" },
  { tool: "text", key: "T", label: "Text" },
  { tool: "image", key: "I", label: "Image", disabled: true }, // A2.4 (asset library)
  { tool: "line", key: "L", label: "Line" },
  { tool: "ellipse", key: "O", label: "Ellipse" },
];

function ToolsGrid({
  activeTool,
  onSelectTool,
}: {
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
}) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
      {TOOL_BUTTONS.map((t) => {
        const active = activeTool === t.tool;
        return (
          <button
            key={t.tool}
            type="button"
            onClick={() => !t.disabled && onSelectTool(t.tool)}
            disabled={t.disabled}
            title={t.disabled ? `${t.label} tool — needs asset library (A2.4)` : `${t.label} (${t.key})`}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              height: 48,
              background: active ? "var(--selection)" : "var(--raised)",
              borderRadius: 4,
              border: "1px solid",
              borderColor: active ? "var(--selection)" : "var(--border)",
              color: active ? "#FFFFFF" : "var(--text-secondary)",
              fontSize: 11,
              cursor: t.disabled ? "not-allowed" : "pointer",
              opacity: t.disabled ? 0.4 : 1,
              fontFamily: "inherit",
              transition: "background-color 150ms, color 150ms, border-color 150ms",
            }}
          >
            <span className="editor-mono" style={{ fontSize: 14, fontWeight: 600 }}>
              {t.key}
            </span>
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}
