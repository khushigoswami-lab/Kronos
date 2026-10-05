"use client";

import { useRef, useState, useEffect, useMemo } from "react";
import { Upload, ChevronDown, ChevronRight, ChevronLeft, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { LayoutDocumentState } from "../hooks/useLayoutDocument";
import type {
  LayoutElement,
  LayoutSlot,
  LayoutFontSpec,
  LayoutBackground,
  MasterLayoutDocument,
  MemberCardGridSlot,
  PhotoShape,
  TableElement,
} from "@/lib/ppt/master-layout";
import {
  MEMBER_CARD_CAPACITY_LIMITS,
  PHOTO_SHAPES,
  type MemberCardDetailMode,
} from "@/lib/ppt/master-layout";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import { TEMPLATE_FIELDS } from "@/lib/ppt/template-fields";
import { ThemeTab } from "./ThemeTab";
import { UploadsPanel } from "./UploadsPanel";
import { useChapterAssets, type ChapterAsset } from "../lib/assets-context";
import { useResolvedAssetUrl } from "../lib/seed-assets";
import type { ChapterThemeData, ThemeSaveStatus } from "../hooks/useChapterTheme";
import type { EditorTool } from "../hooks/useEditorTool";
import { getMaxGap } from "../lib/arrange-photos";
import { normalizeLogos } from "@/lib/ppt/chapter-theme-elements";
import { createManagedLayoutCanvasState } from "../lib/managed-layout-canvas-state";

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
  onThemeFlush,
  onThemeReload,
  showThemeTab,
  activeTool,
  onInsertImage,
  collapsed = false,
  onToggleCollapse,
}: {
  document: LayoutDocumentState;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  chapterId: string | null;
  chapterTheme: ChapterThemeData | null;
  themeSaveStatus: ThemeSaveStatus;
  onThemeUpdate: (patch: Partial<ChapterThemeData>) => void;
  onThemeSave: () => void;
  onThemeFlush?: () => void | Promise<void>;
  onThemeReload?: () => void | Promise<void>;
  showThemeTab: boolean;
  // Insert-tool wiring (image tool has no drag-to-create preview — picking
  // or uploading an asset here inserts the element directly).
  activeTool: EditorTool;
  onInsertImage: (assetId: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const [rightTab, setRightTab] = useState<"edit" | "theme" | "uploads">("edit");
  const { assets: chapterAssets } = useChapterAssets();
  const assetDimensions = useMemo(
    () => Object.fromEntries(chapterAssets.map((asset) => [asset.id, { width: asset.width, height: asset.height }])),
    [chapterAssets],
  );
  const managedTheme = useMemo(
    () => ({
      headerEnabled: chapterTheme?.headerEnabled,
      headerHeightIn: chapterTheme?.headerHeightIn,
      headerAssetId: chapterTheme?.headerAssetId,
      headerText: chapterTheme?.headerText,
      headerTextXIn: chapterTheme?.headerTextXIn,
      headerTextYIn: chapterTheme?.headerTextYIn,
      footerEnabled: chapterTheme?.footerEnabled,
      footerHeightIn: chapterTheme?.footerHeightIn,
      footerAssetId: chapterTheme?.footerAssetId,
      footerText: chapterTheme?.footerText,
      footerTextXIn: chapterTheme?.footerTextXIn,
      footerTextYIn: chapterTheme?.footerTextYIn,
      timerEnabled: chapterTheme?.timerEnabled,
      timerXIn: chapterTheme?.timerXIn,
      timerYIn: chapterTheme?.timerYIn,
      timerSizeIn: chapterTheme?.timerSizeIn,
      logos: chapterTheme ? normalizeLogos(chapterTheme) : [],
      assetDimensions,
    }),
    [assetDimensions, chapterTheme],
  );
  const managedCanvas = useMemo(
    () => createManagedLayoutCanvasState(document.doc, managedTheme),
    [document.doc, managedTheme],
  );
  const managedGeometryAlert = managedCanvas.error ? (
    <div role="alert" style={{ margin: "10px 12px 0", padding: "8px 10px", border: "1px solid #D97706", borderRadius: 4, background: "#FFFBEB", color: "#78350F", fontSize: 11, lineHeight: 1.4 }}>
      {managedCanvas.error}
    </div>
  ) : null;

  // While the Image tool is active, the rail's job is picking an asset —
  // takes over regardless of the edit/theme tab so it's impossible to miss.
  if (activeTool === "image") {
    return (
      <aside
        className="editor-sidebar-rail"
        style={{
          width: collapsed ? 0 : 320,
          minWidth: collapsed ? 0 : 320,
          flexShrink: 0,
          background: "var(--panel)",
          borderLeft: collapsed ? "none" : "1px solid var(--border)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          opacity: collapsed ? 0 : 1,
          pointerEvents: collapsed ? "none" : "auto",
        }}
      >
        <div
          style={{
            height: 36,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 12px 0 16px",
            borderBottom: "1px solid var(--border)",
            flexShrink: 0,
            fontSize: 11,
            fontWeight: 600,
            color: "var(--text-secondary)",
            textTransform: "uppercase",
            letterSpacing: 0.5,
          }}
        >
          <span>Insert image</span>
          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
                padding: 4,
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              <ChevronRight size={14} />
            </button>
          ) : null}
        </div>
        {managedGeometryAlert}
        <div style={{ flex: 1, padding: 16, overflow: "auto" }}>
          <UploadsPanel chapterId={chapterId} onPick={onInsertImage} />
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="editor-sidebar-rail"
      style={{
        width: collapsed ? 0 : 320,
        minWidth: collapsed ? 0 : 320,
        flexShrink: 0,
        background: "var(--panel)",
        borderLeft: collapsed ? "none" : "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        opacity: collapsed ? 0 : 1,
        pointerEvents: collapsed ? "none" : "auto",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", borderBottom: "1px solid var(--border)", flexShrink: 0 }}>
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
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse inspector"
            aria-label="Collapse inspector"
            style={{
              width: 32,
              height: 36,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: "transparent",
              border: "none",
              borderLeft: "1px solid var(--border)",
              color: "var(--text-muted)",
              cursor: "pointer",
            }}
          >
            <ChevronRight size={14} />
          </button>
        ) : null}
      </div>

      {managedGeometryAlert}

      {rightTab === "uploads" ? (
        <UploadsTab chapterId={chapterId} document={document} />
      ) : rightTab === "theme" && showThemeTab ? (
        <ThemeTab
          theme={chapterTheme}
          saveStatus={themeSaveStatus}
          chapterId={chapterId}
          onUpdate={onThemeUpdate}
          onSave={onThemeSave}
          onFlush={onThemeFlush}
          onReload={onThemeReload}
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
            displayDocument={managedCanvas.displayDocument}
            toBaseElementPartial={managedCanvas.toBaseElementPartial}
            toBaseSlotPartial={managedCanvas.toBaseSlotPartial}
            previewCount={previewCount}
            onPreviewCountChange={onPreviewCountChange}
            chapterId={chapterId}
          />
        </div>
      )}
    </aside>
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
  displayDocument,
  toBaseElementPartial,
  toBaseSlotPartial,
  previewCount,
  onPreviewCountChange,
  chapterId,
}: {
  document: LayoutDocumentState;
  displayDocument: MasterLayoutDocument;
  toBaseElementPartial: (partial: Partial<LayoutElement>) => Partial<LayoutElement>;
  toBaseSlotPartial: (partial: Partial<LayoutSlot>) => Partial<LayoutSlot>;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  chapterId: string | null;
}) {
  const selected = findSelected(document, displayDocument);
  if (!selected) return <BackgroundInspector document={document} chapterId={chapterId} />;
  if (selected.kind === "element") {
    return (
      <ElementInspector
        element={selected.element}
        chapterId={chapterId}
        onUpdate={(partial) => document.updateElement(selected.element.id, toBaseElementPartial(partial))}
        onDelete={() => {
          document.removeElement(selected.element.id);
          document.setSelection(null);
        }}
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
        document.updateSlot(selected.slot.id, toBaseSlotPartial(partial as Partial<LayoutSlot>))
      }
    />
  );
}

