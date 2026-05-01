"use client";

import type { LayoutDocumentState } from "../hooks/useLayoutDocument";
import type {
  LayoutElement,
  LayoutSlot,
  LayoutFontSpec,
  LayoutBackground,
  PhotoShape,
} from "@/lib/ppt/master-layout";
import { PHOTO_SHAPES } from "@/lib/ppt/master-layout";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import { TEMPLATE_FIELDS } from "@/lib/ppt/template-fields";

// MR-2a: simplified right rail. Members aren't IT/PowerPoint experts, so
// we hide developer-y UI (tabs, tools strip, layers, asset library, IDs,
// bbox numerics, schema version, hex color text inputs) and present only
// the things admins actually need to tweak: background, the friendly name
// of what they clicked on, and the styling that affects what shows up on
// the slide.
//
// Element creation (text/shape/image) currently relies on the keyboard
// shortcuts wired via useEditorTool (V/R/T/L/O). MR-2c will surface those
// behind a friendly "+ Add" button if needed; for now the factory defaults
// already include all the placeholders members need, so creation is rare.

export function EditorRightRail({
  document,
  previewCount,
  onPreviewCountChange,
}: {
  document: LayoutDocumentState;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
}) {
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
          height: 36,
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "0 16px",
          borderBottom: "1px solid var(--border)",
          flexShrink: 0,
          fontSize: 11,
          fontWeight: 600,
          color: "var(--text-secondary)",
          textTransform: "uppercase",
          letterSpacing: 0.5,
        }}
      >
        Edit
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
        <PropertiesBody
          document={document}
          previewCount={previewCount}
          onPreviewCountChange={onPreviewCountChange}
        />
      </div>
    </aside>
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
  if (!selected) return <BackgroundInspector document={document} />;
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
      templateKey={document.doc.templateKey}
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

