"use client";

// Phase A2.1 placeholder: structural shell. Subsequent chunks wire:
// - Layout-level properties (background, name, notes) when nothing selected
// - Element-level properties (position, size, fill, stroke, font) when an
//   element is selected
// - Slot-level controls (photoShape, gap, border) when a slot is selected

export function EditorRightRail() {
  return (
    <aside
      style={{
        width: 320,
        flexShrink: 0,
        background: "var(--panel)",
        borderLeft: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "10px 16px",
          fontSize: 11,
          fontWeight: 600,
          color: "var(--text-secondary)",
          textTransform: "uppercase",
          letterSpacing: 0.5,
          borderBottom: "1px solid var(--border)",
        }}
      >
        Properties
      </div>
      <div
        style={{
          flex: 1,
          padding: 16,
          fontSize: 12,
          color: "var(--text-muted)",
          overflow: "auto",
        }}
      >
        Select an element on the canvas to edit its properties. Layout-level
        properties (background, fonts) appear here when nothing is selected.
        <p style={{ marginTop: 16, fontStyle: "italic" }}>
          Element creation lands in the next A2 chunk.
        </p>
      </div>
    </aside>
  );
}
