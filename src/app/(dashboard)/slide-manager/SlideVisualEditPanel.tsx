"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import {
  Type,
  Square,
  Circle,
  Minus,
  Image as ImageIcon,
  Trash2,
  Save,
  X,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { useUpdateSlide } from "@/hooks/useSlideDefinitions";
import { useChapterContext } from "@/contexts/ChapterContext";

const Stage = dynamic(() => import("react-konva").then((m) => m.Stage), { ssr: false });
const Layer = dynamic(() => import("react-konva").then((m) => m.Layer), { ssr: false });
const KonvaRect = dynamic(() => import("react-konva").then((m) => m.Rect), { ssr: false });
const KonvaText = dynamic(() => import("react-konva").then((m) => m.Text), { ssr: false });
const KonvaEllipse = dynamic(() => import("react-konva").then((m) => m.Ellipse), { ssr: false });
const KonvaLine = dynamic(() => import("react-konva").then((m) => m.Line), { ssr: false });
const KonvaImage = dynamic(() => import("react-konva").then((m) => m.Image), { ssr: false });
const Transformer = dynamic(() => import("react-konva").then((m) => m.Transformer), { ssr: false });

type ElementType = "text" | "rect" | "ellipse" | "line" | "image";

interface VisualElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  fill?: string;
  stroke?: string;
  fontSize?: number;
}

const SLIDE_W = 960;
const SLIDE_H = 540;

function makeId(type: string) {
  return type + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
}

interface Props {
  slide: SlideDefinition;
  chapterId: string;
  onClose: () => void;
  onSaved: (update: Partial<SlideDefinition> & { id: string }) => void;
}

