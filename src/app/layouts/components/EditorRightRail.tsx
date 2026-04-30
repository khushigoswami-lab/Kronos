"use client";

import { useEffect, useState } from "react";
import { Sliders, Layers as LayersIcon, Image as ImageIcon } from "lucide-react";
import type { LayoutDocumentState } from "../hooks/useLayoutDocument";
import type { EditorTool } from "../hooks/useEditorTool";
import type {
  LayoutElement,
  LayoutSlot,
  LayoutFontSpec,
  LayoutBackground,
  PhotoShape,
} from "@/lib/ppt/master-layout";
import { PHOTO_SHAPES } from "@/lib/ppt/master-layout";
import { LayersPanel } from "./LayersPanel";
import { AssetLibraryPanel } from "./AssetLibraryPanel";

// A2.9 restructure: the right rail now holds everything an admin needs to
// edit a layout — tools at the top (always visible), then tabbed
// Properties / Layers / Assets. The mid bar above the canvas is gone and
// the left rail is slides-only. Selection auto-switches to Properties.

type Tab = "properties" | "layers" | "assets";

export function EditorRightRail({
  document,
  previewCount,
  onPreviewCountChange,
  onInsertAsset,
  activeTool,
  onSelectTool,
}: {
  document: LayoutDocumentState;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  onInsertAsset: (assetId: string) => void;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
}) {
  const [tab, setTab] = useState<Tab>("properties");

  // Auto-switch to properties when something is selected so admins
  // immediately see the bound fields without hunting for the tab.
  const selectionId = document.selectionId;
  useEffect(() => {
    if (selectionId) setTab("properties");
  }, [selectionId]);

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
      <ToolsStrip activeTool={activeTool} onSelectTool={onSelectTool} />
      <TabStrip tab={tab} onChange={setTab} />
      <div
        style={{
          flex: 1,
          padding: tab === "layers" ? 12 : 16,
          overflow: "auto",
          color: "var(--text-secondary)",
          fontSize: 12,
        }}
      >
        {tab === "properties" && (
          <PropertiesBody
            document={document}
            previewCount={previewCount}
            onPreviewCountChange={onPreviewCountChange}
          />
        )}
        {tab === "layers" && <LayersPanel document={document} />}
        {tab === "assets" && <AssetLibraryPanel onInsertAsset={onInsertAsset} />}
      </div>
    </aside>
  );
}

const TOOL_BUTTONS: ReadonlyArray<{
  tool: EditorTool;
  key: string;
  label: string;
  disabled?: boolean;
}> = [
  { tool: "select", key: "V", label: "Select" },
  { tool: "rect", key: "R", label: "Rect" },
  { tool: "text", key: "T", label: "Text" },
  { tool: "image", key: "I", label: "Image", disabled: true },
  { tool: "line", key: "L", label: "Line" },
  { tool: "ellipse", key: "O", label: "Ellipse" },
];

