"use client";

import { Square, Circle, Type, Image as ImageIcon, Minus, Diamond } from "lucide-react";
import type { LayoutDocumentState } from "../hooks/useLayoutDocument";
import type { LayoutElement, LayoutSlot } from "@/lib/ppt/master-layout";

// Layers panel — flat list of every element + slot in the active layout.
// Click to select. Type icon distinguishes element kinds. Selected row
// highlighted with the editor's selection accent.

export function LayersPanel({ document }: { document: LayoutDocumentState }) {
  const { doc, selectionId, setSelection } = document;

  // Order: slots first (drawn on top of elements in the canvas), then
  // elements in z-order (last = front). Reverse-display so "front" sits
  // at the top of the list — matches Figma / Photoshop convention.
  const slotRows = [...doc.slots]
    .reverse()
    .map((s) => ({ kind: "slot" as const, item: s }));
  const elementRows = [...doc.elements]
    .reverse()
    .map((e) => ({ kind: "element" as const, item: e }));
  const rows = [...slotRows, ...elementRows];

  if (rows.length === 0) {
    return (
      <div
        style={{
          padding: "16px 8px",
          fontSize: 11,
          color: "var(--text-muted)",
          textAlign: "center",
          fontStyle: "italic",
        }}
      >
        Empty layout. Add elements via the toolbar above the canvas, or click
        an Asset to insert.
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {rows.map((row) => {
        const id = row.item.id;
        const active = selectionId === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setSelection(id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 8px",
              background: active ? "var(--selection)" : "transparent",
              color: active ? "#FFFFFF" : "var(--text-primary)",
              border: "1px solid",
              borderColor: active ? "var(--selection)" : "transparent",
              borderRadius: 3,
              cursor: "pointer",
              textAlign: "left",
              fontSize: 12,
              fontFamily: "inherit",
              transition: "background-color 150ms",
            }}
            onMouseEnter={(e) => {
              if (!active) e.currentTarget.style.background = "var(--raised)";
            }}
            onMouseLeave={(e) => {
              if (!active) e.currentTarget.style.background = "transparent";
            }}
          >
            <RowIcon row={row} />
            <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {rowLabel(row)}
            </span>
            <span
              className="editor-mono"
              style={{
                fontSize: 10,
                color: active ? "rgba(255,255,255,0.75)" : "var(--text-muted)",
              }}
            >
              {row.kind === "slot" ? "slot" : row.item.type}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function RowIcon({
  row,
}: {
  row:
    | { kind: "slot"; item: LayoutSlot }
    | { kind: "element"; item: LayoutElement };
}) {
  if (row.kind === "slot") {
    return <Diamond size={14} style={{ flexShrink: 0, opacity: 0.85 }} />;
  }
  switch (row.item.type) {
    case "rect":
      return <Square size={14} style={{ flexShrink: 0 }} />;
    case "ellipse":
      return <Circle size={14} style={{ flexShrink: 0 }} />;
    case "text":
      return <Type size={14} style={{ flexShrink: 0 }} />;
    case "image":
      return <ImageIcon size={14} style={{ flexShrink: 0 }} />;
    case "line":
      return <Minus size={14} style={{ flexShrink: 0 }} />;
  }
}

function rowLabel(
  row:
    | { kind: "slot"; item: LayoutSlot }
    | { kind: "element"; item: LayoutElement },
): string {
  if (row.kind === "slot") {
    return row.item.label || `${row.item.kind} slot`;
  }
  const el = row.item;
  if (el.type === "text") return el.text.length > 24 ? el.text.slice(0, 22) + "…" : el.text || "(empty)";
  if (el.type === "image") return `Image ${el.assetId.slice(0, 16)}…`;
  return el.id;
}
