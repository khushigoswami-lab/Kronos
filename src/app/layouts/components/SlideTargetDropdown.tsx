"use client";

import React, { useState, useRef, useEffect } from "react";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

export type TargetScopeType = "ALL" | "MEMBER_SLIDES" | "STATIC_SLIDES" | "CUSTOM";

export interface SlideTargetSelection {
  scope: TargetScopeType;
  selectedSlideKeys: string[];
}

interface SlideTargetDropdownProps {
  slides: SlideDefinition[];
  selection: SlideTargetSelection;
  onChange: (newSelection: SlideTargetSelection) => void;
  disabled?: boolean;
}

export function SlideTargetDropdown({
  slides,
  selection,
  onChange,
  disabled = false,
}: SlideTargetDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const memberSlides = slides.filter(
    (s) => s.templateKey === "weekly_presentation" || s.slideType === "DATA_DRIVEN",
  );
  const memberSlideKeys = new Set(memberSlides.map((s) => s.slideKey));

  const staticSlides = slides.filter(
    (s) => s.templateKey !== "weekly_presentation" && s.slideType !== "DATA_DRIVEN",
  );
  const staticSlideKeys = new Set(staticSlides.map((s) => s.slideKey));

  const allSlideKeys = slides.map((s) => s.slideKey);

  // Helper to determine currently active keys based on scope or selection
  const currentSelectedKeys = new Set<string>(
    selection.scope === "ALL"
      ? allSlideKeys
      : selection.scope === "MEMBER_SLIDES"
        ? Array.from(memberSlideKeys)
        : selection.scope === "STATIC_SLIDES"
          ? Array.from(staticSlideKeys)
          : selection.selectedSlideKeys,
  );

  // Calculate summary trigger button label
  const getTriggerLabel = () => {
    if (currentSelectedKeys.size === 0) {
      return "Brand New Slide (0)";
    }
    if (selection.scope === "ALL" || (slides.length > 0 && currentSelectedKeys.size === slides.length)) {
      return `All Slides (${slides.length || "All"})`;
    }
    if (
      selection.scope === "MEMBER_SLIDES" ||
      (memberSlides.length > 0 &&
        currentSelectedKeys.size === memberSlides.length &&
        Array.from(memberSlideKeys).every((k) => currentSelectedKeys.has(k)))
    ) {
      return `Member Presentations (${memberSlides.length || 30})`;
    }
    if (
      selection.scope === "STATIC_SLIDES" ||
      (staticSlides.length > 0 &&
        currentSelectedKeys.size === staticSlides.length &&
        Array.from(staticSlideKeys).every((k) => currentSelectedKeys.has(k)))
    ) {
      return `Title & Agenda (${staticSlides.length})`;
    }
    return `${currentSelectedKeys.size} Slide${currentSelectedKeys.size > 1 ? "s" : ""} Selected`;
  };

  // Toggle individual slide key
  const handleToggleSlide = (slideKey: string) => {
    const nextKeys = new Set(currentSelectedKeys);
    if (nextKeys.has(slideKey)) {
      nextKeys.delete(slideKey);
    } else {
      nextKeys.add(slideKey);
    }

    const nextArray = Array.from(nextKeys);
    if (nextArray.length === slides.length) {
      onChange({ scope: "ALL", selectedSlideKeys: nextArray });
    } else if (
      memberSlides.length > 0 &&
      nextArray.length === memberSlides.length &&
      nextArray.every((k) => memberSlideKeys.has(k))
    ) {
      onChange({ scope: "MEMBER_SLIDES", selectedSlideKeys: nextArray });
    } else if (
      staticSlides.length > 0 &&
      nextArray.length === staticSlides.length &&
      nextArray.every((k) => staticSlideKeys.has(k))
    ) {
      onChange({ scope: "STATIC_SLIDES", selectedSlideKeys: nextArray });
    } else {
      onChange({ scope: "CUSTOM", selectedSlideKeys: nextArray });
    }
  };

  // Toggle Presets
  const handlePresetSelect = (preset: "ALL" | "MEMBER_SLIDES" | "STATIC_SLIDES") => {
    if (preset === "ALL") {
      const isAllSelected =
        selection.scope === "ALL" || (slides.length > 0 && currentSelectedKeys.size === slides.length);
      if (isAllSelected) {
        onChange({ scope: "CUSTOM", selectedSlideKeys: [] });
      } else {
        onChange({ scope: "ALL", selectedSlideKeys: allSlideKeys });
      }
    } else if (preset === "MEMBER_SLIDES") {
      const isMemberSelected =
        selection.scope === "MEMBER_SLIDES" ||
        (memberSlides.length > 0 &&
          currentSelectedKeys.size === memberSlides.length &&
          Array.from(memberSlideKeys).every((k) => currentSelectedKeys.has(k)));
      if (isMemberSelected) {
        onChange({ scope: "CUSTOM", selectedSlideKeys: [] });
      } else {
        onChange({
          scope: "MEMBER_SLIDES",
          selectedSlideKeys: Array.from(memberSlideKeys),
        });
      }
    } else if (preset === "STATIC_SLIDES") {
      const isStaticSelected =
        selection.scope === "STATIC_SLIDES" ||
        (staticSlides.length > 0 &&
          currentSelectedKeys.size === staticSlides.length &&
          Array.from(staticSlideKeys).every((k) => currentSelectedKeys.has(k)));
      if (isStaticSelected) {
        onChange({ scope: "CUSTOM", selectedSlideKeys: [] });
      } else {
        onChange({
          scope: "STATIC_SLIDES",
          selectedSlideKeys: Array.from(staticSlideKeys),
        });
      }
    }
  };

  const filteredSlides = slides.filter(
    (s) =>
      s.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.slideKey.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.section?.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div ref={dropdownRef} style={{ position: "relative", display: "inline-block" }}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen(!isOpen)}
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          background: "var(--raised)",
          color: "var(--text-primary)",
          border: "1px solid var(--border)",
          borderRadius: 6,
          padding: "4px 10px",
          fontSize: 12,
          fontWeight: 600,
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.5 : 1,
          transition: "all 150ms ease",
        }}
      >
        <span style={{ color: "var(--text-muted)", fontWeight: 500 }}>Target:</span>
        <span style={{ color: "var(--accent, #6366f1)" }}>{getTriggerLabel()}</span>
        <span style={{ fontSize: 10, opacity: 0.7 }}>▾</span>
      </button>

      {isOpen && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            width: 320,
            maxHeight: 420,
            background: "var(--card-bg, #1e293b)",
            border: "1px solid var(--border, #334155)",
            borderRadius: 8,
            boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.4)",
            zIndex: 100,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* Header & Presets */}
          <div style={{ padding: "10px 12px 6px", borderBottom: "1px solid var(--border)" }}>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: "var(--text-muted)",
                textTransform: "uppercase",
                letterSpacing: 0.5,
                marginBottom: 6,
              }}
            >
              Preset Targets
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 12,
                  fontWeight: selection.scope === "ALL" ? 600 : 400,
                  cursor: "pointer",
                  color: "var(--text-primary)",
                }}
              >
                <input
                  type="checkbox"
                  checked={selection.scope === "ALL" || currentSelectedKeys.size === slides.length}
                  onChange={() => handlePresetSelect("ALL")}
                  style={{ accentColor: "var(--accent, #6366f1)", cursor: "pointer" }}
                />
                All Slides ({slides.length || "All"})
              </label>

              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 12,
                  fontWeight: selection.scope === "MEMBER_SLIDES" ? 600 : 400,
                  cursor: "pointer",
                  color: "var(--text-primary)",
                }}
              >
                <input
                  type="checkbox"
                  checked={
                    selection.scope === "MEMBER_SLIDES" ||
                    (memberSlides.length > 0 &&
                      memberSlides.every((s) => currentSelectedKeys.has(s.slideKey)))
                  }
                  onChange={() => handlePresetSelect("MEMBER_SLIDES")}
                  style={{ accentColor: "var(--accent, #6366f1)", cursor: "pointer" }}
                />
                Member Presentations ({memberSlides.length || 30})
              </label>

              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontSize: 12,
                  fontWeight: selection.scope === "STATIC_SLIDES" ? 600 : 400,
                  cursor: "pointer",
                  color: "var(--text-primary)",
                }}
              >
                <input
                  type="checkbox"
                  checked={
                    selection.scope === "STATIC_SLIDES" ||
                    (staticSlides.length > 0 &&
                      staticSlides.every((s) => currentSelectedKeys.has(s.slideKey)))
                  }
                  onChange={() => handlePresetSelect("STATIC_SLIDES")}
                  style={{ accentColor: "var(--accent, #6366f1)", cursor: "pointer" }}
                />
                Title & Agenda ({staticSlides.length})
              </label>
            </div>
          </div>

          {/* Search Input */}
          <div style={{ padding: "8px 12px 4px" }}>
            <input
              type="text"
              placeholder="Search Slide Manager slides..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: "100%",
                background: "var(--raised, #0f172a)",
                border: "1px solid var(--border)",
                borderRadius: 4,
                padding: "4px 8px",
                fontSize: 11,
                color: "var(--text-primary)",
                outline: "none",
              }}
            />
          </div>

          {/* Slide List */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: "4px 12px 10px",
              display: "flex",
              flexDirection: "column",
              gap: 3,
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                color: "var(--text-muted)",
                textTransform: "uppercase",
                letterSpacing: 0.5,
                margin: "4px 0 2px",
              }}
            >
              Slide Manager Slides ({filteredSlides.length})
            </div>

            {filteredSlides.length === 0 ? (
              <div
                style={{
                  fontSize: 11,
                  color: "var(--text-muted)",
                  padding: "8px 0",
                  textAlign: "center",
                }}
              >
                No matching slides found
              </div>
            ) : (
              filteredSlides.map((slide, idx) => {
                const isChecked = currentSelectedKeys.has(slide.slideKey);
                return (
                  <label
                    key={slide.id || slide.slideKey}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 11,
                      padding: "3px 6px",
                      borderRadius: 4,
                      cursor: "pointer",
                      background: isChecked ? "rgba(99, 102, 241, 0.1)" : "transparent",
                      color: isChecked ? "var(--text-primary)" : "var(--text-muted)",
                      transition: "background 100ms ease",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => handleToggleSlide(slide.slideKey)}
                      style={{ accentColor: "var(--accent, #6366f1)", cursor: "pointer" }}
                    />
                    <span style={{ fontWeight: 600, width: 20, textAlign: "right" }}>
                      {idx + 1}.
                    </span>
                    <span
                      style={{
                        flex: 1,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {slide.label}
                    </span>
                    <span
                      style={{
                        fontSize: 9,
                        padding: "1px 4px",
                        borderRadius: 3,
                        background: "var(--raised)",
                        color: "var(--text-muted)",
                      }}
                    >
                      {slide.slideType}
                    </span>
                  </label>
                );
              })
            )}
          </div>

          {/* Footer Action Bar */}
          <div
            style={{
              padding: "6px 12px",
              borderTop: "1px solid var(--border)",
              background: "var(--raised)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
              {currentSelectedKeys.size} / {slides.length} Selected
            </span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              style={{
                background: "var(--accent, #6366f1)",
                color: "#FFFFFF",
                border: "none",
                borderRadius: 4,
                padding: "3px 10px",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
