"use client";

import { useState, useRef, useEffect } from "react";
import { Stage, Layer, Rect, Transformer } from "react-konva";
import type Konva from "konva";

const SLIDE_W_PX = 800; // 13.333" preview at ~60 dpi
const SLIDE_H_PX = 450; // 7.5" preview

type RectShape = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
};

const initialRect: RectShape = {
  id: "spike-rect-1",
  x: 100,
  y: 80,
  width: 200,
  height: 120,
  fill: "#22C55E",
};

export default function SpikeCanvasClient() {
  const [rect, setRect] = useState<RectShape>(initialRect);
  const [selected, setSelected] = useState(false);
  const rectRef = useRef<Konva.Rect>(null);
  const trRef = useRef<Konva.Transformer>(null);

  // Wire transformer to the rect when selection changes.
  useEffect(() => {
    if (selected && rectRef.current && trRef.current) {
      trRef.current.nodes([rectRef.current]);
      trRef.current.getLayer()?.batchDraw();
    }
  }, [selected]);

  return (
    <div style={{ padding: 24, color: "#F8FAFC", background: "#0F172A", minHeight: "100vh" }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>react-konva spike</h1>
      <p style={{ marginBottom: 16, color: "#94A3B8", fontSize: 14 }}>
        Click the rect to select. Drag to move. Use corner handles to resize. If this works
        smoothly with HMR, the A2 editor build is unblocked.
      </p>
      <div
        style={{
          background: "#1E293B",
          padding: 16,
          borderRadius: 4,
          display: "inline-block",
        }}
      >
        <Stage
          width={SLIDE_W_PX}
          height={SLIDE_H_PX}
          onMouseDown={(e) => {
            // Click empty stage → deselect.
            if (e.target === e.target.getStage()) setSelected(false);
          }}
        >
          <Layer>
            <Rect
              x={0}
              y={0}
              width={SLIDE_W_PX}
              height={SLIDE_H_PX}
              fill="#FFFFFF"
              listening={false}
            />
            <Rect
              ref={rectRef}
              x={rect.x}
              y={rect.y}
              width={rect.width}
              height={rect.height}
              fill={rect.fill}
              draggable
              onClick={() => setSelected(true)}
              onTap={() => setSelected(true)}
              onDragEnd={(e) => {
                setRect((r) => ({ ...r, x: e.target.x(), y: e.target.y() }));
              }}
              onTransformEnd={() => {
                const node = rectRef.current;
                if (!node) return;
                const scaleX = node.scaleX();
                const scaleY = node.scaleY();
                node.scaleX(1);
                node.scaleY(1);
                setRect({
                  ...rect,
                  x: node.x(),
                  y: node.y(),
                  width: Math.max(20, node.width() * scaleX),
                  height: Math.max(20, node.height() * scaleY),
                });
              }}
            />
            {selected ? (
              <Transformer
                ref={trRef}
                rotateEnabled={false}
                boundBoxFunc={(oldBox, newBox) => {
                  if (newBox.width < 20 || newBox.height < 20) return oldBox;
                  return newBox;
                }}
              />
            ) : null}
          </Layer>
        </Stage>
      </div>
      <pre
        style={{
          marginTop: 16,
          padding: 12,
          background: "#1E293B",
          color: "#94A3B8",
          fontSize: 12,
          fontFamily: "JetBrains Mono, monospace",
          width: 400,
          borderRadius: 4,
        }}
      >
        {JSON.stringify(rect, null, 2)}
      </pre>
    </div>
  );
}
