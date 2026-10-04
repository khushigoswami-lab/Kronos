"use client";

import React from "react";
import type { MasterLayoutDocument, LayoutSlot } from "@/lib/ppt/master-layout";
import { SLIDE_W_INCHES, SLIDE_H_INCHES } from "@/lib/ppt/master-layout";
import { createManagedLayoutDocument } from "@/lib/ppt/managed-layout-catalog";

export interface ManagedLayoutThumbnailProps {
  document?: MasterLayoutDocument | null;
  catalogId?: string;
  className?: string;
}

export function ManagedLayoutThumbnail({
  document,
  catalogId,
  className,
}: ManagedLayoutThumbnailProps) {
  let doc = document ?? null;
  if (!doc && catalogId) {
    try {
      doc = createManagedLayoutDocument(catalogId);
    } catch {
      doc = null;
    }
  }

  if (!doc) {
    return (
      <svg
        viewBox={`0 0 ${SLIDE_W_INCHES} ${SLIDE_H_INCHES}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-hidden="true"
        className={className}
        style={{
          width: "100%",
          height: "100%",
          display: "block",
          background: "#FFFFFF",
        }}
      />
    );
  }

  const bgFill = doc.background?.type === "color" ? doc.background.value : "#FFFFFF";

  return (
    <svg
      viewBox={`0 0 ${SLIDE_W_INCHES} ${SLIDE_H_INCHES}`}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-hidden="true"
      className={className}
      style={{
        width: "100%",
        height: "100%",
        display: "block",
        background: bgFill,
      }}
    >
      {/* Slide background */}
      <rect width={SLIDE_W_INCHES} height={SLIDE_H_INCHES} fill={bgFill} />

      {/* Static chrome elements (white/red meeting deck accent) */}
      {doc.elements.map((el) => {
        if (el.type === "rect") {
          const fill = el.fill?.type === "solid" ? el.fill.color : "#CF2030";
          return (
            <rect
              key={el.id}
              x={el.bbox.x}
              y={el.bbox.y}
              width={el.bbox.w}
              height={el.bbox.h}
              fill={fill}
              rx={el.cornerRadius ?? 0}
            />
          );
        }
        return null;
      })}

      {/* Slots derived from document bboxes */}
      {doc.slots.map((slot) => renderSlot(slot, doc!))}
    </svg>
  );
}

function renderSlot(slot: LayoutSlot, doc: MasterLayoutDocument) {
  const isVideo = slot.name === "video_path" || (slot.kind === "photo_grid" && slot.mediaType === "video");
  const isMedia =
    isVideo ||
    slot.name === "image" ||
    slot.name === "image_path" ||
    slot.name === "photo" ||
    slot.name === "photos" ||
    slot.name === "member_intro_media" ||
    slot.kind === "photo_grid";
  const isTitle = slot.name === "title" || slot.name === "chapter_name";
  const isFullSlide =
    doc.meta?.managedLayout?.chromeMode === "none" ||
    (slot.bbox.w >= SLIDE_W_INCHES - 0.2 && slot.bbox.h >= SLIDE_H_INCHES - 0.2);

  if (isFullSlide) {
    return (
      <g key={slot.id ?? slot.name}>
        <rect
          x={slot.bbox.x}
          y={slot.bbox.y}
          width={slot.bbox.w}
          height={slot.bbox.h}
          fill="#000000"
        />
        {isVideo && (
          <polygon
            points="6.0,3.15 6.0,4.35 7.4,3.75"
            fill="rgba(255, 255, 255, 0.7)"
          />
        )}
      </g>
    );
  }

  if (isMedia) {
    const cx = slot.bbox.x + slot.bbox.w / 2;
    const cy = slot.bbox.y + slot.bbox.h / 2;
    const iconSize = Math.min(slot.bbox.w * 0.2, slot.bbox.h * 0.2, 0.4);
    return (
      <g key={slot.id ?? slot.name}>
        <rect
          x={slot.bbox.x}
          y={slot.bbox.y}
          width={slot.bbox.w}
          height={slot.bbox.h}
          fill="rgba(56, 189, 248, 0.1)"
          stroke="#38bdf8"
          strokeWidth={0.04}
          strokeDasharray="0.12 0.08"
          rx={0.06}
        />
        {isVideo ? (
          <polygon
            points={`${cx - iconSize * 0.6},${cy - iconSize * 0.8} ${cx - iconSize * 0.6},${cy + iconSize * 0.8} ${cx + iconSize * 0.8},${cy}`}
            fill="#38bdf8"
            opacity={0.8}
          />
        ) : (
          <circle cx={cx} cy={cy} r={iconSize * 0.5} fill="#38bdf8" opacity={0.6} />
        )}
      </g>
    );
  }

  if (isTitle) {
    return (
      <rect
        key={slot.id ?? slot.name}
        x={slot.bbox.x}
        y={slot.bbox.y}
        width={slot.bbox.w}
        height={slot.bbox.h}
        fill="#e2e8f0"
        rx={0.06}
      />
    );
  }

  return (
    <rect
      key={slot.id ?? slot.name}
      x={slot.bbox.x}
      y={slot.bbox.y}
      width={slot.bbox.w}
      height={slot.bbox.h}
      fill="#f1f5f9"
      stroke="#cbd5e1"
      strokeWidth={0.03}
      rx={0.04}
    />
  );
}
