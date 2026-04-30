"use client";

import type { LayoutDocumentState } from "../hooks/useLayoutDocument";
import type { LayoutElement, LayoutSlot } from "@/lib/ppt/master-layout";

// A2.2 wiring: shows the selected element or slot. Editing form fields land
// in A2.5 when properties become bound state. For now this is a read-only
// inspector to confirm selection is working.

export function EditorRightRail({ document }: { document: LayoutDocumentState }) {
  const selected = findSelected(document);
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
          overflow: "auto",
          color: "var(--text-secondary)",
          fontSize: 12,
        }}
      >
        {!selected ? (
          <LayoutLevelInspector document={document} />
        ) : selected.kind === "element" ? (
          <ElementInspector element={selected.element} />
        ) : (
          <SlotInspector
            slot={selected.slot}
            onLabelChange={(label) =>
              document.updateSlot(selected.slot.id, { label } as Partial<LayoutSlot>)
            }
          />
        )}
      </div>
    </aside>
  );
}

function findSelected(d: LayoutDocumentState):
  | { kind: "element"; element: LayoutElement }
  | { kind: "slot"; slot: LayoutSlot }
  | null {
  if (!d.selectionId) return null;
  const el = d.doc.elements.find((e) => e.id === d.selectionId);
  if (el) return { kind: "element", element: el };
  const slot = d.doc.slots.find((s) => s.id === d.selectionId);
  if (slot) return { kind: "slot", slot };
  return null;
}

function LayoutLevelInspector({ document }: { document: LayoutDocumentState }) {
  return (
    <div>
      <Section title="Layout">
        <Field label="Background">
          {document.doc.background.type === "color"
            ? document.doc.background.value
            : `image (${document.doc.background.assetId.slice(0, 8)})`}
        </Field>
        <Field label="Elements">{document.doc.elements.length}</Field>
        <Field label="Slots">{document.doc.slots.length}</Field>
      </Section>
      <p style={{ fontStyle: "italic", marginTop: 16, color: "var(--text-muted)" }}>
        Click an element or slot on the canvas to inspect it.
      </p>
    </div>
  );
}

function ElementInspector({ element }: { element: LayoutElement }) {
  return (
    <div>
      <Section title={`Element · ${element.type}`}>
        <Field label="ID" mono>
          {element.id}
        </Field>
        {element.type !== "line" ? (
          <>
            <Field label="x" mono>
              {element.bbox.x.toFixed(2)} in
            </Field>
            <Field label="y" mono>
              {element.bbox.y.toFixed(2)} in
            </Field>
            <Field label="w" mono>
              {element.bbox.w.toFixed(2)} in
            </Field>
            <Field label="h" mono>
              {element.bbox.h.toFixed(2)} in
            </Field>
          </>
        ) : (
          <Field label="From → To" mono>
            ({element.from.x.toFixed(2)}, {element.from.y.toFixed(2)}) → ({element.to.x.toFixed(2)},{" "}
            {element.to.y.toFixed(2)})
          </Field>
        )}
        {element.type === "rect" || element.type === "ellipse" ? (
          <Field label="Fill" mono>
            {element.fill.type === "solid" ? element.fill.color : "gradient"}
          </Field>
        ) : null}
        {element.type === "text" ? <Field label="Text">{element.text}</Field> : null}
      </Section>
      <p style={{ fontStyle: "italic", marginTop: 16, color: "var(--text-muted)" }}>
        Editable forms land in A2.5. Drag/resize on canvas works now.
      </p>
    </div>
  );
}

function SlotInspector({
  slot,
  onLabelChange,
}: {
  slot: LayoutSlot;
  onLabelChange: (label: string) => void;
}) {
  return (
    <div>
      <Section title={`Slot · ${slot.kind}`}>
        <Field label="ID" mono>
          {slot.id}
        </Field>
        <LabelEditor value={slot.label ?? ""} onChange={onLabelChange} />
        <Field label="x" mono>
          {slot.bbox.x.toFixed(2)} in
        </Field>
        <Field label="y" mono>
          {slot.bbox.y.toFixed(2)} in
        </Field>
        <Field label="w" mono>
          {slot.bbox.w.toFixed(2)} in
        </Field>
        <Field label="h" mono>
          {slot.bbox.h.toFixed(2)} in
        </Field>
        {slot.kind === "photo_grid" ? (
          <>
            <Field label="Photo shape">{slot.photoShape}</Field>
            {slot.gap !== undefined ? (
              <Field label="Gap" mono>
                {slot.gap.toFixed(2)} in
              </Field>
            ) : null}
          </>
        ) : null}
      </Section>
      <p style={{ fontStyle: "italic", marginTop: 16, color: "var(--text-muted)" }}>
        Drag the slot on canvas to move it. Resize handles + shape controls
        land in A2.6.
      </p>
    </div>
  );
}

function LabelEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (label: string) => void;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
      <span style={{ color: "var(--text-muted)", fontSize: 11 }}>Label</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Optional friendly name"
        style={{
          flex: 1,
          maxWidth: "60%",
          background: "var(--raised)",
          border: "1px solid var(--border)",
          borderRadius: 3,
          padding: "3px 6px",
          color: "var(--text-primary)",
          fontSize: 12,
          fontFamily: "inherit",
          outline: "none",
        }}
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div
        style={{
          fontSize: 10,
          fontWeight: 600,
          color: "var(--text-muted)",
          textTransform: "uppercase",
          letterSpacing: 0.5,
          marginBottom: 8,
        }}
      >
        {title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{children}</div>
    </div>
  );
}

function Field({
  label,
  children,
  mono,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
      <span style={{ color: "var(--text-muted)", fontSize: 11 }}>{label}</span>
      <span
        className={mono ? "editor-mono" : undefined}
        style={{
          color: "var(--text-primary)",
          fontSize: mono ? 11 : 12,
          textAlign: "right",
          maxWidth: "60%",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {children}
      </span>
    </div>
  );
}
