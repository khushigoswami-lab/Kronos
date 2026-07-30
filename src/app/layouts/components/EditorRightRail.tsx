"use client";

import { useRef, useState, useEffect, useMemo } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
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
import { ThemeTab } from "./ThemeTab";
import type { ChapterThemeData, ThemeSaveStatus } from "../hooks/useChapterTheme";
import type { EditorTool } from "../hooks/useEditorTool";
import { useChapterAssets, type ChapterAsset } from "../lib/assets-context";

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
  chapterId,
  chapterTheme,
  themeSaveStatus,
  onThemeUpdate,
  onThemeSave,
  showThemeTab,
  activeTool,
  onInsertImage,
}: {
  document: LayoutDocumentState;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  chapterId: string | null;
  chapterTheme: ChapterThemeData | null;
  themeSaveStatus: ThemeSaveStatus;
  onThemeUpdate: (patch: Partial<ChapterThemeData>) => void;
  onThemeSave: () => void;
  showThemeTab: boolean;
  // Insert-tool wiring (image tool has no drag-to-create preview — picking
  // or uploading an asset here inserts the element directly).
  activeTool: EditorTool;
  onInsertImage: (assetId: string) => void;
}) {
  const [rightTab, setRightTab] = useState<"edit" | "theme" | "uploads">("edit");

  // While the Image tool is active, the rail's job is picking an asset —
  // takes over regardless of the edit/theme tab so it's impossible to miss.
  if (activeTool === "image") {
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
          Insert image
        </div>
        <div style={{ flex: 1, padding: 16, overflow: "auto" }}>
          <UploadsPanel chapterId={chapterId} onPick={onInsertImage} />
        </div>
      </aside>
    );
  }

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
      <div style={{ display: "flex", borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
        {(["edit", "theme", "uploads"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setRightTab(tab)}
            style={{
              flex: 1,
              height: 36,
              fontSize: 11,
              fontWeight: 600,
              background: "transparent",
              border: "none",
              borderBottom: rightTab === tab ? "2px solid var(--selection)" : "2px solid transparent",
              color: rightTab === tab ? "var(--text-primary)" : "var(--text-muted)",
              cursor: "pointer",
              textTransform: "uppercase",
              letterSpacing: 0.4,
              fontFamily: "inherit",
            }}
          >
            {tab === "edit" ? "Edit" : tab === "theme" ? "Theme" : "Uploads"}
          </button>
        ))}
      </div>

      {rightTab === "uploads" ? (
        <UploadsTab chapterId={chapterId} document={document} />
      ) : rightTab === "theme" && showThemeTab ? (
        <ThemeTab
          theme={chapterTheme}
          saveStatus={themeSaveStatus}
          chapterId={chapterId}
          onUpdate={onThemeUpdate}
          onSave={onThemeSave}
          onInsertImage={onInsertImage}
        />
      ) : (
        <div
          style={{
            flex: 1,
            padding: 16,
            overflow: "auto",
            color: "var(--text-secondary)",
            fontSize: 12,
          }}
        >
          {showThemeTab ? (
            <TimerSection theme={chapterTheme} onUpdate={onThemeUpdate} />
          ) : null}
          <PropertiesBody
            document={document}
            previewCount={previewCount}
            onPreviewCountChange={onPreviewCountChange}
            chapterId={chapterId}
          />
        </div>
      )}
    </aside>
  );
}

