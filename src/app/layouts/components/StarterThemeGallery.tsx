"use client";

import { useState } from "react";
import { STARTER_THEMES } from "@/lib/ppt/starter-themes";
import { createLayoutFromStarterTheme, type ApiError, type LayoutFull } from "../lib/api-client";

// Empty-state gallery (MR-D) — shown by LayoutsEditor's EmptyLibrary only
// when a chapter has zero MasterLayout rows. Purely opt-in: nothing here
// creates a row until an admin explicitly clicks "Use this theme," which
// POSTs to /api/chapters/[chapterId]/master-layout/from-starter-theme and
// clones that theme's document into a brand-new, independently-editable
// MasterLayout owned by this chapter. See src/lib/ppt/starter-themes.ts
// for why this is a separate mechanism from the blank-only
// defaultLayoutDocument() factory.

export function StarterThemeGallery({
  chapterId,
  onThemeCloned,
  onStartBlank,
}: {
  chapterId: string | null;
  onThemeCloned: (layout: LayoutFull) => void;
  onStartBlank: () => void;
}) {
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleUseTheme = async (key: string) => {
    if (!chapterId || pendingKey) return;
    setPendingKey(key);
    setError(null);
    try {
      const layout = await createLayoutFromStarterTheme(chapterId, key);
      onThemeCloned(layout);
    } catch (err) {
      setError((err as ApiError)?.message ?? "Failed to create layout from theme");
    } finally {
      setPendingKey(null);
    }
  };

  return (
    <div style={{ width: "100%", maxWidth: 900, padding: "0 24px" }}>
      <h2
        style={{
          color: "var(--text-primary)",
          fontSize: 20,
          fontWeight: 600,
          margin: "0 0 4px",
          textAlign: "center",
        }}
      >
        Start with a theme
      </h2>
      <p
        style={{
          color: "var(--text-secondary)",
          fontSize: 14,
          margin: "0 0 24px",
          textAlign: "center",
          lineHeight: 1.5,
        }}
      >
        Pick a starting color palette — you can add your logo, images, and
        text on top after. Nothing is created until you choose one.
      </p>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 16,
        }}
      >
        {STARTER_THEMES.map((theme) => {
          const isPending = pendingKey === theme.key;
          return (
            <div
              key={theme.key}
              data-testid={`starter-theme-card-${theme.key}`}
              style={{
                border: "1px solid var(--border)",
                borderRadius: 8,
                overflow: "hidden",
                background: "var(--panel)",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <img
                src={theme.thumbnailUrl}
                alt={`${theme.name} preview`}
                style={{
                  display: "block",
                  width: "100%",
                  aspectRatio: "16 / 9",
                  objectFit: "cover",
                  borderBottom: "1px solid var(--border)",
                }}
              />
              <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={{ color: "var(--text-primary)", fontSize: 13, fontWeight: 600 }}>
                  {theme.name}
                </span>
                <button
                  type="button"
                  onClick={() => handleUseTheme(theme.key)}
                  disabled={pendingKey !== null || !chapterId}
                  style={{
                    padding: "6px 10px",
                    borderRadius: 4,
                    background: "var(--selection)",
                    color: "#FFFFFF",
                    border: "none",
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: pendingKey !== null || !chapterId ? "not-allowed" : "pointer",
                    opacity: pendingKey !== null && !isPending ? 0.5 : 1,
                    fontFamily: "inherit",
                  }}
                >
                  {isPending ? "Creating…" : "Use this theme"}
                </button>
              </div>
            </div>
          );
        })}

        {/* Distinct outline style so it reads as the "escape hatch" rather
            than another theme choice. */}
        <button
          type="button"
          data-testid="starter-theme-start-blank"
          onClick={onStartBlank}
          style={{
            border: "1px dashed var(--border-strong)",
            borderRadius: 8,
            background: "transparent",
            color: "var(--text-secondary)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            minHeight: 140,
            cursor: "pointer",
            fontFamily: "inherit",
            fontSize: 13,
            fontWeight: 500,
          }}
        >
          <span style={{ fontSize: 20 }}>+</span>
          Start from blank
        </button>
      </div>
      {error ? (
        <p role="alert" style={{ marginTop: 16, color: "var(--danger)", fontSize: 12, fontStyle: "italic", textAlign: "center" }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
