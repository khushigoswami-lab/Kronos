"use client";

import { useState } from "react";
import {
  Type,
  Square,
  Circle,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown,
  ChevronsUp,
  ChevronsDown,
  Trash2,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Upload,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import type { UsePresentationReturn } from "../hooks/usePresentation";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import type { PresentationElement } from "@/lib/ppt/presentation";
import { UploadsPanel } from "./UploadsPanel";

export function PresentationRightRail({
  presentation,
  masterLayouts,
  chapterId,
  onInsertImage,
  collapsed = false,
  onToggleCollapse,
}: {
  presentation: UsePresentationReturn;
  masterLayouts: { id: string; name: string; document: MasterLayoutDocument }[];
  chapterId: string | null;
  onInsertImage: (url: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const [activeTab, setActiveTab] = useState<"edit" | "uploads">("edit");
  const activeSlide = presentation.activeSlide;
  const selectedId = presentation.selectionId;

  const selectedElement: PresentationElement | null =
    activeSlide?.elements.find((e) => e.id === selectedId) ?? null;

  if (activeTab === "uploads") {
    return (
      <aside
        className="editor-sidebar-rail flex flex-col border-l border-neutral-800 bg-neutral-900 text-white"
        style={{
          width: collapsed ? 0 : 320,
          minWidth: collapsed ? 0 : 320,
          overflow: "hidden",
          opacity: collapsed ? 0 : 1,
          pointerEvents: collapsed ? "none" : "auto",
        }}
      >
        <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
            Image Library
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("edit")}
              className="text-xs text-blue-400 hover:underline"
            >
              Back to Properties
            </button>
            {onToggleCollapse ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="text-neutral-400 hover:text-white"
              >
                <ChevronRight size={14} />
              </button>
            ) : null}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <UploadsPanel
            chapterId={chapterId}
            onPick={(assetId, url) => {
              if (selectedElement && selectedElement.type === "image") {
                presentation.updateElement(selectedElement.id, { assetId, url });
              } else {
                onInsertImage(url || assetId);
              }
              setActiveTab("edit");
            }}
          />
        </div>
      </aside>
    );
  }

  return (
    <aside
      className="editor-sidebar-rail flex flex-col border-l border-neutral-800 bg-neutral-900 text-white"
      style={{
        width: collapsed ? 0 : 320,
        minWidth: collapsed ? 0 : 320,
        overflow: "hidden",
        opacity: collapsed ? 0 : 1,
        pointerEvents: collapsed ? "none" : "auto",
      }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
          {selectedElement ? `${selectedElement.type.toUpperCase()} PROPERTIES` : "SLIDE PROPERTIES"}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("uploads")}
            className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
          >
            <Upload size={12} /> Uploads
          </button>
          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="text-neutral-400 hover:text-white"
            >
              <ChevronRight size={14} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {selectedElement ? (
          <ElementProperties
            element={selectedElement}
            presentation={presentation}
            onOpenUploads={() => setActiveTab("uploads")}
          />
        ) : (
          <SlideProperties
            presentation={presentation}
            masterLayouts={masterLayouts}
          />
        )}
      </div>
    </aside>
  );
}

function ElementProperties({
  element,
  presentation,
  onOpenUploads,
}: {
  element: PresentationElement;
  presentation: UsePresentationReturn;
  onOpenUploads: () => void;
}) {
  const el = element;

  return (
    <div className="space-y-5 text-xs">
      {/* Position & Size */}
      {"bbox" in el && el.bbox ? (
        <div className="space-y-2">
          <label className="text-[11px] font-semibold text-neutral-400">POSITION & SIZE (INCHES)</label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="text-neutral-400">X:</span>
              <input
                type="number"
                step="0.1"
                value={Number(el.bbox.x.toFixed(2))}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    bbox: { ...el.bbox, x: parseFloat(e.target.value) || 0 },
                  })
                }
                className="mt-1 w-full rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
              />
            </div>
            <div>
              <span className="text-neutral-400">Y:</span>
              <input
                type="number"
                step="0.1"
                value={Number(el.bbox.y.toFixed(2))}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    bbox: { ...el.bbox, y: parseFloat(e.target.value) || 0 },
                  })
                }
                className="mt-1 w-full rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
              />
            </div>
            <div>
              <span className="text-neutral-400">W:</span>
              <input
                type="number"
                step="0.1"
                value={Number(el.bbox.w.toFixed(2))}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    bbox: { ...el.bbox, w: Math.max(0.1, parseFloat(e.target.value) || 0.1) },
                  })
                }
                className="mt-1 w-full rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
              />
            </div>
            <div>
              <span className="text-neutral-400">H:</span>
              <input
                type="number"
                step="0.1"
                value={Number(el.bbox.h.toFixed(2))}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    bbox: { ...el.bbox, h: Math.max(0.1, parseFloat(e.target.value) || 0.1) },
                  })
                }
                className="mt-1 w-full rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Rotation */}
      {"rotation" in el ? (
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-neutral-400">ROTATION (DEGREES)</label>
          <input
            type="range"
            min="-180"
            max="180"
            value={el.rotation ?? 0}
            onChange={(e) =>
              presentation.updateElement(el.id, { rotation: parseInt(e.target.value) })
            }
            className="w-full"
          />
          <div className="text-right text-neutral-400">{el.rotation ?? 0}°</div>
        </div>
      ) : null}

      {/* Text Specific Properties */}
      {el.type === "text" ? (
        <div className="space-y-4 border-t border-neutral-800 pt-4">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-neutral-400">TEXT</label>
            <textarea
              rows={3}
              value={el.text}
              onChange={(e) => presentation.updateElement(el.id, { text: e.target.value })}
              className="w-full rounded border border-neutral-700 bg-neutral-800 p-2 text-white"
            />
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-semibold text-neutral-400">FONT FAMILY & SIZE</label>
            <div className="flex gap-2">
              <select
                value={el.font.family}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    font: { ...el.font, family: e.target.value },
                  })
                }
                className="flex-1 rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
              >
                <option value="Inter">Inter</option>
                <option value="Arial">Arial</option>
                <option value="Calibri">Calibri</option>
                <option value="Georgia">Georgia</option>
                <option value="Times New Roman">Times New Roman</option>
                <option value="Trebuchet MS">Trebuchet MS</option>
                <option value="Verdana">Verdana</option>
              </select>
              <input
                type="number"
                value={el.font.size}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    font: { ...el.font, size: parseInt(e.target.value) || 16 },
                  })
                }
                className="w-16 rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
              />
            </div>
          </div>

          {/* Formatting & Color */}
          <div className="space-y-2">
            <label className="text-[11px] font-semibold text-neutral-400">FORMATTING</label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  presentation.updateElement(el.id, {
                    font: { ...el.font, weight: el.font.weight >= 600 ? 400 : 700 },
                  })
                }
                className={`rounded p-1.5 ${
                  el.font.weight >= 600 ? "bg-blue-600 text-white" : "bg-neutral-800 text-neutral-400"
                }`}
              >
                <Bold size={14} />
              </button>
              <button
                type="button"
                onClick={() =>
                  presentation.updateElement(el.id, {
                    font: { ...el.font, italic: !el.font.italic },
                  })
                }
                className={`rounded p-1.5 ${
                  el.font.italic ? "bg-blue-600 text-white" : "bg-neutral-800 text-neutral-400"
                }`}
              >
                <Italic size={14} />
              </button>
              <button
                type="button"
                onClick={() =>
                  presentation.updateElement(el.id, {
                    font: { ...el.font, underline: !el.font.underline },
                  })
                }
                className={`rounded p-1.5 ${
                  el.font.underline ? "bg-blue-600 text-white" : "bg-neutral-800 text-neutral-400"
                }`}
              >
                <Underline size={14} />
              </button>

              <div className="ml-auto flex items-center gap-1">
                <span className="text-neutral-400">Color:</span>
                <input
                  type="color"
                  value={el.font.color}
                  onChange={(e) =>
                    presentation.updateElement(el.id, {
                      font: { ...el.font, color: e.target.value },
                    })
                  }
                  className="h-6 w-6 cursor-pointer border-0 bg-transparent"
                />
              </div>
            </div>
          </div>

          {/* Alignment */}
          <div className="space-y-2">
            <label className="text-[11px] font-semibold text-neutral-400">ALIGNMENT</label>
            <div className="flex gap-1">
              {(["left", "center", "right"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => presentation.updateElement(el.id, { align: a })}
                  className={`flex-1 rounded p-1.5 text-center ${
                    el.align === a ? "bg-blue-600 text-white" : "bg-neutral-800 text-neutral-400"
                  }`}
                >
                  {a === "left" && <AlignLeft size={14} className="mx-auto" />}
                  {a === "center" && <AlignCenter size={14} className="mx-auto" />}
                  {a === "right" && <AlignRight size={14} className="mx-auto" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Shape Properties (Fill & Stroke) */}
      {"fill" in el && el.fill ? (
        <div className="space-y-3 border-t border-neutral-800 pt-4">
          <label className="text-[11px] font-semibold text-neutral-400">FILL & STROKE</label>
          <div className="flex items-center justify-between">
            <span className="text-neutral-400">Fill Color:</span>
            <input
              type="color"
              value={el.fill.type === "solid" ? el.fill.color : el.fill.from}
              onChange={(e) =>
                presentation.updateElement(el.id, {
                  fill: { type: "solid", color: e.target.value },
                })
              }
              className="h-6 w-6 cursor-pointer border-0 bg-transparent"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-neutral-400">Stroke Color:</span>
            <input
              type="color"
              value={el.stroke?.color ?? "#000000"}
              onChange={(e) =>
                presentation.updateElement(el.id, {
                  stroke: { color: e.target.value, width: el.stroke?.width ?? 2 },
                })
              }
              className="h-6 w-6 cursor-pointer border-0 bg-transparent"
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-neutral-400">Stroke Width (pt):</span>
            <input
              type="number"
              min="0"
              max="20"
              value={el.stroke?.width ?? 0}
              onChange={(e) =>
                presentation.updateElement(el.id, {
                  stroke: {
                    color: el.stroke?.color ?? "#000000",
                    width: parseInt(e.target.value) || 0,
                  },
                })
              }
              className="w-16 rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
            />
          </div>
        </div>
      ) : null}

      {/* Image Replace */}
      {el.type === "image" ? (
        <div className="border-t border-neutral-800 pt-4">
          <button
            type="button"
            onClick={onOpenUploads}
            className="w-full rounded bg-neutral-800 py-1.5 text-xs text-blue-400 hover:bg-neutral-700"
          >
            Replace Image...
          </button>
        </div>
      ) : null}

      {/* Z-Order Layering Controls */}
      <div className="space-y-2 border-t border-neutral-800 pt-4">
        <label className="text-[11px] font-semibold text-neutral-400">LAYERING (Z-ORDER)</label>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => presentation.bringForward(el.id)}
            className="flex items-center justify-center gap-1 rounded bg-neutral-800 py-1 text-neutral-300 hover:bg-neutral-700"
          >
            <ArrowUp size={12} /> Bring Forward
          </button>
          <button
            type="button"
            onClick={() => presentation.sendBackward(el.id)}
            className="flex items-center justify-center gap-1 rounded bg-neutral-800 py-1 text-neutral-300 hover:bg-neutral-700"
          >
            <ArrowDown size={12} /> Send Backward
          </button>
          <button
            type="button"
            onClick={() => presentation.bringToFront(el.id)}
            className="flex items-center justify-center gap-1 rounded bg-neutral-800 py-1 text-neutral-300 hover:bg-neutral-700"
          >
            <ChevronsUp size={12} /> Bring to Front
          </button>
          <button
            type="button"
            onClick={() => presentation.sendToBack(el.id)}
            className="flex items-center justify-center gap-1 rounded bg-neutral-800 py-1 text-neutral-300 hover:bg-neutral-700"
          >
            <ChevronsDown size={12} /> Send to Back
          </button>
        </div>
      </div>

      {/* Delete Element Action */}
      <div className="border-t border-neutral-800 pt-4">
        <button
          type="button"
          onClick={() => presentation.removeElement(el.id)}
          className="flex w-full items-center justify-center gap-1.5 rounded bg-red-950/40 py-1.5 text-xs text-red-400 hover:bg-red-900/60"
        >
          <Trash2 size={13} /> Delete Element
        </button>
      </div>
    </div>
  );
}

