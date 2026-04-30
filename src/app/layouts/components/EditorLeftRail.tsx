"use client";

import { useMemo, useState } from "react";
import { Plus, FolderOpen, Search, X } from "lucide-react";
import type { TemplateKey } from "@/lib/ppt/template-slots";
import type { LibraryItem } from "../LayoutsEditor";
import { LayoutThumbnail } from "./LayoutThumbnail";

// PPT slide-master style library: every layout in the chapter shown as a
// scannable thumbnail. Click to switch the active layout in the canvas.
//
// A2.8 reduced this rail to ONLY slides. Assets / Layers / Tools moved to
// the right rail (tabbed) + a top toolbar above the canvas. Matches PPT
// slide master ergonomics: slides on the left, setup on the right.

const CATEGORY_ORDER: ReadonlyArray<{ label: string; keys: ReadonlyArray<TemplateKey> }> = [
  {
    label: "People",
    keys: [
      "multi_person",
      "single_person",
      "side_by_side",
      "presenter_card",
      "champion",
      "sponsor",
      "visitor_welcome",
    ],
  },
  {
    label: "Stats",
    keys: ["stats", "member_stats", "person_stats", "big_value"],
  },
  {
    label: "Content",
    keys: [
      "welcome",
      "text_content",
      "title_only",
      "i_have",
      "ethics",
      "core_values",
      "speaker_rotation",
      "image_slide",
      "renewal_columns",
      "investment_card",
    ],
  },
  {
    label: "Bespoke",
    keys: ["weekly_presentation", "referrals_testimonials"],
  },
  {
    label: "External",
    keys: ["external_pptx", "video", "sponsor_video_sequence"],
  },
];

export function EditorLeftRail({
  library,
  activeKey,
  onSelect,
}: {
  library: LibraryItem[];
  activeKey: TemplateKey;
  onSelect: (key: TemplateKey) => void;
}) {
  const [query, setQuery] = useState("");
  const byKey = new Map(library.map((l) => [l.templateKey, l]));

  // Substring filter against name + templateKey, case-insensitive. With
  // 26 layouts this is cheap; if the library grows we can swap for a
  // proper fuzzy matcher later.
  const visibleKeys = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null; // null = show all
    const matches = new Set<TemplateKey>();
    for (const item of library) {
      const hay = `${item.name} ${item.templateKey}`.toLowerCase();
      if (hay.includes(q)) matches.add(item.templateKey);
    }
    return matches;
  }, [library, query]);

  // Categories with at least one visible key, plus their visible keys list.
  const filteredCategories = CATEGORY_ORDER.map((cat) => {
    const keys = visibleKeys
      ? cat.keys.filter((k) => visibleKeys.has(k))
      : cat.keys;
    return { ...cat, keys };
  }).filter((cat) => cat.keys.length > 0);

  return (
    <aside
      style={{
        width: 248,
        flexShrink: 0,
        background: "var(--panel)",
        borderRight: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <Header />
      <SearchBar value={query} onChange={setQuery} />
      <div style={{ flex: 1, overflow: "auto", padding: "0 12px 12px" }}>
        {filteredCategories.length === 0 ? (
          <p
            style={{
              padding: "12px 4px",
              color: "var(--text-muted)",
              fontSize: 12,
              fontStyle: "italic",
            }}
          >
            No slides match &ldquo;{query}&rdquo;.
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {filteredCategories.map(({ label, keys }) => (
              <div key={label}>
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 600,
                    color: "var(--text-muted)",
                    textTransform: "uppercase",
                    letterSpacing: 0.5,
                    margin: "8px 4px 4px",
                  }}
                >
                  {label}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {keys.map((key) => {
                    const item = byKey.get(key);
                    if (!item) return null;
                    return (
                      <LibraryRow
                        key={key}
                        item={item}
                        active={activeKey === key}
                        onClick={() => onSelect(key)}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function SearchBar({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div
      style={{
        padding: "8px 12px",
        borderBottom: "1px solid var(--border)",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          background: "var(--raised)",
          border: "1px solid var(--border)",
          borderRadius: 4,
          padding: "4px 8px",
        }}
      >
        <Search size={13} color="var(--text-muted)" />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Search slides"
          style={{
            flex: 1,
            background: "transparent",
            border: "none",
            outline: "none",
            color: "var(--text-primary)",
            fontSize: 12,
            fontFamily: "inherit",
            minWidth: 0,
          }}
        />
        {value ? (
          <button
            type="button"
            onClick={() => onChange("")}
            title="Clear search"
            aria-label="Clear search"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 16,
              height: 16,
              padding: 0,
              border: "none",
              background: "transparent",
              color: "var(--text-muted)",
              cursor: "pointer",
            }}
          >
            <X size={12} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Header() {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "10px 12px",
        fontSize: 11,
        fontWeight: 600,
        color: "var(--text-secondary)",
        textTransform: "uppercase",
        letterSpacing: 0.5,
        flexShrink: 0,
        borderBottom: "1px solid var(--border)",
      }}
    >
      <FolderOpen size={14} />
      <span style={{ flex: 1 }}>Slides</span>
      <NewButton />
    </div>
  );
}

function LibraryRow({
  item,
  active,
  onClick,
}: {
  item: LibraryItem;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={item.name}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        gap: 6,
        padding: 6,
        background: active ? "var(--raised)" : "transparent",
        border: "1px solid",
        borderColor: active ? "var(--selection)" : "var(--border)",
        borderRadius: 4,
        cursor: "pointer",
        textAlign: "left",
        color: "inherit",
        fontFamily: "inherit",
        transition: "background-color 150ms, border-color 150ms",
      }}
    >
      <LayoutThumbnail doc={item.document} width={216} active={active} />
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <span
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: "var(--text-primary)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            flex: 1,
          }}
        >
          {item.name.replace(/^Default\s*—\s*/, "")}
        </span>
        <span
          className="editor-mono"
          style={{
            fontSize: 9,
            color: "var(--text-muted)",
            background: "var(--raised)",
            padding: "2px 5px",
            borderRadius: 2,
            border: "1px solid var(--border)",
          }}
        >
          {item.document.slots.length}s · {item.document.elements.length}e
        </span>
      </div>
    </button>
  );
}

function NewButton() {
  return (
    <button
      type="button"
      title="Create new slide layout (A2.9)"
      disabled
      style={{
        background: "transparent",
        border: "1px solid var(--border-strong)",
        borderRadius: 4,
        padding: "2px 6px",
        color: "var(--text-secondary)",
        cursor: "not-allowed",
        opacity: 0.5,
      }}
    >
      <Plus size={12} />
    </button>
  );
}
