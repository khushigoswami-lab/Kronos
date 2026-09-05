"use client";

import { useState } from "react";
import {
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
        className="editor-sidebar-rail flex flex-col"
        style={{
          width: collapsed ? 0 : 320,
          minWidth: collapsed ? 0 : 320,
          overflow: "hidden",
          opacity: collapsed ? 0 : 1,
          pointerEvents: collapsed ? "none" : "auto",
          background: "var(--panel)",
          color: "var(--text-primary)",
          borderLeft: "1px solid var(--border)",
        }}
      >
        <div className="flex items-center justify-between px-4 py-2" style={{ borderBottom: "1px solid var(--border)" }}>
          <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Image Library
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("edit")}
              className="text-xs text-blue-500 hover:underline"
            >
              Back to Properties
            </button>
            {onToggleCollapse ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                style={{ color: "var(--text-secondary)" }}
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
      className="editor-sidebar-rail flex flex-col"
      style={{
        width: collapsed ? 0 : 320,
        minWidth: collapsed ? 0 : 320,
        overflow: "hidden",
        opacity: collapsed ? 0 : 1,
        pointerEvents: collapsed ? "none" : "auto",
        background: "var(--panel)",
        color: "var(--text-primary)",
        borderLeft: "1px solid var(--border)",
      }}
    >
      {/* Top Header */}
      <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
        <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
          {selectedElement ? `${selectedElement.type.toUpperCase()} PROPERTIES` : "SLIDE PROPERTIES"}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("uploads")}
            className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-600 font-medium"
          >
            <Upload size={12} /> Uploads
          </button>
          {onToggleCollapse ? (
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              style={{ color: "var(--text-secondary)" }}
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
          <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>POSITION & SIZE (INCHES)</label>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span style={{ color: "var(--text-secondary)" }}>X:</span>
              <input
                type="number"
                step="0.1"
                value={Number(el.bbox.x.toFixed(2))}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    bbox: { ...el.bbox, x: parseFloat(e.target.value) || 0 },
                  })
                }
                className="mt-1 w-full rounded px-2 py-1"
                style={{
                  border: "1px solid var(--border)",
                  background: "var(--raised)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
            <div>
              <span style={{ color: "var(--text-secondary)" }}>Y:</span>
              <input
                type="number"
                step="0.1"
                value={Number(el.bbox.y.toFixed(2))}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    bbox: { ...el.bbox, y: parseFloat(e.target.value) || 0 },
                  })
                }
                className="mt-1 w-full rounded px-2 py-1"
                style={{
                  border: "1px solid var(--border)",
                  background: "var(--raised)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
            <div>
              <span style={{ color: "var(--text-secondary)" }}>W:</span>
              <input
                type="number"
                step="0.1"
                value={Number(el.bbox.w.toFixed(2))}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    bbox: { ...el.bbox, w: Math.max(0.1, parseFloat(e.target.value) || 0.1) },
                  })
                }
                className="mt-1 w-full rounded px-2 py-1"
                style={{
                  border: "1px solid var(--border)",
                  background: "var(--raised)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
            <div>
              <span style={{ color: "var(--text-secondary)" }}>H:</span>
              <input
                type="number"
                step="0.1"
                value={Number(el.bbox.h.toFixed(2))}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    bbox: { ...el.bbox, h: Math.max(0.1, parseFloat(e.target.value) || 0.1) },
                  })
                }
                className="mt-1 w-full rounded px-2 py-1"
                style={{
                  border: "1px solid var(--border)",
                  background: "var(--raised)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Rotation */}
      {"rotation" in el ? (
        <div className="space-y-1">
          <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>ROTATION (DEGREES)</label>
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
          <div className="text-right" style={{ color: "var(--text-secondary)" }}>{el.rotation ?? 0}°</div>
        </div>
      ) : null}

      {/* Text Specific Properties */}
      {el.type === "text" ? (
        <div className="space-y-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>TEXT</label>
            <textarea
              rows={3}
              value={el.text}
              onChange={(e) => presentation.updateElement(el.id, { text: e.target.value })}
              className="w-full rounded p-2"
              style={{
                border: "1px solid var(--border)",
                background: "var(--raised)",
                color: "var(--text-primary)",
              }}
            />
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>FONT FAMILY & SIZE</label>
            <div className="flex gap-2">
              <select
                value={el.font.family}
                onChange={(e) =>
                  presentation.updateElement(el.id, {
                    font: { ...el.font, family: e.target.value },
                  })
                }
                className="flex-1 rounded px-2 py-1"
                style={{
                  border: "1px solid var(--border)",
                  background: "var(--raised)",
                  color: "var(--text-primary)",
                }}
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
                className="w-16 rounded px-2 py-1"
                style={{
                  border: "1px solid var(--border)",
                  background: "var(--raised)",
                  color: "var(--text-primary)",
                }}
              />
            </div>
          </div>

          {/* Formatting & Color */}
          <div className="space-y-2">
            <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>FORMATTING</label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  presentation.updateElement(el.id, {
                    font: { ...el.font, weight: el.font.weight >= 600 ? 400 : 700 },
                  })
                }
                className={`rounded p-1.5 ${
                  el.font.weight >= 600 ? "bg-blue-600 text-white" : ""
                }`}
                style={el.font.weight < 600 ? { background: "var(--raised)", color: "var(--text-secondary)" } : {}}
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
                  el.font.italic ? "bg-blue-600 text-white" : ""
                }`}
                style={!el.font.italic ? { background: "var(--raised)", color: "var(--text-secondary)" } : {}}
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
                  el.font.underline ? "bg-blue-600 text-white" : ""
                }`}
                style={!el.font.underline ? { background: "var(--raised)", color: "var(--text-secondary)" } : {}}
              >
                <Underline size={14} />
              </button>

              <div className="ml-auto flex items-center gap-1">
                <span style={{ color: "var(--text-secondary)" }}>Color:</span>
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
            <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>ALIGNMENT</label>
            <div className="flex gap-1">
              {(["left", "center", "right"] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => presentation.updateElement(el.id, { align: a })}
                  className={`flex-1 rounded p-1.5 text-center ${
                    el.align === a ? "bg-blue-600 text-white" : ""
                  }`}
                  style={el.align !== a ? { background: "var(--raised)", color: "var(--text-secondary)" } : {}}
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
        <div className="space-y-3 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
          <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>FILL & STROKE</label>
          <div className="flex items-center justify-between">
            <span style={{ color: "var(--text-secondary)" }}>Fill Color:</span>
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
            <span style={{ color: "var(--text-secondary)" }}>Stroke Color:</span>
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
            <span style={{ color: "var(--text-secondary)" }}>Stroke Width (pt):</span>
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
              className="w-16 rounded px-2 py-1"
              style={{
                border: "1px solid var(--border)",
                background: "var(--raised)",
                color: "var(--text-primary)",
              }}
            />
          </div>
        </div>
      ) : null}

      {/* Image Replace */}
      {el.type === "image" ? (
        <div className="pt-4" style={{ borderTop: "1px solid var(--border)" }}>
          <button
            type="button"
            onClick={onOpenUploads}
            className="w-full rounded py-1.5 text-xs text-blue-500 hover:bg-blue-500/10 font-medium"
            style={{
              border: "1px solid var(--border)",
              background: "var(--raised)",
            }}
          >
            Replace Image...
          </button>
        </div>
      ) : null}

      {/* Table Properties */}
      {el.type === "table" ? (
        <div className="space-y-3 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
          <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>TABLE PROPERTIES</label>
          <div className="flex items-center justify-between">
            <span style={{ color: "var(--text-secondary)" }}>Rows:</span>
            <span className="font-mono text-xs" style={{ color: "var(--text-primary)" }}>{el.rows || el.cells.length}</span>
          </div>
          <div className="flex items-center justify-between">
            <span style={{ color: "var(--text-secondary)" }}>Columns:</span>
            <span className="font-mono text-xs" style={{ color: "var(--text-primary)" }}>{el.cols || (el.cells[0]?.length ?? 0)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span style={{ color: "var(--text-secondary)" }}>Border Color:</span>
            <input
              type="color"
              value={el.borderColor || "#CBD5E1"}
              onChange={(e) => presentation.updateElement(el.id, { borderColor: e.target.value })}
              className="h-6 w-6 cursor-pointer border-0 bg-transparent"
            />
          </div>
        </div>
      ) : null}

      {/* Media Properties */}
      {el.type === "media" ? (
        <div className="space-y-3 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
          <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>MEDIA & COUNTDOWN TIMER</label>
          <div className="space-y-1">
            <span style={{ color: "var(--text-secondary)" }}>Timer / Video Preset:</span>
            <select
              value={el.assetId || ""}
              onChange={(e) => {
                const val = e.target.value;
                const dur = val.includes("15s") ? 15 : val.includes("30s") ? 30 : 60;
                presentation.updateElement(el.id, { assetId: val, durationSeconds: dur });
              }}
              className="w-full rounded px-2 py-1.5 text-xs"
              style={{
                border: "1px solid var(--border)",
                background: "var(--raised)",
                color: "var(--text-primary)",
              }}
            >
              <option value="countdown_30s_240px_silent.mp4">30s Countdown Timer (Weekly Presentation)</option>
              <option value="countdown_15s_240px_silent.mp4">15s Countdown Timer (Referrals)</option>
              <option value="bni_anthem.mp4">BNI Anthem</option>
              <option value="custom">Custom Media File</option>
            </select>
          </div>
          <div className="flex items-center justify-between">
            <span style={{ color: "var(--text-secondary)" }}>Duration (Seconds):</span>
            <input
              type="number"
              min="1"
              max="600"
              value={el.durationSeconds || 30}
              onChange={(e) => presentation.updateElement(el.id, { durationSeconds: parseInt(e.target.value) || 30 })}
              className="w-16 rounded px-2 py-1"
              style={{
                border: "1px solid var(--border)",
                background: "var(--raised)",
                color: "var(--text-primary)",
              }}
            />
          </div>
          <div className="flex items-center justify-between">
            <span style={{ color: "var(--text-secondary)" }}>Auto Play:</span>
            <input
              type="checkbox"
              checked={el.autoPlay ?? true}
              onChange={(e) => presentation.updateElement(el.id, { autoPlay: e.target.checked })}
              className="rounded"
            />
          </div>
        </div>
      ) : null}

      {/* Z-Order Layering Controls */}
      <div className="space-y-2 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
        <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>LAYERING (Z-ORDER)</label>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => presentation.bringForward(el.id)}
            className="flex items-center justify-center gap-1 rounded py-1 text-xs"
            style={{
              border: "1px solid var(--border)",
              background: "var(--raised)",
              color: "var(--text-primary)",
            }}
          >
            <ArrowUp size={12} /> Bring Forward
          </button>
          <button
            type="button"
            onClick={() => presentation.sendBackward(el.id)}
            className="flex items-center justify-center gap-1 rounded py-1 text-xs"
            style={{
              border: "1px solid var(--border)",
              background: "var(--raised)",
              color: "var(--text-primary)",
            }}
          >
            <ArrowDown size={12} /> Send Backward
          </button>
          <button
            type="button"
            onClick={() => presentation.bringToFront(el.id)}
            className="flex items-center justify-center gap-1 rounded py-1 text-xs"
            style={{
              border: "1px solid var(--border)",
              background: "var(--raised)",
              color: "var(--text-primary)",
            }}
          >
            <ChevronsUp size={12} /> Bring to Front
          </button>
          <button
            type="button"
            onClick={() => presentation.sendToBack(el.id)}
            className="flex items-center justify-center gap-1 rounded py-1 text-xs"
            style={{
              border: "1px solid var(--border)",
              background: "var(--raised)",
              color: "var(--text-primary)",
            }}
          >
            <ChevronsDown size={12} /> Send to Back
          </button>
        </div>
      </div>

      {/* Delete Element Action */}
      <div className="pt-4" style={{ borderTop: "1px solid var(--border)" }}>
        <button
          type="button"
          onClick={() => presentation.removeElement(el.id)}
          className="flex w-full items-center justify-center gap-1.5 rounded py-1.5 text-xs text-red-500 hover:bg-red-500/10 transition-colors"
          style={{
            border: "1px solid rgba(239, 68, 68, 0.2)",
            background: "rgba(239, 68, 68, 0.05)",
          }}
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
        <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>SLIDE TITLE</label>
        <input
          type="text"
          value={activeSlide.title ?? ""}
          onChange={(e) =>
            presentation.updateSlide(presentation.activeSlideIndex, {
              title: e.target.value,
            })
          }
          className="w-full rounded px-2 py-1"
          style={{
            border: "1px solid var(--border)",
            background: "var(--raised)",
            color: "var(--text-primary)",
          }}
        />
      </div>

      {/* Master Layout Assignment */}
      <div className="space-y-2 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
        <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>MASTER LAYOUT</label>
        <select
          value={activeSlide.masterLayoutId ?? ""}
          onChange={(e) =>
            presentation.setSlideLayout(
              presentation.activeSlideIndex,
              e.target.value || null
            )
          }
          className="w-full rounded px-2 py-1"
          style={{
            border: "1px solid var(--border)",
            background: "var(--raised)",
            color: "var(--text-primary)",
          }}
        >
          <option value="">Default Chapter Layout (Inherited)</option>
          <option value="__blank__">(Blank Layout — No Chrome)</option>
          {masterLayouts.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      </div>

      {/* Background Color */}
      <div className="space-y-2 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
        <label className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>SLIDE BACKGROUND</label>
        <div className="flex items-center justify-between">
          <span style={{ color: "var(--text-secondary)" }}>Background Color:</span>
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