function SlideProperties({
  presentation,
  masterLayouts,
}: {
  presentation: UsePresentationReturn;
  masterLayouts: { id: string; name: string; document: MasterLayoutDocument }[];
}) {
  const activeSlide = presentation.activeSlide;
  if (!activeSlide) return null;

  const bg = activeSlide.background ?? { type: "color", value: "#FFFFFF" };

  return (
    <div className="space-y-5 text-xs">
      <div className="space-y-1">
        <label className="text-[11px] font-semibold text-neutral-400">SLIDE TITLE</label>
        <input
          type="text"
          value={activeSlide.title ?? ""}
          onChange={(e) =>
            presentation.reorderSlides(
              presentation.activeSlideIndex,
              presentation.activeSlideIndex
            ) // trigger slide update
          }
          className="w-full rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
        />
      </div>

      {/* Master Layout Assignment */}
      <div className="space-y-2 border-t border-neutral-800 pt-4">
        <label className="text-[11px] font-semibold text-neutral-400">MASTER LAYOUT</label>
        <select
          value={activeSlide.masterLayoutId ?? ""}
          onChange={(e) =>
            presentation.setSlideLayout(
              presentation.activeSlideIndex,
              e.target.value || null
            )
          }
          className="w-full rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-white"
        >
          <option value="">(Blank Layout — No Chrome)</option>
          {masterLayouts.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      {/* Background Color */}
      <div className="space-y-2 border-t border-neutral-800 pt-4">
        <label className="text-[11px] font-semibold text-neutral-400">SLIDE BACKGROUND</label>
        <div className="flex items-center justify-between">
          <span className="text-neutral-400">Background Color:</span>
          <input
            type="color"
            value={bg.type === "color" ? bg.value : "#FFFFFF"}
            onChange={(e) =>
              presentation.setSlideBackground({ type: "color", value: e.target.value })
            }
            className="h-6 w-6 cursor-pointer border-0 bg-transparent"
          />
        </div>
      </div>
    </div>
  );
}
