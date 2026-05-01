"use client";

import { useMemo, useState } from "react";
import { Plus, FolderOpen, Search, X } from "lucide-react";
import type { TemplateKey } from "@/lib/ppt/template-slots";
import type { LibraryItem } from "../LayoutsEditor";

// Slides list — every layout in the chapter shown as a scannable row.
// Click to switch the active layout in the canvas.
//
// MR-2c migrated from synthetic in-memory factory output to DB-backed list
// entries. Thumbnails (which need the full document) were dropped in favour
// of a compact name + template badge — eager-loading 26 documents on first
// mount was wasteful, and the active layout's preview already renders in
// the canvas. Server-rendered thumbnails come back in a follow-up via
// MasterLayout.thumbnailUrl.

const CATEGORY_ORDER: ReadonlyArray<{
  label: string;
  keys: ReadonlyArray<TemplateKey>;
}> = [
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
  items,
  activeId,
  onSelect,
}: {
  items: LibraryItem[];
  activeId: string;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState("");

  // Substring filter against name + templateKey, case-insensitive.
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const hay = `${item.name} ${item.templateKey ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, query]);

  // Group by templateKey category. Items without a parsed templateKey land
  // in "Custom" — these are admin-created layouts whose category we don't
  // know until the document is loaded.
  const groupedByCategory = useMemo(() => {
    const groups = new Map<string, LibraryItem[]>();
    for (const cat of CATEGORY_ORDER) groups.set(cat.label, []);
    groups.set("Custom", []);
    for (const item of filteredItems) {
      if (!item.templateKey) {
        groups.get("Custom")!.push(item);
        continue;
      }
      const cat = CATEGORY_ORDER.find((c) =>
        c.keys.includes(item.templateKey as TemplateKey),
      );
      if (cat) groups.get(cat.label)!.push(item);
      else groups.get("Custom")!.push(item);
    }
    return groups;
  }, [filteredItems]);

  const visibleCategories = [
    ...CATEGORY_ORDER.map((c) => c.label),
    "Custom",
  ].filter((label) => (groupedByCategory.get(label)?.length ?? 0) > 0);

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
      <div style={{ flex: 1, overflow: "auto", padding: "8px 8px 12px" }}>
        {visibleCategories.length === 0 ? (
          <p
            style={{
              padding: "12px 4px",
              color: "var(--text-muted)",
              fontSize: 12,
              fontStyle: "italic",
            }}
          >
            {query
              ? `No slides match "${query}".`
              : "No slides yet — click + to create one."}
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {visibleCategories.map((label) => {
              const groupItems = groupedByCategory.get(label) ?? [];
              return (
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
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {groupItems.map((item) => (
                      <LibraryRow
                        key={item.id}
                        item={item}
                        active={activeId === item.id}
                        onClick={() => onSelect(item.id)}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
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
  // Strip the "Default — " prefix for display so the friendly name
  // ("multi_person", or admin's custom name) is what shows.
  const displayName = item.name.replace(/^Default\s*[—-]\s*/, "");
  return (
    <button
      type="button"
      onClick={onClick}
      title={item.name}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "8px 10px",
        background: active ? "var(--raised)" : "transparent",
        border: "1px solid",
        borderColor: active ? "var(--selection)" : "transparent",
        borderRadius: 4,
        cursor: "pointer",
        textAlign: "left",
        color: "inherit",
        fontFamily: "inherit",
        transition: "background-color 150ms, border-color 150ms",
      }}
    >
      <span
        style={{
          fontSize: 12,
          fontWeight: active ? 600 : 500,
          color: "var(--text-primary)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          flex: 1,
        }}
      >
        {displayName}
      </span>
    </button>
  );
}

function NewButton() {
  return (
    <button
      type="button"
      title="Create new slide layout (coming next)"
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
