"use client";

import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { resolveSlideBackground, type SlideBackgroundTheme } from "@/lib/ppt/resolve-slide-background";
import { resolveAssetUrl } from "../lib/seed-assets";

// Compact SVG preview of a MasterLayoutDocument — used in the LeftRail
// library list so admins can scan all layouts at a glance, PPT slide-master
// style. Each thumbnail shows the actual chrome shapes + slot regions in
// proportional positions; clicking switches the editor's active layout.
//
// Cheap: no Konva, no offscreen render. Just SVG primitives proportional
// to slide dimensions (13.333 × 7.5 in). 16:9 aspect locked.

const SLIDE_W = 13.333;
const SLIDE_H = 7.5;

export function LayoutThumbnail({
  doc,
  width = 200,
  active,
  chapterTheme,
}: {
  doc: MasterLayoutDocument;
  width?: number;
  active?: boolean;
  chapterTheme?: SlideBackgroundTheme;
}) {
  const height = (width * SLIDE_H) / SLIDE_W;
  const sx = width / SLIDE_W;
  const sy = height / SLIDE_H;
  const background = resolveSlideBackground(doc.background, chapterTheme);

  const bgFill = background.type === "color" ? background.value : "#FFFFFF";
  const bgImageUrl =
    background.type === "image" && background.assetId
      ? resolveAssetUrl(background.assetId)
      : null;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="Layout preview"
      style={{
        display: "block",
        background: bgFill,
        border: active ? "2px solid var(--selection)" : "1px solid var(--border)",
        borderRadius: 3,
        boxShadow: active
          ? "0 0 0 1px var(--selection)"
          : "0 1px 2px rgba(0, 0, 0, 0.1)",
      }}
    >
      {bgImageUrl ? (
        <image
          href={bgImageUrl}
          x={0}
          y={0}
          width={width}
          height={height}
          preserveAspectRatio="xMidYMid slice"
        />
      ) : null}
      {/* Static elements in z-order */}
      {doc.elements.map((el) => {
        switch (el.type) {
          case "rect":
            return (
              <rect
                key={el.id}
                x={el.bbox.x * sx}
                y={el.bbox.y * sy}
                width={el.bbox.w * sx}
                height={el.bbox.h * sy}
                fill={el.fill.type === "solid" ? el.fill.color : el.fill.from}
                stroke={el.stroke?.color}
                strokeWidth={el.stroke ? Math.max(0.5, el.stroke.width * sx) : 0}
                rx={el.cornerRadius ? Math.min(8, el.cornerRadius * sx) : 0}
                opacity={el.opacity ?? 1}
              />
            );
          case "ellipse":
            return (
              <ellipse
                key={el.id}
                cx={(el.bbox.x + el.bbox.w / 2) * sx}
                cy={(el.bbox.y + el.bbox.h / 2) * sy}
                rx={(el.bbox.w / 2) * sx}
                ry={(el.bbox.h / 2) * sy}
                fill={el.fill.type === "solid" ? el.fill.color : el.fill.from}
              />
            );
          case "text":
            return (
              <text
                key={el.id}
                x={(el.bbox.x + el.bbox.w / 2) * sx}
                y={(el.bbox.y + el.bbox.h * 0.65) * sy}
                fontSize={Math.max(4, el.font.size * 0.18)}
                fontFamily={el.font.family}
                fill={el.font.color}
                fontWeight={el.font.weight}
                textAnchor="middle"
              >
                {el.text}
              </text>
            );
          case "line":
            return (
              <line
                key={el.id}
                x1={el.from.x * sx}
                y1={el.from.y * sy}
                x2={el.to.x * sx}
                y2={el.to.y * sy}
                stroke={el.stroke.color}
                strokeWidth={Math.max(0.5, el.stroke.width * 0.4)}
              />
            );
          case "image": {
            const url = resolveAssetUrl(el.assetId);
            if (url) {
              return (
                <image
                  key={el.id}
                  href={url}
                  x={el.bbox.x * sx}
                  y={el.bbox.y * sy}
                  width={el.bbox.w * sx}
                  height={el.bbox.h * sy}
                  opacity={el.opacity ?? 1}
                  preserveAspectRatio="none"
                />
              );
            }
            return (
              <rect
                key={el.id}
                x={el.bbox.x * sx}
                y={el.bbox.y * sy}
                width={el.bbox.w * sx}
                height={el.bbox.h * sy}
                fill="rgba(148,163,184,0.15)"
                stroke="rgba(148,163,184,0.5)"
                strokeWidth={0.5}
                strokeDasharray="3 2"
              />
            );
          }
          default:
            return null;
        }
      })}

      {/* Slot outlines (drawn after elements so they appear on top) */}
      {doc.slots.map((slot) => (
        <rect
          key={slot.id}
          x={slot.bbox.x * sx}
          y={slot.bbox.y * sy}
          width={slot.bbox.w * sx}
          height={slot.bbox.h * sy}
          fill="none"
          stroke="var(--slot-accent)"
          strokeWidth={1}
          strokeDasharray="3 2"
          opacity={0.85}
        />
      ))}
    </svg>
  );
}