function ToolsStrip({
  activeTool,
  onSelectTool,
}: {
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 4,
        padding: "8px 12px",
        borderBottom: "1px solid var(--border)",
        flexShrink: 0,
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
                ? `${t.label} — use Assets tab to insert images`
                : `${t.label} (${t.key})`
            }
            style={{
              flex: 1,
              minWidth: 0,
              display: "inline-flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 1,
              height: 36,
              padding: "3px 0",
              background: active ? "var(--selection)" : "transparent",
              color: active ? "#FFFFFF" : "var(--text-primary)",
              border: "1px solid",
              borderColor: active ? "var(--selection)" : "var(--border)",
              borderRadius: 3,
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
    </div>
  );
}

function TabStrip({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const items: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: "properties", label: "Properties", icon: <Sliders size={13} /> },
    { id: "layers", label: "Layers", icon: <LayersIcon size={13} /> },
    { id: "assets", label: "Assets", icon: <ImageIcon size={13} /> },
  ];
  return (
    <div
      style={{
        display: "flex",
        borderBottom: "1px solid var(--border)",
        flexShrink: 0,
      }}
    >
      {items.map((it) => {
        const active = it.id === tab;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onChange(it.id)}
            style={{
              flex: 1,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              height: 36,
              background: "transparent",
              color: active ? "var(--text-primary)" : "var(--text-secondary)",
              border: "none",
              borderBottom: "2px solid",
              borderBottomColor: active ? "var(--selection)" : "transparent",
              fontSize: 11,
              fontWeight: active ? 600 : 500,
              fontFamily: "inherit",
              textTransform: "uppercase",
              letterSpacing: 0.5,
              cursor: "pointer",
              transition: "color 150ms, border-color 150ms",
            }}
          >
            {it.icon}
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

function PropertiesBody({
  document,
  previewCount,
  onPreviewCountChange,
}: {
  document: LayoutDocumentState;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
}) {
  const selected = findSelected(document);
  if (!selected) return <LayoutLevelInspector document={document} />;
  if (selected.kind === "element") {
    return (
      <ElementInspector
        element={selected.element}
        onUpdate={(partial) => document.updateElement(selected.element.id, partial)}
      />
    );
  }
  return (
    <SlotInspector
      slot={selected.slot}
      previewCount={previewCount}
      onPreviewCountChange={onPreviewCountChange}
      onUpdate={(partial) =>
        document.updateSlot(selected.slot.id, partial as Partial<LayoutSlot>)
      }
    />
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

// ── Inspectors ─────────────────────────────────────────────────────────────

function LayoutLevelInspector({ document }: { document: LayoutDocumentState }) {
  const bg = document.doc.background;
  const setBg = (next: LayoutBackground) =>
    document.updateBackground ? document.updateBackground(next) : null;
  return (
    <div>
      <Section title="Layout">
        <Row label="Background type">
          <Select
            value={bg.type}
            options={[
              { value: "color", label: "Solid color" },
              { value: "image", label: "Image asset" },
            ]}
            onChange={(v) => {
              if (v === bg.type) return;
              if (v === "color") {
                setBg({ type: "color", value: "#FFFFFF" });
              } else {
                setBg({ type: "image", assetId: "_seed/kronos-bg", fit: "cover" });
              }
            }}
          />
        </Row>
        {bg.type === "color" ? (
          <Row label="Color">
            <ColorInput
              value={bg.value}
              onChange={(value) => setBg({ type: "color", value })}
            />
          </Row>
        ) : (
          <>
            <Row label="Asset ID" mono>
              {bg.assetId}
            </Row>
            <Row label="Fit">
              <Select
                value={bg.fit}
                options={[
                  { value: "cover", label: "Cover" },
                  { value: "contain", label: "Contain" },
                  { value: "fill", label: "Stretch" },
                ]}
                onChange={(fit) =>
                  setBg({ type: "image", assetId: bg.assetId, fit: fit as "cover" | "contain" | "fill" })
                }
              />
            </Row>
          </>
        )}
        <Row label="Elements">{document.doc.elements.length}</Row>
        <Row label="Slots">{document.doc.slots.length}</Row>
      </Section>
      <p style={{ fontStyle: "italic", marginTop: 16, color: "var(--text-muted)" }}>
        Click an element or slot on the canvas to inspect it.
      </p>
    </div>
  );
}

function ElementInspector({
  element,
  onUpdate,
}: {
  element: LayoutElement;
  onUpdate: (partial: Partial<LayoutElement>) => void;
}) {
  return (
    <div>
      <Section title={`Element · ${element.type}`}>
        <Row label="ID" mono>
          {element.id}
        </Row>

        {element.type !== "line" ? (
          <BboxEditor
            bbox={element.bbox}
            onChange={(bbox) => onUpdate({ bbox } as Partial<LayoutElement>)}
          />
        ) : (
          <>
            <Row label="From x" mono>
              {element.from.x.toFixed(2)} in
            </Row>
            <Row label="From y" mono>
              {element.from.y.toFixed(2)} in
            </Row>
            <Row label="To x" mono>
              {element.to.x.toFixed(2)} in
            </Row>
            <Row label="To y" mono>
              {element.to.y.toFixed(2)} in
            </Row>
          </>
        )}
      </Section>

      {(element.type === "rect" || element.type === "ellipse") && (
        <Section title="Style">
          {element.fill.type === "solid" ? (
            <Row label="Fill">
              <ColorInput
                value={element.fill.color}
                onChange={(color) =>
                  onUpdate({ fill: { type: "solid", color } } as Partial<LayoutElement>)
                }
              />
            </Row>
          ) : (
            <Row label="Fill" mono>
              gradient
            </Row>
          )}
          {element.type === "rect" ? (
            <Row label="Corner radius">
              <NumberInput
                value={element.cornerRadius ?? 0}
                step={0.05}
                min={0}
                max={2}
                suffix="in"
                onChange={(v) =>
                  onUpdate({ cornerRadius: v } as Partial<LayoutElement>)
                }
              />
            </Row>
          ) : null}
        </Section>
      )}

      {element.type === "text" && (
        <>
          <Section title="Text">
            <Row label="Content">
              <TextInput
                value={element.text}
                onChange={(text) => onUpdate({ text } as Partial<LayoutElement>)}
                placeholder="Text content"
              />
            </Row>
            <Row label="Align">
              <Select
                value={element.align}
                options={[
                  { value: "left", label: "Left" },
                  { value: "center", label: "Center" },
                  { value: "right", label: "Right" },
                ]}
                onChange={(v) =>
                  onUpdate({ align: v as "left" | "center" | "right" } as Partial<LayoutElement>)
                }
              />
            </Row>
            <Row label="V-align">
              <Select
                value={element.verticalAlign}
                options={[
                  { value: "top", label: "Top" },
                  { value: "middle", label: "Middle" },
                  { value: "bottom", label: "Bottom" },
                ]}
                onChange={(v) =>
                  onUpdate({
                    verticalAlign: v as "top" | "middle" | "bottom",
                  } as Partial<LayoutElement>)
                }
              />
            </Row>
          </Section>
          <FontEditor
            font={element.font}
            onChange={(font) => onUpdate({ font } as Partial<LayoutElement>)}
          />
        </>
      )}

      {(element.type === "rect" ||
        element.type === "ellipse" ||
        element.type === "line") && (
        <Section title="Stroke">
          <Row label="Color">
            <ColorInput
              value={
                element.type === "line"
                  ? element.stroke.color
                  : (element.stroke?.color ?? "#000000")
              }
              onChange={(color) => {
                if (element.type === "line") {
                  onUpdate({ stroke: { ...element.stroke, color } } as Partial<LayoutElement>);
                } else {
                  const stroke = element.stroke ?? { color, width: 1 };
                  onUpdate({ stroke: { ...stroke, color } } as Partial<LayoutElement>);
                }
              }}
            />
          </Row>
          <Row label="Width">
            <NumberInput
              value={
                element.type === "line"
                  ? element.stroke.width
                  : (element.stroke?.width ?? 0)
              }
              step={0.25}
              min={0}
              max={20}
              suffix="pt"
              onChange={(v) => {
                if (element.type === "line") {
                  onUpdate({
                    stroke: { ...element.stroke, width: v },
                  } as Partial<LayoutElement>);
                } else {
                  const stroke = element.stroke ?? { color: "#000000", width: 1 };
                  onUpdate({ stroke: { ...stroke, width: v } } as Partial<LayoutElement>);
                }
              }}
            />
          </Row>
        </Section>
      )}
    </div>
  );
}

function SlotInspector({
  slot,
  previewCount,
  onPreviewCountChange,
  onUpdate,
}: {
  slot: LayoutSlot;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  onUpdate: (partial: Partial<LayoutSlot>) => void;
}) {
  return (
    <div>
      <Section title={`Slot · ${slot.kind}`}>
        <Row label="ID" mono>
          {slot.id}
        </Row>
        <Row label="Label">
          <TextInput
            value={slot.label ?? ""}
            onChange={(label) => onUpdate({ label } as Partial<LayoutSlot>)}
            placeholder="Optional friendly name"
          />
        </Row>
        <BboxEditor
          bbox={slot.bbox}
          onChange={(bbox) => onUpdate({ bbox } as Partial<LayoutSlot>)}
        />
      </Section>

      {slot.kind === "photo_grid" && (
        <>
          <Section title="Photo grid">
            <Row label="Shape">
              <Select
                value={slot.photoShape}
                options={PHOTO_SHAPES.map((s) => ({
                  value: s,
                  label: humanizePhotoShape(s),
                }))}
                onChange={(v) =>
                  onUpdate({ photoShape: v as PhotoShape } as Partial<LayoutSlot>)
                }
              />
            </Row>
            {slot.photoShape === "rounded_rect" ? (
              <Row label="Corner radius">
                <NumberInput
                  value={slot.cornerRadius ?? 0.25}
                  step={0.05}
                  min={0}
                  max={1}
                  suffix="in"
                  onChange={(v) =>
                    onUpdate({ cornerRadius: v } as Partial<LayoutSlot>)
                  }
                />
              </Row>
            ) : null}
            <Row label="Gap">
              <NumberInput
                value={slot.gap ?? 0.2}
                step={0.05}
                min={0}
                max={4}
                suffix="in"
                onChange={(v) => onUpdate({ gap: v } as Partial<LayoutSlot>)}
              />
            </Row>
          </Section>
          <Section title="Preview count">
            <CountSelector
              value={Math.min(previewCount, 8)}
              options={[2, 3, 4, 5, 6, 7, 8]}
              onChange={onPreviewCountChange}
            />
            <p style={{ marginTop: 8, fontStyle: "italic", color: "var(--text-muted)", fontSize: 11 }}>
              Max 8 per slide. Larger meetings paginate at generation time.
            </p>
          </Section>
        </>
      )}

      {(slot.kind === "title" ||
        slot.kind === "subtitle" ||
        slot.kind === "names" ||
        slot.kind === "body") && (
        <FontEditor
          font={
            (slot as { defaultFont?: LayoutFontSpec }).defaultFont ?? {
              family: "Calibri",
              size: 18,
              weight: 400 as const,
              color: "#0F172A",
            }
          }
          onChange={(font) => onUpdate({ defaultFont: font } as Partial<LayoutSlot>)}
          title="Default font"
        />
      )}

      {slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "names" ? (
        <Section title="Alignment">
          <Row label="H-align">
            <Select
              value={(slot as { align?: "left" | "center" | "right" }).align ?? "left"}
              options={[
                { value: "left", label: "Left" },
                { value: "center", label: "Center" },
                { value: "right", label: "Right" },
              ]}
              onChange={(v) =>
                onUpdate({ align: v as "left" | "center" | "right" } as Partial<LayoutSlot>)
              }
            />
          </Row>
        </Section>
      ) : null}
    </div>
  );
}

function humanizePhotoShape(s: PhotoShape): string {
  return {
    pill: "Pill (oval)",
    circle: "Circle",
    rounded_rect: "Rounded rect",
    rect: "Rectangle",
  }[s];
}

// ── Reusable editors ──────────────────────────────────────────────────────

function BboxEditor({
  bbox,
  onChange,
}: {
  bbox: { x: number; y: number; w: number; h: number };
  onChange: (bbox: { x: number; y: number; w: number; h: number }) => void;
}) {
  return (
    <>
      <Row label="x">
        <NumberInput
          value={bbox.x}
          step={0.05}
          suffix="in"
          onChange={(v) => onChange({ ...bbox, x: v })}
        />
      </Row>
      <Row label="y">
        <NumberInput
          value={bbox.y}
          step={0.05}
          suffix="in"
          onChange={(v) => onChange({ ...bbox, y: v })}
        />
      </Row>
      <Row label="w">
        <NumberInput
          value={bbox.w}
          step={0.05}
          min={0.1}
          suffix="in"
          onChange={(v) => onChange({ ...bbox, w: v })}
        />
      </Row>
      <Row label="h">
        <NumberInput
          value={bbox.h}
          step={0.05}
          min={0.1}
          suffix="in"
          onChange={(v) => onChange({ ...bbox, h: v })}
        />
      </Row>
    </>
  );
}

function FontEditor({
  font,
  onChange,
  title = "Font",
}: {
  font: LayoutFontSpec;
  onChange: (font: LayoutFontSpec) => void;
  title?: string;
}) {
  return (
    <Section title={title}>
      <Row label="Family">
        <Select
          value={font.family}
          options={FONT_OPTIONS.map((f) => ({ value: f, label: f }))}
          onChange={(family) => onChange({ ...font, family })}
        />
      </Row>
      <Row label="Size">
        <NumberInput
          value={font.size}
          step={1}
          min={4}
          max={200}
          suffix="pt"
          onChange={(size) => onChange({ ...font, size: Math.round(size) })}
        />
      </Row>
      <Row label="Weight">
        <Select
          value={String(font.weight)}
          options={[
            { value: "400", label: "Regular (400)" },
            { value: "500", label: "Medium (500)" },
            { value: "600", label: "Semibold (600)" },
            { value: "700", label: "Bold (700)" },
          ]}
          onChange={(w) => onChange({ ...font, weight: Number(w) as 400 | 500 | 600 | 700 })}
        />
      </Row>
      <Row label="Color">
        <ColorInput
          value={font.color}
          onChange={(color) => onChange({ ...font, color })}
        />
      </Row>
      <Row label="Italic">
        <Checkbox
          checked={!!font.italic}
          onChange={(italic) => onChange({ ...font, italic })}
        />
      </Row>
    </Section>
  );
}

const FONT_OPTIONS = [
  "Calibri",
  "Arial",
  "Helvetica",
  "Verdana",
  "Tahoma",
  "Trebuchet MS",
  "Segoe UI",
  "Times New Roman",
  "Georgia",
  "Cambria",
  "Garamond",
  "Courier New",
  "Consolas",
];

// ── Form primitives ───────────────────────────────────────────────────────

function Row({
  label,
  children,
  mono,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 8,
        alignItems: "center",
      }}
    >
      <span style={{ color: "var(--text-muted)", fontSize: 11, flexShrink: 0 }}>
        {label}
      </span>
      <span
        className={mono ? "editor-mono" : undefined}
        style={{
          color: "var(--text-primary)",
          fontSize: mono ? 11 : 12,
          textAlign: "right",
          maxWidth: "65%",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          display: "flex",
          gap: 4,
          alignItems: "center",
          justifyContent: "flex-end",
        }}
      >
        {children}
      </span>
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
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {children}
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  background: "var(--raised)",
  border: "1px solid var(--border)",
  borderRadius: 3,
  padding: "3px 6px",
  color: "var(--text-primary)",
  fontSize: 12,
  fontFamily: "inherit",
  outline: "none",
  width: "100%",
  boxSizing: "border-box",
};

function TextInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      style={{ ...inputStyle, width: 180 }}
    />
  );
}

function NumberInput({
  value,
  onChange,
  step = 1,
  min,
  max,
  suffix,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  suffix?: string;
}) {
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <input
        type="number"
        value={value}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        style={{ ...inputStyle, width: 80, textAlign: "right" }}
      />
      {suffix ? (
        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{suffix}</span>
      ) : null}
    </span>
  );
}

function Select({
  value,
  options,
  onChange,
}: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ ...inputStyle, width: 140 }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function ColorInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <input
        type="color"
        value={value.length === 7 ? value : "#000000"}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        style={{
          width: 28,
          height: 24,
          border: "1px solid var(--border)",
          borderRadius: 3,
          padding: 0,
          background: "transparent",
          cursor: "pointer",
        }}
      />
      <input
        type="text"
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          if (/^#?[0-9a-fA-F]{0,8}$/.test(v)) {
            onChange(v.startsWith("#") ? v.toUpperCase() : `#${v.toUpperCase()}`);
          }
        }}
        style={{ ...inputStyle, width: 90 }}
        className="editor-mono"
      />
    </span>
  );
}

function Checkbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      style={{ cursor: "pointer" }}
    />
  );
}

function CountSelector({
  value,
  options,
  onChange,
}: {
  value: number;
  options: number[];
  onChange: (v: number) => void;
}) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
      {options.map((n) => {
        const active = n === value;
        return (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            style={{
              flex: "0 0 auto",
              minWidth: 28,
              height: 28,
              borderRadius: 3,
              background: active ? "var(--selection)" : "var(--raised)",
              color: active ? "#FFFFFF" : "var(--text-primary)",
              border: "1px solid",
              borderColor: active ? "var(--selection)" : "var(--border)",
              cursor: "pointer",
              fontSize: 12,
              fontWeight: 500,
              fontFamily: "inherit",
              transition: "background-color 150ms",
            }}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}