export function SlideVisualEditPanel({ slide, chapterId, onClose, onSaved }: Props) {
  const { selectedChapterId } = useChapterContext();
  const updateSlide = useUpdateSlide(selectedChapterId);

  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [stageSize, setStageSize] = useState({ w: SLIDE_W, h: SLIDE_H });
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [bgLoading, setBgLoading] = useState(true);

  const [elements, setElements] = useState<VisualElement[]>(() => {
    const saved = (slide.config as Record<string, unknown> | null)?.customElements;
    return Array.isArray(saved) ? (saved as VisualElement[]) : [];
  });

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const transformerRef = useRef<any>(null);
  const stageRef = useRef<any>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver(() => {
      const w = el.clientWidth - 4;
      const h = el.clientHeight - 4;
      const s = Math.min(w / SLIDE_W, h / SLIDE_H, 1);
      setScale(s);
      setStageSize({ w: SLIDE_W * s, h: SLIDE_H * s });
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    setBgLoading(true);
    setBgImage(null);
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    img.src = "/api/ppt/preview-slide/" + encodeURIComponent(slide.slideKey) + "?chapterId=" + encodeURIComponent(chapterId) + "&page=1&t=" + encodeURIComponent(slide.updatedAt ?? "");
    img.onload = () => { setBgImage(img); setBgLoading(false); };
    img.onerror = () => { setBgImage(null); setBgLoading(false); };
  }, [slide.slideKey, chapterId, slide.updatedAt]);

  useEffect(() => {
    if (!transformerRef.current || !stageRef.current) return;
    const stage = stageRef.current;
    const selectedNode = selectedId ? stage.findOne("#" + selectedId) : null;
    transformerRef.current.nodes(selectedNode ? [selectedNode] : []);
    transformerRef.current.getLayer()?.batchDraw();
  }, [selectedId, elements]);

  const addElement = useCallback((type: ElementType) => {
    const cx = SLIDE_W / 2;
    const cy = SLIDE_H / 2;
    let el: VisualElement;
    if (type === "text") {
      el = { id: makeId("text"), type, x: cx - 100, y: cy - 20, width: 200, height: 40, text: "Double-click to edit", fill: "#1e293b", fontSize: 20 };
    } else if (type === "rect") {
      el = { id: makeId("rect"), type, x: cx - 80, y: cy - 50, width: 160, height: 100, fill: "#3b82f6", stroke: "#1d4ed8" };
    } else if (type === "ellipse") {
      el = { id: makeId("ellipse"), type, x: cx, y: cy, width: 160, height: 100, fill: "#10b981", stroke: "#059669" };
    } else if (type === "line") {
      el = { id: makeId("line"), type, x: 60, y: cy, width: SLIDE_W - 120, height: 2, stroke: "#64748b" };
    } else {
      el = { id: makeId("image"), type: "image", x: cx - 100, y: cy - 80, width: 200, height: 160, fill: "#e2e8f0" };
    }
    setElements((prev) => [...prev, el]);
    setSelectedId(el.id);
  }, []);

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    setElements((prev) => prev.filter((e) => e.id !== selectedId));
    setSelectedId(null);
  }, [selectedId]);

  const updateElement = useCallback((id: string, patch: Partial<VisualElement>) => {
    setElements((prev) => prev.map((e) => e.id === id ? { ...e, ...patch } : e));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const existingConfig = (slide.config as Record<string, unknown> | null) ?? {};
      await updateSlide.mutateAsync({ slideId: slide.id, config: { ...existingConfig, customElements: elements } });
      onSaved({ id: slide.id, config: { ...existingConfig, customElements: elements } });
    } finally {
      setSaving(false);
    }
  };

  const selectedEl = elements.find((e) => e.id === selectedId) ?? null;

  const btnStyle = {
    display: "flex" as const, alignItems: "center" as const, gap: 4,
    padding: "4px 8px", borderRadius: 5, border: "1px solid hsl(var(--border))",
    background: "hsl(var(--card))", color: "hsl(var(--foreground))",
    fontSize: 12, cursor: "pointer" as const, fontWeight: 500,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", borderLeft: "1px solid hsl(var(--border))", background: "hsl(var(--background))" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", borderBottom: "1px solid hsl(var(--border))", flexShrink: 0 }}>
        <span style={{ fontWeight: 600, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          ✏️ {slide.label}
        </span>
        <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
          <Button size="sm" onClick={handleSave} disabled={saving} className="gap-1 h-7 text-xs">
            {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
            Save
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose} className="h-7 w-7 p-0">
            <X size={14} />
          </Button>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "6px 10px", borderBottom: "1px solid hsl(var(--border))", flexShrink: 0, flexWrap: "wrap" as const }}>
        <span style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase" as const, letterSpacing: "0.08em", color: "hsl(var(--muted-foreground))", marginRight: 4 }}>Insert:</span>
        {([
          { type: "text" as ElementType, icon: Type, label: "Text" },
          { type: "rect" as ElementType, icon: Square, label: "Box" },
          { type: "ellipse" as ElementType, icon: Circle, label: "Circle" },
          { type: "line" as ElementType, icon: Minus, label: "Line" },
          { type: "image" as ElementType, icon: ImageIcon, label: "Image" },
        ] as { type: ElementType; icon: React.ComponentType<{ size?: number }>; label: string }[]).map(({ type, icon: Icon, label }) => (
          <button key={type} type="button" onClick={() => addElement(type)} title={"Insert " + label} style={btnStyle}>
            <Icon size={13} /> {label}
          </button>
        ))}
        {selectedId && (
          <button type="button" onClick={deleteSelected} style={{ ...btnStyle, marginLeft: "auto", border: "1px solid #fca5a5", background: "#fef2f2", color: "#dc2626" }}>
            <Trash2 size={13} /> Delete
          </button>
        )}
      </div>

      <div ref={containerRef} style={{ flex: 1, overflow: "hidden", position: "relative", background: "#f1f5f9", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {bgLoading && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2 }}>
            <Loader2 size={28} className="animate-spin text-muted-foreground" />
          </div>
        )}
        <Stage
          ref={stageRef}
          width={stageSize.w}
          height={stageSize.h}
          scaleX={scale}
          scaleY={scale}
          style={{ background: "#fff", boxShadow: "0 4px 24px rgba(0,0,0,0.15)" }}
          onClick={(e: any) => { if (e.target === e.target.getStage()) setSelectedId(null); }}
        >
          <Layer>
            {bgImage && <KonvaImage image={bgImage} x={0} y={0} width={SLIDE_W} height={SLIDE_H} listening={false} />}
            {!bgImage && !bgLoading && <KonvaRect x={0} y={0} width={SLIDE_W} height={SLIDE_H} fill="#ffffff" listening={false} />}
            {elements.map((el) => {
              const isSelected = el.id === selectedId;
              const common = {
                id: el.id, x: el.x, y: el.y, draggable: true,
                onClick: () => setSelectedId(el.id),
                onDragEnd: (e: any) => updateElement(el.id, { x: e.target.x(), y: e.target.y() }),
                onTransformEnd: (e: any) => {
                  const node = e.target;
                  updateElement(el.id, { x: node.x(), y: node.y(), width: Math.max(10, node.width() * node.scaleX()), height: Math.max(10, node.height() * node.scaleY()) });
                  node.scaleX(1); node.scaleY(1);
                },
              };
              if (el.type === "rect") return <KonvaRect key={el.id} {...common} width={el.width} height={el.height} fill={el.fill ?? "#3b82f6"} stroke={isSelected ? "#f59e0b" : el.stroke} strokeWidth={isSelected ? 2 : 1} cornerRadius={4} />;
              if (el.type === "ellipse") return <KonvaEllipse key={el.id} {...common} radiusX={el.width / 2} radiusY={el.height / 2} fill={el.fill ?? "#10b981"} stroke={isSelected ? "#f59e0b" : el.stroke} strokeWidth={isSelected ? 2 : 1} />;
              if (el.type === "line") return <KonvaLine key={el.id} id={el.id} x={el.x} y={el.y} points={[0, 0, el.width, 0]} stroke={el.stroke ?? "#64748b"} strokeWidth={3} draggable onClick={() => setSelectedId(el.id)} onDragEnd={(e: any) => updateElement(el.id, { x: e.target.x(), y: e.target.y() })} />;
              if (el.type === "text") return <KonvaText key={el.id} {...common} width={el.width} height={el.height} text={el.text ?? "Text"} fontSize={el.fontSize ?? 20} fill={el.fill ?? "#1e293b"} stroke={isSelected ? "#f59e0b" : undefined} strokeWidth={isSelected ? 0.5 : 0} />;
              if (el.type === "image") return <KonvaRect key={el.id} {...common} width={el.width} height={el.height} fill="#e2e8f0" stroke={isSelected ? "#f59e0b" : "#94a3b8"} strokeWidth={isSelected ? 2 : 1} dash={[6, 4]} />;
              return null;
            })}
            <Transformer ref={transformerRef} boundBoxFunc={(_o: any, n: any) => ({ ...n, width: Math.max(20, n.width), height: Math.max(20, n.height) })} />
          </Layer>
        </Stage>
      </div>

      {selectedEl && (
        <div style={{ flexShrink: 0, padding: "8px 12px", borderTop: "1px solid hsl(var(--border))", background: "hsl(var(--card))", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" as const, fontSize: 12 }}>
          <span style={{ fontWeight: 700, color: "hsl(var(--muted-foreground))", textTransform: "uppercase" as const, fontSize: 10 }}>{selectedEl.type}</span>
          {(selectedEl.type === "rect" || selectedEl.type === "ellipse") && (
            <label style={{ display: "flex", alignItems: "center", gap: 4 }}>Fill: <input type="color" value={selectedEl.fill ?? "#3b82f6"} onChange={(e) => updateElement(selectedEl.id, { fill: e.target.value })} style={{ width: 24, height: 24, border: "none", cursor: "pointer", background: "transparent" }} /></label>
          )}
          {selectedEl.type === "text" && <>
            <label style={{ display: "flex", alignItems: "center", gap: 4 }}>Color: <input type="color" value={selectedEl.fill ?? "#1e293b"} onChange={(e) => updateElement(selectedEl.id, { fill: e.target.value })} style={{ width: 24, height: 24, border: "none", cursor: "pointer", background: "transparent" }} /></label>
            <label style={{ display: "flex", alignItems: "center", gap: 4 }}>Size: <input type="number" value={selectedEl.fontSize ?? 20} min={8} max={120} onChange={(e) => updateElement(selectedEl.id, { fontSize: parseInt(e.target.value) || 20 })} style={{ width: 48, padding: "2px 4px", border: "1px solid hsl(var(--border))", borderRadius: 4, fontSize: 12 }} /></label>
            <label style={{ display: "flex", alignItems: "center", gap: 4 }}>Text: <input type="text" value={selectedEl.text ?? ""} onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })} style={{ padding: "2px 6px", border: "1px solid hsl(var(--border))", borderRadius: 4, fontSize: 12, minWidth: 120 }} /></label>
          </>}
        </div>
      )}
    </div>
  );
}
