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
  FolderOpen,
  Sparkles,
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
      className="editor-sidebar-rail flex flex-col border-r border-neutral-800 bg-neutral-900 text-white"
      style={{
        width: collapsed ? 0 : 288,
        minWidth: collapsed ? 0 : 288,
        overflow: "hidden",
        opacity: collapsed ? 0 : 1,
        pointerEvents: collapsed ? "none" : "auto",
      }}
    >
      {/* Presentation Header & Switcher */}
      <div className="border-b border-neutral-800 p-3">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-neutral-400">
            <Presentation size={14} className="text-blue-400" />
            Presentation Deck
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowNewPresModal(true)}
              className="flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-500"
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
                className="flex h-6 w-6 items-center justify-center rounded border border-neutral-700 bg-neutral-800 text-neutral-400 hover:text-white"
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
            className="w-full rounded border border-neutral-700 bg-neutral-800 px-2 py-1.5 text-xs text-neutral-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            {presentation.presentations.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p._count?.slides ?? 1} slides)
              </option>
            ))}
          </select>
        ) : (
          <div className="text-xs text-neutral-400">No saved presentations</div>
        )}
      </div>

      {/* Slide Thumbnails List */}
      <div className="flex-1 overflow-y-auto p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
            Slides ({slides.length})
          </span>
          <button
            type="button"
            onClick={() => presentation.addSlide()}
            className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
          >
            <Plus size={13} /> Add Slide
          </button>
        </div>

        <div className="space-y-2">
          {slides.map((slide, index) => {
            const isSelected = presentation.activeSlideIndex === index;
            const assignedLayout = masterLayouts.find((l) => l.id === slide.masterLayoutId);

            return (
              <div
                key={slide.id || index}
                onClick={() => presentation.selectSlide(index)}
                className={`group relative flex flex-col rounded-lg border p-2.5 transition-all cursor-pointer ${
                  isSelected
                    ? "border-blue-500 bg-blue-950/40 ring-1 ring-blue-500"
                    : "border-neutral-800 bg-neutral-800/40 hover:border-neutral-700 hover:bg-neutral-800/80"
                }`}
              >
                {/* Slide Number & Title Header */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold ${
                        isSelected ? "bg-blue-600 text-white" : "bg-neutral-700 text-neutral-300"
                      }`}
                    >
                      {index + 1}
                    </span>
                    <span className="truncate text-xs font-medium text-neutral-200">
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
                      className="p-1 text-neutral-400 hover:text-white disabled:opacity-30"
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
                      className="p-1 text-neutral-400 hover:text-white disabled:opacity-30"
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
                      className="p-1 text-neutral-400 hover:text-blue-400"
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
                      className="p-1 text-neutral-400 hover:text-red-400 disabled:opacity-30"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {/* Master Layout Assignment Dropdown */}
                <div className="mt-2 flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 text-[11px] text-neutral-400">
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
                    className="max-w-[140px] truncate rounded border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-[11px] text-neutral-300 focus:outline-none"
                  >
                    <option value="">(Blank Layout)</option>
                    {masterLayouts.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Elements Summary Badge */}
                <div className="mt-1 text-[10px] text-neutral-400">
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
          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-neutral-700 py-2 text-xs font-medium text-neutral-400 transition-colors hover:border-blue-500 hover:bg-neutral-800 hover:text-blue-400"
        >
          <Plus size={14} /> Add New Slide
        </button>
      </div>

      {/* Create New Presentation Modal */}
      {showNewPresModal ? (
        <div className="fixed inset-0 z-[999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <form
            onSubmit={handleCreatePres}
            className="w-80 rounded-xl border border-neutral-700 bg-neutral-800 p-4 shadow-2xl"
          >
            <h3 className="mb-2 text-sm font-bold text-white">New Presentation</h3>
            <input
              type="text"
              placeholder="Presentation Name..."
              value={newPresName}
              onChange={(e) => setNewPresName(e.target.value)}
              className="mb-4 w-full rounded border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white focus:border-blue-500 focus:outline-none"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewPresModal(false)}
                className="rounded px-3 py-1 text-xs text-neutral-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-500"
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