// Thumbnail gallery of every image already uploaded for this chapter (logos,
// backgrounds, previous element images), plus a drop zone for a new one.
// Mirrors ThemeTab.tsx's AssetUploadZone upload flow, but lists+picks from
// the shared library instead of always uploading fresh — this is the "reuse
// an asset" gap the per-field upload zones don't cover.
function UploadsPanel({
  chapterId,
  onPick,
}: {
  chapterId: string | null;
  onPick: (assetId: string) => void;
}) {
  const { assets, loading, upsert } = useChapterAssets();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setUploading(true);
    setUploadError(false);
    try {
      const form = new FormData();
      form.append("file", file);
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`, { method: "POST", body: form });
      if (!res.ok) throw new Error("Upload failed");
      const body = (await res.json()) as { asset: ChapterAsset };
      upsert(body.asset);
      onPick(body.asset.id);
    } catch {
      setUploadError(true);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
          width: "100%",
          padding: "16px 8px",
          marginBottom: 16,
          border: "1.5px dashed var(--border-strong)",
          borderRadius: 4,
          background: "var(--raised)",
          color: uploadError ? "var(--danger)" : "var(--text-muted)",
          fontFamily: "inherit",
          fontSize: 11,
          cursor: "pointer",
        }}
      >
        <Upload size={16} />
        {uploading ? "Uploading…" : uploadError ? "Upload failed — try again" : "Upload a new image"}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = "";
        }}
      />

      {loading ? (
        <Hint>Loading your uploaded images…</Hint>
      ) : assets.length === 0 ? (
        <Hint>Nothing uploaded yet for this chapter. Upload one above to insert it.</Hint>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 8,
          }}
        >
          {assets.map((asset) => (
            <button
              key={asset.id}
              type="button"
              onClick={() => onPick(asset.id)}
              title={asset.originalName}
              style={{
                display: "flex",
                flexDirection: "column",
                border: "1px solid var(--border)",
                borderRadius: 4,
                overflow: "hidden",
                background: "var(--raised)",
                cursor: "pointer",
                padding: 0,
              }}
            >
              <img
                src={asset.url}
                alt={asset.originalName}
                style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover" }}
              />
              <span
                style={{
                  fontSize: 10,
                  color: "var(--text-muted)",
                  padding: "3px 5px",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {asset.originalName}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const TIMER_FONTS = ["Calibri", "Arial", "Georgia", "Poppins", "JetBrains Mono"];

function TimerSection({
  theme,
  onUpdate,
}: {
  theme: ChapterThemeData | null;
  onUpdate: (patch: Partial<ChapterThemeData>) => void;
}) {
  const enabled = theme?.timerEnabled ?? false;
  return (
    <Section title="Timer">
      <Row label="Enabled">
        <Checkbox checked={enabled} onChange={(v) => onUpdate({ timerEnabled: v })} />
      </Row>
      {enabled && (
        <>
          <Row label="Duration" tooltip="Countdown/count-up duration in seconds">
            <SmallNumber
              value={theme?.timerSeconds ?? 30}
              step={1}
              min={1}
              max={600}
              suffix="sec"
              onChange={(v) => onUpdate({ timerSeconds: Math.round(v) })}
            />
          </Row>
          <Row label="Size">
            <SmallNumber
              value={Number((theme?.timerSizeIn ?? 1.0).toFixed(2))}
              step={0.1}
              min={0.3}
              max={3}
              suffix="in"
              onChange={(v) => onUpdate({ timerSizeIn: v })}
            />
          </Row>
          <Row label="Background">
            <ColorSwatch
              value={theme?.timerBgColor ?? "#000000"}
              onChange={(v) => onUpdate({ timerBgColor: v })}
            />
          </Row>
          <Row label="Number color">
            <ColorSwatch
              value={theme?.timerTextColor ?? "#FFFFFF"}
              onChange={(v) => onUpdate({ timerTextColor: v })}
            />
          </Row>
          <Row label="Corners">
            <SmallNumber
              value={Math.round((theme?.timerBorderRadius ?? 0.08) * 100)}
              step={1}
              min={0}
              max={50}
              suffix="%"
              onChange={(v) => onUpdate({ timerBorderRadius: v / 100 })}
            />
          </Row>
          <Row label="Shape">
            <Select
              value={theme?.timerShape ?? "rect"}
              options={[
                { value: "rect", label: "Square" },
                { value: "circle", label: "Circle" },
              ]}
              onChange={(v) => onUpdate({ timerShape: v })}
            />
          </Row>
          <Row label="Font">
            <Select
              value={theme?.timerFontFamily ?? "Calibri"}
              options={TIMER_FONTS.map((f) => ({ value: f, label: f }))}
              onChange={(v) => onUpdate({ timerFontFamily: v })}
            />
          </Row>
          <Row label="Direction">
            <Select
              value={theme?.timerDirection ?? "down"}
              options={[
                { value: "down", label: "Count down" },
                { value: "up", label: "Count up" },
              ]}
              onChange={(v) => onUpdate({ timerDirection: v })}
            />
          </Row>
          <Hint>Click the timer on the slide · drag to move · handles to resize.</Hint>
        </>
      )}
    </Section>
  );
}

function PropertiesBody({
  document,
  previewCount,
  onPreviewCountChange,
  chapterId,
}: {
  document: LayoutDocumentState;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  chapterId: string | null;
}) {
  const selected = findSelected(document);
  if (!selected) return <BackgroundInspector document={document} />;
  if (selected.kind === "element") {
    return (
      <ElementInspector
        element={selected.element}
        chapterId={chapterId}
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
      chapterId={chapterId}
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
      <AddFieldsSection document={document} />
    </div>
  );
}

// Module-level monotonic counter for new slot ids. Stable, side-effect
// free at render time (the bumper is only invoked from event handlers,
// never during render — keeps the React compiler / ESLint happy).
let _slotIdSeq = 0;
const nextSlotIdSeq = () => {
  _slotIdSeq += 1;
  return `${Date.now().toString(36)}${_slotIdSeq.toString(36)}`;
};

// Add-field shortcuts. When the layout has a templateKey set, lists the
// canonical TEMPLATE_FIELDS for that template — every entry stays listed
// even after being placed, since repeats are allowed (admins can add the
// same field, e.g. "Title", more than once). When templateKey is missing —
// the truly-blank flow where admins design free-form layouts — shows a
// generic curated list of common fields, plus a "Custom name…" button so
// admins can always drop a slot with a free-form canonical name.
const COMMON_FIELDS = [
  { name: "title", kind: "title", required: false, label: "Title" },
  { name: "subtitle", kind: "subtitle", required: false, label: "Subtitle" },
  { name: "name", kind: "names", required: false, label: "Name" },
  { name: "photo", kind: "photo_grid", required: false, label: "Photo" },
  { name: "company", kind: "body", required: false, label: "Company" },
  { name: "category", kind: "body", required: false, label: "Category / role" },
  { name: "body", kind: "body", required: false, label: "Body text" },
] as const;

function AddFieldsSection({ document }: { document: LayoutDocumentState }) {
  const templateKey = document.doc.templateKey;
  const rawFields =
    templateKey && (TEMPLATE_KEYS as readonly string[]).includes(templateKey)
      ? TEMPLATE_FIELDS[templateKey as TemplateKey]
      : COMMON_FIELDS;
  const fields = rawFields.filter((f) => f.name !== "logo" && f.kind !== "logo");

  const onAdd = (field: { name: string; kind: string; label: string }) => {
    const id = `slot-${field.name}-${nextSlotIdSeq()}`;
    // Default-positioned drop in the body safe zone — admins move/resize
    // after. Different kinds get different starter sizes.
    const SAFE_LEFT = 0.5;
    const SAFE_TOP = 1.35;
    const bodyW = 12.333;
    const bodyH = 4.96;
    const baseFont = {
      family: "Calibri",
      size: 18,
      weight: 500 as const,
      color: "#0F172A",
    };

    if (field.kind === "photo_grid") {
      document.addSlot({
        id,
        name: field.name,
        kind: "photo_grid",
        bbox: { x: SAFE_LEFT + 0.5, y: SAFE_TOP + 0.5, w: 4, h: 4 },
        photoShape: "pill",
        cornerRadius: 0.25,
        gap: 0.2,
      });
    } else if (field.kind === "title") {
      document.addSlot({
        id,
        name: field.name,
        kind: "title",
        bbox: { x: SAFE_LEFT, y: SAFE_TOP - 1.0, w: bodyW, h: 0.9 },
        defaultFont: { ...baseFont, size: 36, weight: 700 },
        align: "center",
      });
    } else if (field.kind === "subtitle") {
      document.addSlot({
        id,
        name: field.name,
        kind: "subtitle",
        bbox: { x: SAFE_LEFT, y: SAFE_TOP + bodyH * 0.1, w: bodyW, h: 0.7 },
        defaultFont: { ...baseFont, size: 22 },
        align: "center",
      });
    } else if (field.kind === "names") {
      document.addSlot({
        id,
        name: field.name,
        kind: "names",
        bbox: { x: SAFE_LEFT + 5, y: SAFE_TOP, w: 7, h: 1 },
        defaultFont: { ...baseFont, size: 28, weight: 700 },
        align: "left",
      });
    } else if (field.kind === "logo") {
      document.addSlot({
        id,
        name: field.name,
        kind: "logo",
        bbox: { x: SAFE_LEFT + bodyW - 2, y: SAFE_TOP + bodyH - 1, w: 2, h: 1 },
      });
    } else if (field.kind === "body") {
      document.addSlot({
        id,
        name: field.name,
        kind: "body",
        bbox: { x: SAFE_LEFT + 5, y: SAFE_TOP + 1.5, w: 7, h: 1 },
        defaultFont: baseFont,
      });
    }
    document.setSelection(id);
  };

  if (fields.length === 0) {
    // Reachable only when a template's field list is entirely logo entries
    // (filtered out above) — repeats are otherwise always allowed, so this
    // is no longer a "you've placed everything" state.
    return <Hint>Click any text or photo on the slide to edit it.</Hint>;
  }

  return (
    <Section title="Add a field">
      <p
        style={{
          marginTop: -4,
          marginBottom: 8,
          fontStyle: "italic",
          fontSize: 11,
          color: "var(--text-muted)",
          lineHeight: 1.5,
        }}
      >
        Click to drop a labeled box on the slide — click again to add another copy of the same field. Move and style each one after.
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {fields.map((f) => (
          <button
            key={f.name}
            type="button"
            onClick={() => onAdd(f)}
            title={("hint" in f && f.hint) || f.label}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "6px 8px",
              background: "var(--raised)",
              border: "1px solid var(--border)",
              borderRadius: 4,
              color: "var(--text-primary)",
              fontFamily: "inherit",
              fontSize: 12,
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <span>+ {f.label}</span>
            <span
              className="editor-mono"
              style={{
                fontSize: 10,
                color: "var(--text-muted)",
              }}
            >
              {f.name}
            </span>
          </button>
        ))}
      </div>
    </Section>
  );
}

function ElementInspector({
  element,
  chapterId,
  onUpdate,
}: {
  element: LayoutElement;
  chapterId?: string | null;
  onUpdate: (partial: Partial<LayoutElement>) => void;
}) {
  const friendlyTitle = humanizeElementType(element.type);
  const isPptxElement =
    element.type === "text" &&
    (element.text.toLowerCase().includes(".ppt") || element.text.toLowerCase().includes("click to open"));

  const handleOpenPptx = async () => {
    if (element.type !== "text") return;
    try {
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`);
      if (res.ok) {
        const data = await res.json();
        const cleanName = element.text.replace(/^▶?\s*Click to open\s*/i, "").trim();
        const found = data.assets?.find(
          (a: { originalName?: string; url?: string }) =>
            a.originalName === cleanName ||
            (a.originalName && a.originalName.toLowerCase().includes(cleanName.toLowerCase())) ||
            (cleanName && cleanName.toLowerCase().includes(a.originalName?.toLowerCase() || ""))
        );
        if (found?.url) {
          window.open(found.url, "_blank");
          toast.success(`Opening ${found.originalName || "PowerPoint presentation"}…`);
          return;
        }
      }
      toast.error("PowerPoint presentation file not found in chapter uploads");
    } catch {
      toast.error("Failed to open PowerPoint file");
    }
  };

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

      {isPptxElement ? (
        <Section title="PPT Action">
          <button
            type="button"
            onClick={() => void handleOpenPptx()}
            style={{
              width: "100%",
              padding: "10px 12px",
              background: "#CC0000",
              color: "#FFFFFF",
              fontWeight: 700,
              fontSize: 12,
              borderRadius: 6,
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              boxShadow: "0 2px 4px rgba(0,0,0,0.15)",
            }}
          >
            ▶ Open PowerPoint Presentation File
          </button>
        </Section>
      ) : null}

      <Section title="Layout Sizing & Bleed">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <button
            type="button"
            onClick={() => onUpdate({ bbox: { x: 0, y: 0, w: 13.333, h: 7.5 } } as Partial<LayoutElement>)}
            style={{
              padding: "8px",
              fontSize: 11,
              fontWeight: 700,
              borderRadius: 4,
              background: "var(--selection)",
              border: "none",
              color: "#FFFFFF",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            🖼️ Full Bleed (13.33" × 7.5")
          </button>
          <div style={{ fontSize: 10, fontWeight: 700, color: "var(--text-muted)", marginTop: 2 }}>
            Half Bleed Presets:
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <button
              type="button"
              onClick={() => onUpdate({ bbox: { x: 0, y: 0, w: 13.333, h: 3.75 } } as Partial<LayoutElement>)}
              style={{
                padding: "6px 4px",
                fontSize: 10,
                fontWeight: 600,
                borderRadius: 4,
                background: "var(--raised)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              ⬆️ Up (Top)
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ bbox: { x: 0, y: 3.75, w: 13.333, h: 3.75 } } as Partial<LayoutElement>)}
              style={{
                padding: "6px 4px",
                fontSize: 10,
                fontWeight: 600,
                borderRadius: 4,
                background: "var(--raised)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              ⬇️ Down (Bottom)
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ bbox: { x: 0, y: 0, w: 6.666, h: 7.5 } } as Partial<LayoutElement>)}
              style={{
                padding: "6px 4px",
                fontSize: 10,
                fontWeight: 600,
                borderRadius: 4,
                background: "var(--raised)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              ⬅️ Left Half
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ bbox: { x: 6.666, y: 0, w: 6.666, h: 7.5 } } as Partial<LayoutElement>)}
              style={{
                padding: "6px 4px",
                fontSize: 10,
                fontWeight: 600,
                borderRadius: 4,
                background: "var(--raised)",
                border: "1px solid var(--border)",
                color: "var(--text-primary)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              ➡️ Right Half
            </button>
          </div>
          <button
            type="button"
            onClick={() => onUpdate({ bbox: { x: 3.333, y: 1.875, w: 6.666, h: 3.75 } } as Partial<LayoutElement>)}
            style={{
              padding: "6px 4px",
              fontSize: 10,
              fontWeight: 600,
              borderRadius: 4,
              background: "var(--raised)",
              border: "1px solid var(--border)",
              color: "var(--text-primary)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 4,
            }}
          >
            🎯 Center (6.66" × 3.75")
          </button>
        </div>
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
  chapterId,
  onUpdate,
}: {
  slot: LayoutSlot;
  templateKey?: string;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  chapterId: string | null;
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
      {(slot.kind === "title" || slot.kind === "subtitle" || slot.kind === "body") && (
        <Section title="Preview text">
          <TextArea
            value={(slot as { text?: string }).text ?? ""}
            onChange={(text) => onUpdate({ text: text || undefined } as Partial<LayoutSlot>)}
            placeholder="Sample text to preview your styling"
          />
          <p
            style={{
              marginTop: 4,
              marginBottom: 0,
              fontSize: 10,
              fontStyle: "italic",
              color: "var(--text-muted)",
              lineHeight: 1.4,
            }}
          >
            Sample text only — the real content is filled in automatically
            when slides are generated.
          </p>
        </Section>
      )}

      <div style={{ marginBottom: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-primary)" }}>
          {friendlyTitle}
        </span>
      </div>

      <details style={{ marginBottom: 20 }}>
        <summary
          style={{
            cursor: "pointer",
            fontSize: 11,
            fontWeight: 600,
            color: "var(--text-secondary)",
            marginBottom: 8,
          }}
        >
          Advanced (data binding)
        </summary>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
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
        </div>
      </details>

      {slot.kind === "photo_grid" && (
        <>
          <Section title="Photo style">
            <Row label="Shape" tooltip="Select geometric shape for photos (Circle, Pill, Hexagon, Star, etc.)">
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
              <Row label="Corner radius" tooltip="Set corner curvature for rounded rectangle shapes">
                <WholeNumberInput
                  valueInches={slot.cornerRadius ?? 0.25}
                  minWhole={0}
                  maxWhole={50}
                  scale={50}
                  onChangeInches={(v) =>
                    onUpdate({ cornerRadius: v } as Partial<LayoutSlot>)
                  }
                />
              </Row>
            ) : null}
            <Row label="Spacing" tooltip="Set spacing gap between photos in the grid layout">
              <WholeNumberInput
                valueInches={slot.gap ?? 0.2}
                minWhole={0}
                maxWhole={50}
                scale={50}
                onChangeInches={(v) => onUpdate({ gap: v } as Partial<LayoutSlot>)}
              />
            </Row>
            <Row label="Border color" tooltip="Set photo outline border color via swatch or hex code (e.g. #EA580C)">
              <ColorSwatch
                value={slot.borderColor ?? "#EA580C"}
                onChange={(v) => onUpdate({ borderColor: v } as Partial<LayoutSlot>)}
              />
            </Row>
            <Row label="Border width" tooltip="Set photo border stroke thickness in points (pt)">
              <SmallNumber
                value={slot.borderWidth ?? 1}
                step={1}
                min={0}
                max={20}
                suffix="pt"
                onChange={(v) => onUpdate({ borderWidth: Math.round(v) } as Partial<LayoutSlot>)}
              />
            </Row>
            <Row label="Photo source" tooltip="Auto pulls member profile pictures; Manual enables custom photo uploads">
              <Select
                value={slot.photoSource ?? "auto"}
                options={[
                  { value: "auto", label: "Auto (Member Profiles)" },
                  { value: "manual", label: "Manual (Upload Photos)" },
                ]}
                onChange={(v) =>
                  onUpdate({ photoSource: v as "auto" | "manual" } as Partial<LayoutSlot>)
                }
              />
            </Row>
          </Section>
          {(slot.photoSource === "manual") ? (
            <ManualGridPhotosControl
              slot={slot}
              count={Math.min(previewCount, 8)}
              chapterId={chapterId}
              onUpdate={onUpdate}
            />
          ) : null}
          <Section title="Preview people">
            <CountSelector
              value={Math.min(previewCount, 8)}
              options={[1, 2, 3, 4, 5, 6, 7, 8]}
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
          <Row label="Horizontal" tooltip="Align text horizontally (Left, Center, Right)">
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
          {slot.kind === "title" || slot.kind === "subtitle" ? (
            <Row label="Vertical" tooltip="Align text vertically inside bounding box (Top, Middle, Bottom)">
              <Select
                value={(slot as { verticalAlign?: "top" | "middle" | "bottom" }).verticalAlign ?? "middle"}
                options={[
                  { value: "top", label: "Top" },
                  { value: "middle", label: "Middle" },
                  { value: "bottom", label: "Bottom" },
                ]}
                onChange={(v) =>
                  onUpdate({
                    verticalAlign: v as "top" | "middle" | "bottom",
                  } as Partial<LayoutSlot>)
                }
              />
            </Row>
          ) : null}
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
    hexagon: "Hexagon",
    octagon: "Octagon",
    diamond: "Diamond",
    arch: "Arch (Dome)",
    star: "Star",
  }[s];
}

function WholeNumberInput({
  valueInches,
  minWhole = 0,
  maxWhole = 50,
  scale = 50,
  onChangeInches,
}: {
  valueInches: number;
  minWhole?: number;
  maxWhole?: number;
  scale?: number;
  onChangeInches: (v: number) => void;
}) {
  const currentWhole = Math.min(
    maxWhole,
    Math.max(minWhole, Math.round(valueInches * scale)),
  );
  const [valStr, setValStr] = useState(String(currentWhole));

  useEffect(() => {
    setValStr(String(currentWhole));
  }, [currentWhole]);

  return (
    <input
      type="number"
      min={minWhole}
      max={maxWhole}
      step={1}
      value={valStr}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setValStr(e.target.value);
        const w = parseInt(e.target.value, 10);
        if (!isNaN(w)) {
          const clamped = Math.min(maxWhole, Math.max(minWhole, w));
          onChangeInches(clamped / scale);
        }
      }}
      onBlur={() => {
        const w = parseInt(valStr, 10);
        if (!isNaN(w)) {
          const clamped = Math.min(maxWhole, Math.max(minWhole, w));
          onChangeInches(clamped / scale);
          setValStr(String(clamped));
        } else {
          setValStr(String(currentWhole));
        }
      }}
      style={{
        ...inputStyle,
        width: 60,
        textAlign: "center",
        padding: "2px 4px",
      }}
    />
  );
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
      <Row label="Family" tooltip="Select typography font family">
        <Select
          value={font.family}
          options={FONT_OPTIONS.map((f) => ({ value: f, label: f }))}
          onChange={(family) => onChange({ ...font, family })}
        />
      </Row>
      <Row label="Size" tooltip="Set font size in points (pt)">
        <SmallNumber
          value={font.size}
          step={1}
          min={4}
          max={200}
          suffix="pt"
          onChange={(size) => onChange({ ...font, size: Math.round(size) })}
        />
      </Row>
      <Row label="Weight" tooltip="Choose font weight thickness (Regular, Medium, Semibold, Bold)">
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
      <Row label="Color" tooltip="Set text fill color via swatch or hex code (e.g. #EA580C)">
        <ColorSwatch
          value={font.color}
          onChange={(color) => onChange({ ...font, color })}
        />
      </Row>
      <Row label="Italic" tooltip="Toggle italic font style">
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
  tooltip,
  children,
}: {
  label: string;
  tooltip?: string;
  children: React.ReactNode;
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
      <span
        style={{
          color: "var(--text-muted)",
          fontSize: 11,
          flexShrink: 0,
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
        }}
      >
        {label}
        {tooltip ? (
          <span
            title={tooltip}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 13,
              height: 13,
              borderRadius: "50%",
              background: "rgba(148,163,184,0.25)",
              color: "var(--text-muted)",
              fontSize: 9,
              fontWeight: 700,
              cursor: "help",
              lineHeight: 1,
            }}
          >
            ?
          </span>
        ) : null}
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

