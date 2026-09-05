"use client";

import { useState } from "react";
import {
  Plus,
  Copy,
  Trash2,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  Layout,
  Presentation,
} from "lucide-react";
import type { UsePresentationReturn } from "../hooks/usePresentation";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

export function PresentationLeftRail({
  presentation,
  masterLayouts,
  collapsed = false,
  onToggleCollapse,
}: {
  presentation: UsePresentationReturn;
  masterLayouts: { id: string; name: string; document: MasterLayoutDocument }[];
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const [showNewPresModal, setShowNewPresModal] = useState(false);
  const [newPresName, setNewPresName] = useState("");

  const activePres = presentation.activePresentation;
  const slides = activePres?.slides || [];

  const handleCreatePres = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresName.trim()) return;
    await presentation.createPresentation(newPresName.trim());
    setNewPresName("");
    setShowNewPresModal(false);
  };

  return (
    <aside
      className="editor-sidebar-rail flex flex-col"
      style={{
        width: collapsed ? 0 : 288,
        minWidth: collapsed ? 0 : 288,
        overflow: "hidden",
        opacity: collapsed ? 0 : 1,
        pointerEvents: collapsed ? "none" : "auto",
        background: "var(--panel)",
        color: "var(--text-primary)",
        borderRight: "1px solid var(--border)",
      }}
    >
      {/* Presentation Header & Switcher */}
      <div style={{ borderBottom: "1px solid var(--border)", padding: 12 }}>
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            <Presentation size={14} className="text-blue-500" />
            Presentation Deck
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowNewPresModal(true)}
              className="flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-500 shadow-xs"
            >
              <Plus size={12} />
              New
            </button>
            {onToggleCollapse ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
                className="flex h-6 w-6 items-center justify-center rounded"
                style={{
                  border: "1px solid var(--border)",
                  background: "var(--raised)",
                  color: "var(--text-secondary)",
                }}
              >
                <ChevronLeft size={13} />
              </button>
            ) : null}
          </div>
        </div>

        {/* Presentation Selector */}
        {presentation.presentations.length > 0 ? (
          <select
            value={activePres?.id || ""}
            onChange={(e) => presentation.selectPresentation(e.target.value)}
            className="w-full rounded px-2 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
            style={{
              border: "1px solid var(--border)",
              background: "var(--raised)",
              color: "var(--text-primary)",
            }}
          >
            {presentation.presentations.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p._count?.slides ?? 1} slides)
              </option>
            ))}
          </select>
        ) : (
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>No saved presentations</div>
        )}
      </div>

      {/* Slide Thumbnails List */}
      <div className="flex-1 overflow-y-auto p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
            Slides ({slides.length})
          </span>
          <button
            type="button"
            onClick={() => presentation.addSlide()}
            className="flex items-center gap-1 text-xs text-blue-500 hover:text-blue-600 font-medium"
          >
            <Plus size={13} /> Add Slide
          </button>
        </div>

        <div className="space-y-2">
          {slides.map((slide, index) => {
            const isSelected = presentation.activeSlideIndex === index;

            return (
              <div
                key={slide.id || index}
                onClick={() => presentation.selectSlide(index)}
                className="group relative flex flex-col rounded-lg p-2.5 transition-all cursor-pointer"
                style={{
                  border: isSelected ? "1px solid #3B82F6" : "1px solid var(--border)",
                  background: isSelected ? "rgba(59, 130, 246, 0.08)" : "var(--raised)",
                  boxShadow: isSelected ? "0 0 0 1px #3B82F6" : "none",
                }}
              >
                {/* Slide Number & Title Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${
                        isSelected ? "bg-blue-600 text-white" : ""
                      }`}
                      style={!isSelected ? { background: "var(--panel-alt)", color: "var(--text-secondary)" } : {}}
                    >
                      {index + 1}
                    </span>
                    <span className="truncate text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                      {slide.title || `Slide ${index + 1}`}
                    </span>
                  </div>

                  {/* Actions (Reorder, Duplicate, Delete) */}
                  <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      title="Move Up"
                      disabled={index === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        presentation.reorderSlides(index, index - 1);
                      }}
                      className="p-1 hover:text-foreground disabled:opacity-30"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <ChevronUp size={12} />
                    </button>
                    <button
                      type="button"
                      title="Move Down"
                      disabled={index === slides.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        presentation.reorderSlides(index, index + 1);
                      }}
                      className="p-1 hover:text-foreground disabled:opacity-30"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <ChevronDown size={12} />
                    </button>
                    <button
                      type="button"
                      title="Duplicate"
                      onClick={(e) => {
                        e.stopPropagation();
                        presentation.duplicateSlide(index);
                      }}
                      className="p-1 hover:text-blue-500"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      disabled={slides.length <= 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        presentation.deleteSlide(index);
                      }}
                      className="p-1 hover:text-red-500 disabled:opacity-30"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Master Layout Assignment Dropdown */}
                <div className="mt-2 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 text-[11px]" style={{ color: "var(--text-secondary)" }}>
                    <Layout size={10} />
                    <span>Layout:</span>
                  </div>
                  <select
                    value={slide.masterLayoutId || ""}
                    onChange={(e) => {
                      e.stopPropagation();
                      presentation.setSlideLayout(index, e.target.value || null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="max-w-[140px] truncate rounded px-1.5 py-0.5 text-[11px] focus:outline-none"
                    style={{
                      border: "1px solid var(--border)",
                      background: "var(--panel)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="">Default Chapter Layout (Inherited)</option>
                    <option value="__blank__">(Blank — No Chrome)</option>
                    {masterLayouts.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Elements Summary Badge */}
                <div className="mt-1 text-[10px]" style={{ color: "var(--text-muted)" }}>
                  {slide.elements.length} custom element{slide.elements.length === 1 ? "" : "s"}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Slide Bottom Action */}
        <button
          type="button"
          onClick={() => presentation.addSlide()}
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors"
          style={{
            border: "1px dashed var(--border)",
            color: "var(--text-secondary)",
            background: "transparent",
          }}
        >
          <Plus size={14} /> Add New Slide
        </button>
      </div>

      {/* Create New Presentation Modal */}
      {showNewPresModal ? (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <form
            onSubmit={handleCreatePres}
            className="w-80 rounded-xl p-4 shadow-2xl"
            style={{
              background: "var(--panel)",
              border: "1px solid var(--border)",
              color: "var(--text-primary)",
            }}
          >
            <h3 className="mb-2 text-sm font-bold">New Presentation</h3>
            <input
              type="text"
              placeholder="Presentation Name..."
              value={newPresName}
              onChange={(e) => setNewPresName(e.target.value)}
              className="mb-4 w-full rounded px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
              style={{
                border: "1px solid var(--border)",
                background: "var(--raised)",
                color: "var(--text-primary)",
              }}
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewPresModal(false)}
                className="rounded px-3 py-1 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-500 shadow-xs"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </aside>
  );
}