function findSelected(d: LayoutDocumentState, displayDocument: MasterLayoutDocument = d.doc):
  | { kind: "element"; element: LayoutElement }
  | { kind: "slot"; slot: LayoutSlot }
  | null {
  if (!d.selectionId) return null;
  const el = displayDocument.elements.find((e) => e.id === d.selectionId);
  if (el) return { kind: "element", element: el };
  const slot = displayDocument.slots.find((s) => s.id === d.selectionId);
  if (slot) return { kind: "slot", slot };
  return null;
}

// ── Inspectors ─────────────────────────────────────────────────────────────

function BackgroundInspector({
  document,
  chapterId,
}: {
  document: LayoutDocumentState;
  chapterId: string | null;
}) {
  const bg = document.doc.background;
  const setBg = (next: LayoutBackground) =>
    document.updateBackground ? document.updateBackground(next) : null;
  const { upsert } = useChapterAssets();
  const imageAssetId =
    bg.type === "image" && bg.assetId && bg.assetId !== "_seed/kronos-bg"
      ? bg.assetId
      : null;
  const previewUrl = useResolvedAssetUrl(imageAssetId);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const bgType = bg.type;

  const handleUpload = async (file: File) => {
    if (!chapterId) {
      toast.error("Open this layout from a chapter to upload a background");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(
        `/api/uploads/layout-asset?chapterId=${encodeURIComponent(chapterId)}`,
        { method: "POST", body: form },
      );
      if (!res.ok) throw new Error("Upload failed");
      const body = (await res.json()) as { asset: ChapterAsset };
      upsert(body.asset);
      setBg({
        type: "image",
        assetId: body.asset.id,
        fit: bg.type === "image" ? bg.fit : "cover",
      });
    } catch {
      toast.error("Could not upload background image");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div>
      <Section title="Background">
        <Row label="Type">
          <Select
            value={bgType}
            options={[
              { value: "color", label: "Solid color" },
              { value: "image", label: "Image" },
              { value: "theme", label: "Chapter theme" },
            ]}
            onChange={(v) => {
              if (v === bgType) return;
              if (v === "color") {
                setBg({
                  type: "color",
                  value: bg.type === "color" ? bg.value : "#FFFFFF",
                });
                return;
              }
              if (v === "theme") {
                setBg({ type: "theme" });
                return;
              }
              const keepId =
                bg.type === "image" && bg.assetId && bg.assetId !== "_seed/kronos-bg"
                  ? bg.assetId
                  : undefined;
              setBg({
                type: "image",
                fit: bg.type === "image" ? bg.fit : "cover",
                ...(keepId ? { assetId: keepId } : {}),
              });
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
        ) : null}
        {bg.type === "image" ? (
          <>
            <Row label="Image">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={uploading || !chapterId}
                title={
                  chapterId
                    ? "Upload a background image for this slide"
                    : "Open this layout from a chapter to upload a background"
                }
                style={{
                  width: "100%",
                  minHeight: 56,
                  border: "1.5px dashed var(--border-strong)",
                  borderRadius: 4,
                  background: "var(--raised)",
                  color: "var(--text-muted)",
                  cursor: uploading || !chapterId ? "not-allowed" : "pointer",
                  overflow: "hidden",
                  padding: 0,
                }}
              >
                {previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt="Slide background"
                    style={{ width: "100%", height: 56, objectFit: "cover", display: "block" }}
                  />
                ) : (
                  <span style={{ fontSize: 11 }}>
                    {uploading ? "Uploading…" : "Upload image"}
                  </span>
                )}
              </button>
              <input
                ref={inputRef}
                type="file"
                accept="image/png,image/jpeg"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUpload(file);
                  e.target.value = "";
                }}
              />
            </Row>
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
          </>
        ) : null}
        {bg.type === "theme" ? (
          <Hint>
            Uses the background image from Theme. Pick Solid color or Image to
            override it on this slide.
          </Hint>
        ) : null}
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
  const hasPurposeLedMemberCards = rawFields.some((f) => f.kind === "member_card_grid");
  // Member cards are one atomic region with a fixed purpose and safe capacity.
  // They are created by the purpose-led master choices, never as a raw field
  // alongside independently positioned photo/name regions.
  const fields = rawFields.filter(
    (f) => f.name !== "logo" && f.kind !== "logo" && f.kind !== "member_card_grid",
  );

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
        photoCount: 1,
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
      {hasPurposeLedMemberCards ? (
        <Hint>
          Need a member-card layout? Start with an Assignment, Recognition, or Member Directory master. Those purpose-led layouts keep each portrait and its detail together.
        </Hint>
      ) : null}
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
  onDelete,
}: {
  element: LayoutElement;
  chapterId?: string | null;
  onUpdate: (partial: Partial<LayoutElement>) => void;
  onDelete?: () => void;
}) {
  const friendlyTitle = humanizeElementType(element.type);
  const isPptxElement =
    element.type === "text" &&
    (element.text.toLowerCase().includes(".ppt") || element.text.toLowerCase().includes("click to open"));

  const handleOpenPptx = async () => {
    if (element.type !== "text") return;
    if (!chapterId) {
      toast.error("Select a chapter before opening a PowerPoint presentation");
      return;
    }
    try {
      const res = await fetch(
        `/api/uploads/layout-asset?chapterId=${encodeURIComponent(chapterId)}`,
      );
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
        {element.type === "table" ? (
          <TableDataEditor
            element={element}
            onUpdate={(partial) => onUpdate(partial as Partial<LayoutElement>)}
          />
        ) : null}
        {element.type === "media" ? (
          <>
            <Row label="Video / Audio File">
              <TextInput
                value={element.url ?? element.assetId ?? ""}
                onChange={(v) => onUpdate({ url: v, assetId: v } as Partial<LayoutElement>)}
                placeholder="filename.mp4 or URL"
              />
            </Row>
            <Row label="Type">
              <Select
                value={element.mediaType ?? "video"}
                options={[
                  { value: "video", label: "Video" },
                  { value: "audio", label: "Audio" },
                ]}
                onChange={(mediaType) => onUpdate({ mediaType: mediaType as "video" | "audio" } as Partial<LayoutElement>)}
              />
            </Row>
            <Row label="Duration">
              <SmallNumber
                value={element.durationSeconds ?? 0}
                step={1}
                min={0}
                max={3600}
                suffix="s"
                onChange={(durationSeconds) => onUpdate({ durationSeconds } as Partial<LayoutElement>)}
              />
            </Row>
            <Row label="Autoplay">
              <Checkbox
                checked={element.autoPlay ?? true}
                onChange={(autoPlay) => onUpdate({ autoPlay } as Partial<LayoutElement>)}
              />
            </Row>
            <Row label="Loop">
              <Checkbox
                checked={element.loop ?? false}
                onChange={(loop) => onUpdate({ loop } as Partial<LayoutElement>)}
              />
            </Row>
          </>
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

      {/* ── Image element: upload / replace / remove photo ── */}
      {element.type === "image" && (
        <ImageAssetEditor
          assetId={element.assetId ?? null}
          chapterId={chapterId ?? null}
          onUpdate={(assetId) => onUpdate({ assetId } as Partial<LayoutElement>)}
          onRemove={() => onUpdate({ assetId: undefined } as Partial<LayoutElement>)}
        />
      )}

      <Hint>Drag the element on the slide to move or resize it.</Hint>

      {/* ── Delete element ── */}
      {onDelete && (
        <div style={{ padding: "8px 12px 12px" }}>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Remove this element from the slide?")) onDelete();
            }}
            style={{
              width: "100%",
              padding: "8px 12px",
              background: "transparent",
              border: "1px solid var(--danger, #ef4444)",
              borderRadius: 5,
              color: "var(--danger, #ef4444)",
              fontWeight: 600,
              fontSize: 12,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Trash2 size={13} />
            Delete Element
          </button>
        </div>
      )}
    </div>
  );
}

// ── Image asset editor — upload / replace / clear ─────────────────────────
function ImageAssetEditor({
  assetId,
  chapterId,
  onUpdate,
  onRemove,
}: {
  assetId: string | null;
  chapterId: string | null;
  onUpdate: (assetId: string) => void;
  onRemove: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const { upsert } = useChapterAssets();
  const previewUrl = useResolvedAssetUrl(assetId);

  const handleFile = async (file: File) => {
    if (!chapterId) {
      toast.error("Open this layout from a chapter to upload a photo");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(
        `/api/uploads/layout-asset?chapterId=${encodeURIComponent(chapterId)}`,
        { method: "POST", body: form },
      );
      if (!res.ok) throw new Error("Upload failed");
      const body = (await res.json()) as { asset: ChapterAsset };
      upsert(body.asset);
      onUpdate(body.asset.id);
    } catch {
      toast.error("Could not upload photo");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Section title="Photo">
      {/* Upload zone */}
      <div
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void handleFile(f); }}
        onDragOver={(e) => e.preventDefault()}
        onClick={() => !uploading && inputRef.current?.click()}
        title={chapterId ? "Click or drag a photo here" : "Open from a chapter to upload"}
        style={{
          width: "100%",
          aspectRatio: "16 / 9",
          border: "1.5px dashed var(--border-strong)",
          borderRadius: 6,
          background: "var(--raised)",
          cursor: uploading || !chapterId ? "not-allowed" : "pointer",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          position: "relative",
          marginBottom: 6,
        }}
      >
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={previewUrl}
            alt="Element photo"
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            {uploading ? (
              <Loader2 size={18} color="var(--text-muted)" style={{ animation: "spin 1s linear infinite" }} />
            ) : (
              <Upload size={18} color="var(--text-muted)" />
            )}
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {uploading ? "Uploading…" : chapterId ? "Click or drag to upload" : "No chapter selected"}
            </span>
          </div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }}
      />
      {/* Remove button */}
      {assetId && (
        <button
          type="button"
          onClick={onRemove}
          style={{
            width: "100%",
            padding: "5px 8px",
            background: "transparent",
            border: "1px solid var(--border-strong)",
            borderRadius: 4,
            color: "var(--text-muted)",
            fontSize: 11,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
          }}
        >
          <Trash2 size={11} />
          Remove Photo
        </button>
      )}
    </Section>
  );
}

function TableDataEditor({
  element,
  onUpdate,
}: {
  element: TableElement;
  onUpdate: (partial: Partial<TableElement>) => void;
}) {
  const updateCell = (rIdx: number, cIdx: number, text: string) => {
    const nextCells = element.cells.map((row, r) =>
      r === rIdx
        ? row.map((cell, c) => (c === cIdx ? { ...cell, text } : cell))
        : row
    );
    onUpdate({ cells: nextCells });
  };

  const addRow = () => {
    const cols = element.cols || (element.cells[0]?.length ?? 3);
    const newRowIdx = element.cells.length;
    const newRow = Array.from({ length: cols }, (_, cIdx) => ({
      text: cIdx === 0 ? String(newRowIdx) : "",
      font: { family: "Calibri", size: 14, weight: 400 as const, color: "#222222" },
      align: cIdx === 0 ? ("center" as const) : ("left" as const),
      verticalAlign: "middle" as const,
    }));
    const nextCells = [...element.cells, newRow];
    onUpdate({
      rows: nextCells.length,
      cells: nextCells,
      rowHeights: element.rowHeights ? [...element.rowHeights, 0.65] : undefined,
    });
  };

  const removeRow = (rIdx: number) => {
    if (element.cells.length <= 1) return;
    const nextCells = element.cells.filter((_, r) => r !== rIdx);
    onUpdate({
      rows: nextCells.length,
      cells: nextCells,
      rowHeights: element.rowHeights ? element.rowHeights.filter((_, r) => r !== rIdx) : undefined,
    });
  };

  const headerRow = element.cells[0] || [];
  const colHeaders = headerRow.map((c) => c.text || "Column");

  return (
    <div className="space-y-3 pt-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
          VISITOR ROWS & DATA
        </span>
        <button
          type="button"
          onClick={addRow}
          className="text-xs px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-700 font-medium"
        >
          + Add Row
        </button>
      </div>

      <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
        {element.cells.map((row, rIdx) => {
          const isHeader = rIdx === 0;
          return (
            <div
              key={`trow-${rIdx}`}
              className="p-2 rounded space-y-1.5"
              style={{
                background: isHeader ? "rgba(200, 16, 46, 0.08)" : "var(--raised, #1e293b)",
                border: isHeader ? "1px solid rgba(200, 16, 46, 0.3)" : "1px solid var(--border)",
              }}
            >
              <div className="flex items-center justify-between text-[11px] font-medium">
                <span style={{ color: isHeader ? "#C8102E" : "var(--text-secondary)" }}>
                  {isHeader ? "Header Row" : `Visitor #${rIdx}`}
                </span>
                {!isHeader && element.cells.length > 2 && (
                  <button
                    type="button"
                    onClick={() => removeRow(rIdx)}
                    className="text-[10px] text-red-500 hover:text-red-400 font-normal"
                    title="Remove Row"
                  >
                    Delete
                  </button>
                )}
              </div>

              <div
                className="grid gap-1.5"
                style={{
                  gridTemplateColumns: row.length === 3 ? "2.2rem 1fr 1fr" : `repeat(${row.length}, 1fr)`,
                }}
              >
                {row.map((cell, cIdx) => (
                  <input
                    key={`tcell-${rIdx}-${cIdx}`}
                    type="text"
                    value={cell.text}
                    placeholder={colHeaders[cIdx] || `Col ${cIdx + 1}`}
                    onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                    className="px-1.5 py-1 text-xs rounded"
                    style={{
                      border: "1px solid var(--border)",
                      background: "var(--canvas-backdrop, #0f172a)",
                      color: isHeader ? "#C8102E" : "var(--text-primary)",
                      fontWeight: isHeader || (cell.font?.weight && cell.font.weight >= 600) ? 600 : 400,
                      textAlign: cell.align === "center" ? "center" : "left",
                    }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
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

      {slot.kind !== "member_card_grid" ? (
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
      ) : null}

      {slot.kind === "member_card_grid" ? <MemberCardGridInspector slot={slot} /> : null}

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
                maxWhole={Math.floor(getMaxGap(slot.photoCount ?? previewCount ?? 8, slot.bbox.w) * 50)}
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
          <Section title="Media">
              <Row
                label="Fit"
                tooltip="Contain keeps the whole image or video with padding; Cover fills the selected region and crops overflow; Stretch fills it without preserving aspect ratio."
              >
                <Select
                  value={slot.mediaFit ?? "contain"}
                  options={[
                    { value: "contain", label: "Contain (show all)" },
                    { value: "cover", label: "Cover (fill region)" },
                    { value: "stretch", label: "Stretch (distort to fit)" },
                  ]}
                  onChange={(value) =>
                    onUpdate({ mediaFit: value as "contain" | "cover" | "stretch" } as Partial<LayoutSlot>)
                  }
                />
              </Row>
              <Row label="Type">
                <Select
                  value={slot.mediaType ?? "image"}
                  options={[
                    { value: "image", label: "Image" },
                    { value: "video", label: "Video" },
                  ]}
                  onChange={(value) =>
                    onUpdate({ mediaType: value as "image" | "video" } as Partial<LayoutSlot>)
                  }
                />
              </Row>
              {(slot.mediaType ?? "image") === "video" ? (
                <Row label="Autoplay">
                  <Checkbox
                    checked={slot.autoPlay ?? true}
                    onChange={(autoPlay) => onUpdate({ autoPlay } as Partial<LayoutSlot>)}
                  />
                </Row>
              ) : null}
          </Section>
          {(slot.photoSource === "manual") ? (
            <ManualGridPhotosControl
              slot={slot}
              count={Math.min(
                slot.photoCount ??
                  (templateKey === "single_person" ||
                  templateKey === "side_by_side" ||
                  templateKey === "presenter_card" ||
                  templateKey === "champion" ||
                  templateKey === "sponsor"
                    ? 1
                    : templateKey === "multi_person"
                    ? 8
                    : 1),
                8,
              )}
              chapterId={chapterId}
              onUpdate={onUpdate}
            />
          ) : null}
          <Section title="Photo count / People">
            <CountSelector
              value={Math.min(
                slot.photoCount ??
                  (templateKey === "single_person" ||
                  templateKey === "side_by_side" ||
                  templateKey === "presenter_card" ||
                  templateKey === "champion" ||
                  templateKey === "sponsor"
                    ? 1
                    : templateKey === "multi_person"
                    ? 8
                    : 1),
                8,
              )}
              options={[1, 2, 3, 4, 5, 6, 7, 8]}
              onChange={(n) => {
                onUpdate({ photoCount: n } as Partial<LayoutSlot>);
              }}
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
  const labels: Record<LayoutSlot["kind"], string> = {
    photo_grid: "Photos",
    member_card_grid: "Member cards",
    names: "Names",
    title: "Title",
    subtitle: "Subtitle",
    body: "Body text",
    logo: "Logo",
  };
  return labels[k];
}

const MEMBER_CARD_PURPOSES: Record<MemberCardDetailMode, { label: string; fields: string }> = {
  assignment: {
    label: "Assignment cards",
    fields: "Portrait, name, assignment, and company.",
  },
  company: {
    label: "Recognition cards",
    fields: "Portrait, name, and company.",
  },
  category: {
    label: "Recognition cards",
    fields: "Portrait, name, and category.",
  },
  name_only: {
    label: "Member directory cards",
    fields: "Portrait and name.",
  },
};

const MEMBER_IDENTITY_CARD_PURPOSE = {
  label: "Member identity cards",
  fields: "Portrait, name, category, and company.",
};

function memberCardPurpose(slot: MemberCardGridSlot): { label: string; fields: string } {
  if (slot.framePolicy.referenceLayout) return {
    label: "Member cards",
    fields: "Portrait and name. Assignment settings select the subtitle.",
  };
  return slot.detailMode === "assignment" && slot.framePolicy.contentProfile === "member_identity"
    ? MEMBER_IDENTITY_CARD_PURPOSE
    : MEMBER_CARD_PURPOSES[slot.detailMode];
}

function MemberCardGridInspector({ slot }: { slot: MemberCardGridSlot }) {
  const purpose = memberCardPurpose(slot);
  const safeMaximum = slot.framePolicy.referenceLayout ? 8 : MEMBER_CARD_CAPACITY_LIMITS[slot.detailMode];

  return (
    <Section title="Card purpose">
      <Row label="Purpose"><span>{purpose.label}</span></Row>
      <Row label="Fields"><span>{purpose.fields}</span></Row>
      <Row label="Capacity">
        <span>{`${slot.capacity} cards per slide. Safe maximum for this purpose: ${safeMaximum}.`}</span>
      </Row>
      <Hint>
        Choose a different purpose-led master layout to change the card type. The portrait, name, and detail stay bound together so cards cannot overlap each other or chapter branding.
      </Hint>
    </Section>
  );
}

function humanizeElementType(t: LayoutElement["type"]): string {
  const map: Record<LayoutElement["type"], string> = {
    text: "Text",
    image: "Image",
    rect: "Rectangle",
    ellipse: "Oval",
    line: "Line",
    arrow: "Arrow",
    table: "Table",
    media: "Media",
  };
  return map[t] || "Element";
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

function Section({
  title,
  children,
  defaultOpen = true,
  badge,
  collapsible = true,
}: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
  badge?: string | number | React.ReactNode;
  collapsible?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  if (!collapsible) {
    return (
      <div className="editor-accordion-section">
        <div className="editor-accordion-header" style={{ cursor: "default" }}>
          <span style={{ fontWeight: 600 }}>{title}</span>
          {badge ? <span className="editor-badge-count">{badge}</span> : null}
        </div>
        <div className="editor-accordion-body">{children}</div>
      </div>
    );
  }

  return (
    <div className="editor-accordion-section">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="editor-accordion-header"
        title={isOpen ? `Collapse ${title}` : `Expand ${title}`}
      >
        <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{title}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {badge ? <span className="editor-badge-count">{badge}</span> : null}
          <ChevronDown
            size={13}
            color="var(--text-muted)"
            className={`editor-accordion-chevron ${isOpen ? "is-expanded" : ""}`}
          />
        </div>
      </button>
      {isOpen && <div className="editor-accordion-body">{children}</div>}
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
  const { assets, loading, upsert, deleteAsset } = useChapterAssets();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      const mime = (a.mimeType || "").toLowerCase();
      const filename = (a.filename || "").toLowerCase();
      const orig = (a.originalName || "").toLowerCase();
      if (activeCategory === "photos") {
        return (
          (mime.startsWith("image/") && !mime.includes("svg") && !filename.endsWith(".ico")) ||
          filename.endsWith(".jpg") ||
          filename.endsWith(".png") ||
          filename.endsWith(".jpeg") ||
          filename.endsWith(".webp")
        );
      }
      if (activeCategory === "videos") {
        return (
          mime.startsWith("video/") ||
          filename.endsWith(".mp4") ||
          filename.endsWith(".webm") ||
          filename.endsWith(".mov") ||
          orig.endsWith(".mp4") ||
          orig.endsWith(".webm") ||
          orig.endsWith(".mov")
        );
      }
      if (activeCategory === "icons") {
        return (
          mime.includes("svg") ||
          mime.includes("icon") ||
          filename.endsWith(".svg") ||
          filename.endsWith(".ico") ||
          filename.endsWith(".gif") ||
          orig.endsWith(".svg") ||
          orig.endsWith(".ico")
        );
      }
      if (activeCategory === "pptx") {
        return (
          mime.includes("presentation") ||
          mime.includes("powerpoint") ||
          filename.endsWith(".pptx") ||
          filename.endsWith(".ppt") ||
          orig.endsWith(".pptx") ||
          orig.endsWith(".ppt")
        );
      }
      return true;
    });
  }, [assets, activeCategory]);

  const acceptMap = {
    photos: "image/*,.png,.jpg,.jpeg,.webp",
    videos: "video/*,.mp4,.webm,.mov",
    icons: "image/*,.svg,.ico,.png,.jpg,.webp,.gif,.avif",
    pptx: ".pptx,.ppt,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.ms-powerpoint,application/octet-stream",
  };

  const validateVideo = (file: File): Promise<void> =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const vid = window.document.createElement("video");
      vid.preload = "metadata";
      vid.onloadedmetadata = () => {
        URL.revokeObjectURL(url);
        const w = vid.videoWidth;
        const h = vid.videoHeight;
        const shorter = Math.min(w, h);
        if (shorter < 1080) {
          toast.warning(`Video resolution is ${w}×${h}. For best quality on large screens, minimum 1080p is recommended.`, { duration: 6000 });
        }
        resolve();
      };
      vid.onerror = () => { URL.revokeObjectURL(url); resolve(); };
      vid.src = url;
    });

  const handleFile = async (file: File) => {
    // Show resolution advisory for videos (never blocks upload)
    if (activeCategory === "videos" || file.type.startsWith("video/")) {
      await validateVideo(file);
    }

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

  const handleDeleteAsset = async (e: React.MouseEvent, assetId: string, assetName: string) => {
    e.stopPropagation();
    e.preventDefault();
    if (deletingId) return;

    setDeletingId(assetId);
    try {
      await deleteAsset(assetId);
      toast.success(`"${assetName}" deleted`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete asset");
    } finally {
      setDeletingId(null);
    }
  };

  const handleInsertAsset = (asset: ChapterAsset) => {
    if (asset.id === "timer" || asset.filename === "timer") {
      const timerId = `timer-${Date.now()}`;
      document.addElement({
        id: timerId,
        type: "rect",
        bbox: { x: 5.666, y: 2.75, w: 2, h: 2 },
        fill: { type: "solid", color: "#C41230" },
        cornerRadius: 0.1,
      });
      const textId = `timer-text-${Date.now()}`;
      document.addElement({
        id: textId,
        type: "text",
        bbox: { x: 5.666, y: 2.75, w: 2, h: 2 },
        text: "0:00",
        font: {
          family: "sans-serif",
          size: 40,
          weight: 700,
          color: "#FFFFFF",
        },
        align: "center",
        verticalAlign: "middle",
      });
      toast.success("Timer widget added to slide");
      return;
    }

    if (activeCategory === "pptx" || asset.mimeType?.includes("presentation") || asset.filename?.endsWith(".pptx")) {
      const elId = `ppt-embed-${Date.now()}`;
      document.addElement({
        id: elId,
        type: "image",
        bbox: { x: 2, y: 1.5, w: 9.33, h: 4.5 },
        assetId: asset.id,
      });
      toast.success(`PowerPoint file "${asset.originalName}" inserted into slide`);
      return;
    }

    const elId = `img-${Date.now()}`;
    const defW = activeCategory === "icons" ? 1.5 : 4;
    const defH = activeCategory === "icons" ? 1.5 : 3;
    document.addElement({
      id: elId,
      type: "image",
      bbox: { x: 4.666, y: 2.25, w: defW, h: defH },
      assetId: asset.id,
    });
    toast.success(`Inserted ${asset.originalName}`);
  };

  return (
    <div style={{ padding: 16, overflow: "auto", flex: 1 }}>
      <div
        style={{
          display: "flex",
          background: "var(--raised)",
          borderRadius: 6,
          padding: 2,
          marginBottom: 16,
          border: "1px solid var(--border)",
        }}
      >
        {(["photos", "videos", "icons", "pptx"] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setActiveCategory(cat)}
            style={{
              flex: 1,
              padding: "4px 0",
              fontSize: 10,
              fontWeight: 600,
              border: "none",
              borderRadius: 4,
              cursor: "pointer",
              background: activeCategory === cat ? "var(--panel)" : "transparent",
              color: activeCategory === cat ? "var(--text-primary)" : "var(--text-muted)",
              boxShadow: activeCategory === cat ? "0 1px 2px rgba(0,0,0,0.1)" : "none",
              textTransform: "capitalize",
              fontFamily: "inherit",
            }}
          >
            {cat === "pptx" ? "PPT" : cat}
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
          {filteredAssets.map((asset: ChapterAsset) => {
            const isDeleting = deletingId === asset.id;

            return (
              <div
                key={asset.id}
                onClick={() => handleInsertAsset(asset)}
                title={`Click to insert ${asset.originalName}`}
                className="group relative flex flex-col cursor-pointer transition-all hover:ring-2 hover:ring-blue-500"
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  overflow: "hidden",
                  background: "var(--raised)",
                  padding: 0,
                  textAlign: "left",
                  opacity: isDeleting ? 0.4 : 1,
                }}
              >
                {/* Delete button (Always Visible) */}
                <button
                  type="button"
                  title={`Delete "${asset.originalName}"`}
                  disabled={isDeleting}
                  onClick={(e) => handleDeleteAsset(e, asset.id, asset.originalName)}
                  style={{
                    position: "absolute",
                    top: 6,
                    right: 6,
                    zIndex: 10,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 22,
                    height: 22,
                    borderRadius: 4,
                    background: "rgba(220, 38, 38, 0.9)",
                    color: "#FFFFFF",
                    border: "none",
                    cursor: "pointer",
                    boxShadow: "0 2px 4px rgba(0,0,0,0.25)",
                  }}
                >
                  {isDeleting ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                </button>

                {activeCategory === "pptx" ? (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: 8,
                      width: "100%",
                    }}
                  >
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
                        flexShrink: 0,
                      }}
                    >
                      PPT
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: "var(--text-primary)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {asset.originalName}
                    </span>
                  </div>
                ) : activeCategory === "videos" ? (
                  <div
                    style={{
                      width: "100%",
                      aspectRatio: "16 / 9",
                      background: "#0F172A",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#3B82F6",
                      fontSize: 20,
                    }}
                  >
                    🎬
                  </div>
                ) : (
                  <img
                    src={asset.url}
                    alt={asset.originalName}
                    style={{
                      width: "100%",
                      aspectRatio: activeCategory === "icons" ? "1 / 1" : "16 / 9",
                      objectFit: activeCategory === "icons" ? "contain" : "cover",
                      background: activeCategory === "icons" ? "var(--bg)" : "transparent",
                      padding: activeCategory === "icons" ? 8 : 0,
                    }}
                  />
                )}

                {activeCategory !== "pptx" && (
                  <span
                    style={{
                      fontSize: 10,
                      color: "var(--text-muted)",
                      padding: "4px 6px",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      width: "100%",
                      borderTop: "1px solid var(--border)",
                    }}
                  >
                    {asset.originalName}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