function TextArea({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={3}
      style={{ ...inputStyle, width: "100%", resize: "vertical", fontFamily: "inherit" }}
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
  const [valStr, setValStr] = useState(String(value));

  useEffect(() => {
    setValStr(String(value));
  }, [value]);

  return (
    <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <input
        type="number"
        value={valStr}
        step={step}
        min={min}
        max={max}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setValStr(e.target.value);
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
        onBlur={() => {
          const v = parseFloat(valStr);
          if (Number.isFinite(v)) {
            const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
            onChange(clamped);
            setValStr(String(clamped));
          } else {
            setValStr(String(value));
          }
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

function ColorSwatch({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [hexInput, setHexInput] = useState(value || "#000000");

  useEffect(() => {
    setHexInput(value || "#000000");
  }, [value]);

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      <input
        type="color"
        value={value.length === 7 ? value : "#000000"}
        onChange={(e) => {
          const newCol = e.target.value.toUpperCase();
          setHexInput(newCol);
          onChange(newCol);
        }}
        title="Click to open color picker"
        style={{
          width: 24,
          height: 24,
          border: "1px solid var(--border)",
          borderRadius: 3,
          padding: 0,
          background: "transparent",
          cursor: "pointer",
          flexShrink: 0,
        }}
      />
      <input
        type="text"
        value={hexInput}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const val = e.target.value;
          setHexInput(val);
          if (/^#(?:[0-9a-fA-F]{3}){1,2}$/.test(val)) {
            onChange(val.toUpperCase());
          }
        }}
        onBlur={() => {
          if (/^#(?:[0-9a-fA-F]{3}){1,2}$/.test(hexInput)) {
            onChange(hexInput.toUpperCase());
          } else {
            setHexInput(value || "#000000");
          }
        }}
        placeholder="#HEX"
        style={{
          ...inputStyle,
          width: 76,
          fontSize: 11,
          fontFamily: "monospace",
          textAlign: "center",
        }}
      />
    </div>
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

function ManualGridPhotosControl({
  slot,
  count,
  chapterId,
  onUpdate,
}: {
  slot: LayoutSlot & { kind: "photo_grid" };
  count: number;
  chapterId: string | null;
  onUpdate: (patch: Partial<LayoutSlot>) => void;
}) {
  const assetsCtx = useChapterAssets();
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);

  const overrides = slot.overrideImages ?? [];

  const handleFileChange = async (index: number, file: File) => {
    try {
      setUploadingIndex(index);
      const formData = new FormData();
      formData.append("file", file);
      if (chapterId) formData.append("chapterId", chapterId);
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error ?? `Upload failed (${res.status})`);
      }
      const data = await res.json();
      if (data?.asset?.id) {
        if (assetsCtx?.upsert) assetsCtx.upsert(data.asset);
        const nextOverrides = [...overrides];
        nextOverrides[index] = data.asset.id;
        onUpdate({ overrideImages: nextOverrides } as Partial<LayoutSlot>);
        toast.success(`Photo ${index + 1} updated`);
      }
    } catch (e) {
      console.error("Grid photo upload failed", e);
      toast.error(e instanceof Error ? e.message : "Failed to upload photo");
    } finally {
      setUploadingIndex(null);
    }
  };

  const handleClear = (index: number) => {
    const nextOverrides = [...overrides];
    nextOverrides[index] = "";
    onUpdate({ overrideImages: nextOverrides } as Partial<LayoutSlot>);
  };

  return (
    <Section title="Manual Grid Photos">
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {Array.from({ length: count }).map((_, i) => {
          const assetId = overrides[i];
          const imgUrl = assetId ? assetsCtx?.urlOf(assetId) : null;
          return (
            <div
              key={i}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "6px 8px",
                background: "var(--raised)",
                borderRadius: 4,
                border: "1px solid var(--border)",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {imgUrl ? (
                  <img
                    src={imgUrl}
                    alt={`Photo ${i + 1}`}
                    style={{ width: 28, height: 28, borderRadius: 4, objectFit: "cover" }}
                  />
                ) : (
                  <div
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 4,
                      background: "rgba(148,163,184,0.2)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 10,
                      color: "var(--text-muted)",
                      fontWeight: 600,
                    }}
                  >
                    #{i + 1}
                  </div>
                )}
                <span style={{ fontSize: 12, fontWeight: 500 }}>Photo {i + 1}</span>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <label
                  style={{
                    cursor: "pointer",
                    padding: "3px 8px",
                    background: "var(--primary, #2563EB)",
                    color: "#fff",
                    borderRadius: 3,
                    fontSize: 11,
                    fontWeight: 500,
                  }}
                >
                  {uploadingIndex === i ? "..." : imgUrl ? "Replace" : "Upload"}
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileChange(i, file);
                      e.target.value = "";
                    }}
                  />
                </label>
                {imgUrl ? (
                  <button
                    type="button"
                    onClick={() => handleClear(i)}
                    style={{
                      padding: "3px 6px",
                      background: "transparent",
                      border: "1px solid var(--border)",
                      color: "var(--text-muted)",
                      borderRadius: 3,
                      fontSize: 11,
                      cursor: "pointer",
                    }}
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function UploadsTab({
  chapterId,
  document,
}: {
  chapterId: string | null;
  document: LayoutDocumentState;
}) {
  const [activeCategory, setActiveCategory] = useState<"photos" | "videos" | "icons" | "pptx">("photos");
  const { assets, loading, upsert } = useChapterAssets();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      const mime = (a.mimeType || "").toLowerCase();
      const filename = (a.filename || "").toLowerCase();
      const orig = (a.originalName || "").toLowerCase();
      if (activeCategory === "photos") {
        return (mime.startsWith("image/") && !mime.includes("svg")) || filename.endsWith(".jpg") || filename.endsWith(".png") || filename.endsWith(".jpeg") || filename.endsWith(".webp");
      }
      if (activeCategory === "videos") {
        return mime.startsWith("video/") || filename.endsWith(".mp4") || filename.endsWith(".webm") || filename.endsWith(".mov");
      }
      if (activeCategory === "icons") {
        return mime.includes("svg") || filename.endsWith(".svg");
      }
      if (activeCategory === "pptx") {
        return mime.includes("presentation") || mime.includes("powerpoint") || filename.endsWith(".pptx") || filename.endsWith(".ppt") || orig.endsWith(".pptx") || orig.endsWith(".ppt");
      }
      return true;
    });
  }, [assets, activeCategory]);

  const acceptMap = {
    photos: "image/png,image/jpeg,image/webp",
    videos: "video/mp4,video/webm,video/quicktime",
    icons: "image/svg+xml,image/png",
    pptx: ".pptx,.ppt,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint",
  };

  const handleFile = async (file: File) => {
    setUploading(true);
    setUploadError(false);
    try {
      const form = new FormData();
      form.append("file", file);
      const qs = chapterId ? `?chapterId=${encodeURIComponent(chapterId)}` : "";
      const res = await fetch(`/api/uploads/layout-asset${qs}`, { method: "POST", body: form });
      if (!res.ok) throw new Error("Upload failed");
      const body = (await res.json()) as { asset: ChapterAsset };
      upsert(body.asset);
      toast.success(`${file.name} uploaded successfully!`);
    } catch {
      setUploadError(true);
      toast.error("Failed to upload asset");
    } finally {
      setUploading(false);
    }
  };

  const handleInsertAsset = (
    asset: ChapterAsset,
    placement: "default" | "full" | "half_up" | "half_down" | "half_left" | "half_right" | "center" = "default"
  ) => {
    const nextId = `asset-${Date.now()}`;
    const bbox =
      placement === "full"
        ? { x: 0, y: 0, w: 13.333, h: 7.5 }
        : placement === "half_up"
        ? { x: 0, y: 0, w: 13.333, h: 3.75 }
        : placement === "half_down"
        ? { x: 0, y: 3.75, w: 13.333, h: 3.75 }
        : placement === "half_left"
        ? { x: 0, y: 0, w: 6.666, h: 7.5 }
        : placement === "half_right"
        ? { x: 6.666, y: 0, w: 6.666, h: 7.5 }
        : placement === "center"
        ? { x: 3.333, y: 1.875, w: 6.666, h: 3.75 }
        : activeCategory === "videos"
        ? { x: 2.666, y: 1.25, w: 8, h: 4.5 }
        : { x: 3.666, y: 1.75, w: 6, h: 4 };

    if (activeCategory === "pptx") {
      document.addElement({
        id: nextId,
        type: "rect",
        bbox,
        fill: { type: "solid", color: "#CC0000" },
        stroke: { color: "#990000", width: 1 },
        cornerRadius: 0.1,
      });
      const textId = `pptx-text-${Date.now()}`;
      document.addElement({
        id: textId,
        type: "text",
        bbox,
        text: `▶ Click to open ${asset.originalName || "PPT"}`,
        font: { family: "Inter", size: 20, weight: 700, color: "#FFFFFF" },
        align: "center",
        verticalAlign: "middle",
      });
      document.setSelection(textId);
      toast.success("PowerPoint launcher placed on canvas!");
    } else {
      document.addElement({
        id: nextId,
        type: "image",
        bbox,
        assetId: asset.id,
      });
      document.setSelection(nextId);
      toast.success(`Inserted ${asset.originalName || "asset"} onto slide!`);
    }
  };

  return (
    <div style={{ padding: 16, overflow: "auto", flex: 1 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr 1fr 1fr",
          gap: 4,
          marginBottom: 16,
          background: "var(--raised)",
          padding: 3,
          borderRadius: 6,
          border: "1px solid var(--border)",
        }}
      >
        {(["photos", "videos", "icons", "pptx"] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            style={{
              padding: "6px 2px",
              fontSize: 10,
              fontWeight: 600,
              borderRadius: 4,
              border: "none",
              background: activeCategory === cat ? "var(--selection)" : "transparent",
              color: activeCategory === cat ? "#FFFFFF" : "var(--text-secondary)",
              cursor: "pointer",
              textTransform: "capitalize",
            }}
          >
            {cat === "photos" ? "📸 Photos" : cat === "videos" ? "🎬 Videos" : cat === "icons" ? "🎨 Icons" : "📊 PPT"}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 4,
          width: "100%",
          padding: "16px 8px",
          marginBottom: 16,
          border: "1.5px dashed var(--border-strong)",
          borderRadius: 6,
          background: "var(--raised)",
          color: uploadError ? "var(--danger)" : "var(--text-muted)",
          fontFamily: "inherit",
          fontSize: 11,
          cursor: "pointer",
        }}
      >
        <Upload size={18} />
        <span style={{ fontWeight: 600 }}>
          {uploading
            ? "Uploading…"
            : uploadError
            ? "Upload failed — try again"
            : `Upload ${activeCategory === "photos" ? "Photo" : activeCategory === "videos" ? "Video" : activeCategory === "icons" ? "Icon" : "PPT File"}`}
        </span>
      </button>

      <input
        ref={inputRef}
        type="file"
        accept={acceptMap[activeCategory]}
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = "";
        }}
      />

      {loading ? (
        <Hint>Loading uploaded {activeCategory}…</Hint>
      ) : filteredAssets.length === 0 ? (
        <Hint>No {activeCategory} uploaded yet. Click above to upload one!</Hint>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: activeCategory === "pptx" ? "1fr" : "1fr 1fr",
            gap: 8,
          }}
        >
          {filteredAssets.map((asset: ChapterAsset) => (
            <div
              key={asset.id}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                padding: 8,
                border: "1px solid var(--border)",
                borderRadius: 6,
                background: "var(--raised)",
              }}
            >
              <button
                type="button"
                onClick={() => handleInsertAsset(asset)}
                title={`Click to insert ${asset.originalName}`}
                style={{
                  display: "flex",
                  flexDirection: activeCategory === "pptx" ? "row" : "column",
                  alignItems: "center",
                  gap: 6,
                  border: "none",
                  background: "transparent",
                  cursor: "pointer",
                  textAlign: "left",
                  width: "100%",
                }}
              >
                {activeCategory === "pptx" ? (
                  <>
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 4,
                        background: "#CC0000",
                        color: "#FFFFFF",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        fontSize: 11,
                      }}
                    >
                      PPT
                    </div>
                    <div style={{ flex: 1, overflow: "hidden" }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-primary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {asset.originalName}
                      </div>
                      <div style={{ fontSize: 10, color: "var(--text-muted)" }}>
                        Click to insert
                      </div>
                    </div>
                  </>
                ) : activeCategory === "videos" ? (
                  <>
                    <div
                      style={{
                        width: "100%",
                        height: 56,
                        borderRadius: 4,
                        background: "#1E293B",
                        color: "#FFFFFF",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 18,
                      }}
                    >
                      🎬
                    </div>
                    <span style={{ fontSize: 10, color: "var(--text-secondary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", width: "100%" }}>
                      {asset.originalName}
                    </span>
                  </>
                ) : (
                  <>
                    <img
                      src={asset.url}
                      alt={asset.originalName}
                      style={{
                        width: "100%",
                        height: 56,
                        objectFit: "contain",
                        borderRadius: 4,
                        background: "#000000",
                      }}
                    />
                    <span style={{ fontSize: 10, color: "var(--text-secondary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", width: "100%" }}>
                      {asset.originalName}
                    </span>
                  </>
                )}
              </button>

              <div style={{ display: "flex", flexDirection: "column", gap: 3, width: "100%" }}>
                <button
                  type="button"
                  onClick={() => handleInsertAsset(asset, "full")}
                  style={{
                    width: "100%",
                    padding: "3px",
                    fontSize: 9,
                    fontWeight: 700,
                    borderRadius: 3,
                    background: "var(--selection)",
                    border: "none",
                    color: "#FFFFFF",
                    cursor: "pointer",
                    textAlign: "center",
                  }}
                >
                  🖼️ Full Bleed
                </button>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 2 }}>
                  <button
                    type="button"
                    onClick={() => handleInsertAsset(asset, "half_up")}
                    title="Top Half Bleed"
                    style={{ padding: "3px 2px", fontSize: 9, fontWeight: 600, borderRadius: 3, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text-primary)", cursor: "pointer" }}
                  >
                    ⬆️Up
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertAsset(asset, "half_down")}
                    title="Bottom Half Bleed"
                    style={{ padding: "3px 2px", fontSize: 9, fontWeight: 600, borderRadius: 3, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text-primary)", cursor: "pointer" }}
                  >
                    ⬇️Down
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertAsset(asset, "half_left")}
                    title="Left Half Bleed"
                    style={{ padding: "3px 2px", fontSize: 9, fontWeight: 600, borderRadius: 3, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text-primary)", cursor: "pointer" }}
                  >
                    ⬅️Left
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertAsset(asset, "half_right")}
                    title="Right Half Bleed"
                    style={{ padding: "3px 2px", fontSize: 9, fontWeight: 600, borderRadius: 3, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--text-primary)", cursor: "pointer" }}
                  >
                    ➡️Right
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