function BackgroundInspector({ document }: { document: LayoutDocumentState }) {
  const bg = document.doc.background;
  const setBg = (next: LayoutBackground) =>
    document.updateBackground ? document.updateBackground(next) : null;
  return (
    <div>
      <Section title="Background">
        <Row label="Type">
          <Select
            value={bg.type}
            options={[
              { value: "color", label: "Solid color" },
              { value: "image", label: "Image" },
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
            <ColorSwatch
              value={bg.value}
              onChange={(value) => setBg({ type: "color", value })}
            />
          </Row>
        ) : (
          <Row label="Fit">
            <Select
              value={bg.fit}
              options={[
                { value: "cover", label: "Fill (crop to fit)" },
                { value: "contain", label: "Fit (no crop)" },
                { value: "fill", label: "Stretch" },
              ]}
              onChange={(fit) =>
                setBg({
                  type: "image",
                  assetId: bg.assetId,
                  fit: fit as "cover" | "contain" | "fill",
                })
              }
            />
          </Row>
        )}
      </Section>
      <Hint>Click any text or photo on the slide to edit it.</Hint>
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
  const friendlyTitle = humanizeElementType(element.type);
  return (
    <div>
      <Section title={friendlyTitle}>
        {element.type === "text" ? (
          <Row label="Text">
            <TextInput
              value={element.text}
              onChange={(text) => onUpdate({ text } as Partial<LayoutElement>)}
              placeholder="Text content"
            />
          </Row>
        ) : null}
      </Section>

      {(element.type === "rect" || element.type === "ellipse") && (
        <Section title="Color">
          {element.fill.type === "solid" ? (
            <Row label="Fill">
              <ColorSwatch
                value={element.fill.color}
                onChange={(color) =>
                  onUpdate({ fill: { type: "solid", color } } as Partial<LayoutElement>)
                }
              />
            </Row>
          ) : null}
          {element.type === "rect" ? (
            <Row label="Corner radius">
              <SmallNumber
                value={element.cornerRadius ?? 0}
                step={0.05}
                min={0}
                max={2}
                suffix='in'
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
          <Section title="Alignment">
            <Row label="Horizontal">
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
            <Row label="Vertical">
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
        <Section title="Border">
          <Row label="Color">
            <ColorSwatch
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
          <Row label="Thickness">
            <SmallNumber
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

      <Hint>Drag the element on the slide to move or resize it.</Hint>
    </div>
  );
}

function SlotInspector({
  slot,
  templateKey,
  previewCount,
  onPreviewCountChange,
  onUpdate,
}: {
  slot: LayoutSlot;
  templateKey?: string;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  onUpdate: (partial: Partial<LayoutSlot>) => void;
}) {
  const friendlyTitle = humanizeSlotKind(slot.kind);
  // Canonical name picker — surfaced from TEMPLATE_FIELDS for the active
  // templateKey. Filters to the current slot.kind so admins only see
  // sensible options (e.g. a `body` slot won't list "photo"). Custom names
  // are still allowed via the free-text input.
  const fieldOptions =
    templateKey && (TEMPLATE_KEYS as readonly string[]).includes(templateKey)
      ? TEMPLATE_FIELDS[templateKey as TemplateKey].filter(
          (f) => f.kind === slot.kind,
        )
      : [];
  const currentName = slot.name ?? "";
  const isCustom =
    currentName !== "" &&
    !fieldOptions.some((f) => f.name === currentName);

  return (
    <div>
      <Section title={friendlyTitle}>
        <Row label="Field name">
          <span style={{ display: "inline-flex", flexDirection: "column", gap: 4 }}>
            <Select
              value={isCustom ? "__custom__" : currentName}
              options={[
                { value: "", label: "(unnamed)" },
                ...fieldOptions.map((f) => ({
                  value: f.name,
                  label: `${f.label} — ${f.name}`,
                })),
                { value: "__custom__", label: "Custom…" },
              ]}
              onChange={(v) => {
                if (v === "__custom__") {
                  onUpdate({ name: currentName || "custom" } as Partial<LayoutSlot>);
                } else if (v === "") {
                  onUpdate({ name: undefined } as Partial<LayoutSlot>);
                } else {
                  onUpdate({ name: v } as Partial<LayoutSlot>);
                }
              }}
            />
            {isCustom ? (
              <TextInput
                value={currentName}
                onChange={(raw) => {
                  // Slugify on type so the UI never shows uppercase / spaces.
                  const slug = raw
                    .trim()
                    .toLowerCase()
                    .replace(/[^a-z0-9_]+/g, "_")
                    .replace(/^_+|_+$/g, "")
                    .slice(0, 64);
                  onUpdate({
                    name: slug || undefined,
                  } as Partial<LayoutSlot>);
                }}
                placeholder="e.g. company_name"
              />
            ) : null}
          </span>
        </Row>
      </Section>

      {slot.kind === "photo_grid" && (
        <>
          <Section title="Photo style">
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
                <SmallNumber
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
            <Row label="Spacing">
              <SmallNumber
                value={slot.gap ?? 0.2}
                step={0.05}
                min={0}
                max={4}
                suffix="in"
                onChange={(v) => onUpdate({ gap: v } as Partial<LayoutSlot>)}
              />
            </Row>
          </Section>
          <Section title="Preview people">
            <CountSelector
              value={Math.min(previewCount, 8)}
              options={[2, 3, 4, 5, 6, 7, 8]}
              onChange={onPreviewCountChange}
            />
            <Hint>Up to 8 per slide. More than 8 splits across multiple slides.</Hint>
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
        />
      )}

      {slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "names" ? (
        <Section title="Alignment">
          <Row label="Horizontal">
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

      <Hint>Drag the highlighted area on the slide to move or resize it.</Hint>
    </div>
  );
}

// Friendly names that hide the schema-level enums (slot kinds + element
// types) from members. These are the labels they read in the inspector.

function humanizeSlotKind(k: LayoutSlot["kind"]): string {
  return {
    photo_grid: "Photos",
    names: "Names",
    title: "Title",
    subtitle: "Subtitle",
    body: "Body text",
    logo: "Logo",
  }[k];
}

function humanizeElementType(t: LayoutElement["type"]): string {
  return {
    text: "Text",
    image: "Image",
    rect: "Rectangle",
    ellipse: "Oval",
    line: "Line",
  }[t];
}

function humanizePhotoShape(s: PhotoShape): string {
  return {
    pill: "Pill (oval)",
    circle: "Circle",
    rounded_rect: "Rounded rectangle",
    rect: "Rectangle",
  }[s];
}

// ── Reusable editors ──────────────────────────────────────────────────────

function FontEditor({
  font,
  onChange,
}: {
  font: LayoutFontSpec;
  onChange: (font: LayoutFontSpec) => void;
}) {
  return (
    <Section title="Font">
      <Row label="Family">
        <Select
          value={font.family}
          options={FONT_OPTIONS.map((f) => ({ value: f, label: f }))}
          onChange={(family) => onChange({ ...font, family })}
        />
      </Row>
      <Row label="Size">
        <SmallNumber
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
            { value: "400", label: "Regular" },
            { value: "500", label: "Medium" },
            { value: "600", label: "Semibold" },
            { value: "700", label: "Bold" },
          ]}
          onChange={(w) => onChange({ ...font, weight: Number(w) as 400 | 500 | 600 | 700 })}
        />
      </Row>
      <Row label="Color">
        <ColorSwatch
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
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
        style={{
          color: "var(--text-primary)",
          fontSize: 12,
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
          fontSize: 11,
          fontWeight: 600,
          color: "var(--text-primary)",
          marginBottom: 10,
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

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        marginTop: 16,
        marginBottom: 0,
        fontStyle: "italic",
        color: "var(--text-muted)",
        fontSize: 11,
        lineHeight: 1.5,
      }}
    >
      {children}
    </p>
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

function SmallNumber({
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
        style={{ ...inputStyle, width: 70, textAlign: "right" }}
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
      style={{ ...inputStyle, width: 160 }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

// Color picker — swatch only, no hex text input. The native color picker
// modal already lets advanced users type a hex; surfacing it on the rail
// just adds noise for the typical member.
function ColorSwatch({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type="color"
      value={value.length === 7 ? value : "#000000"}
      onChange={(e) => onChange(e.target.value.toUpperCase())}
      title={value}
      style={{
        width: 36,
        height: 24,
        border: "1px solid var(--border)",
        borderRadius: 3,
        padding: 0,
        background: "transparent",
        cursor: "pointer",
      }}
    />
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
              minWidth: 32,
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
