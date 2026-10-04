"use client";

import { useMemo, useRef, useState } from "react";
import {
  Plus,
  FolderOpen,
  Search,
  X,
  Copy as CopyIcon,
  Trash2,
  Pencil,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
} from "lucide-react";
import type { TemplateKey } from "@/lib/ppt/template-slots";
import type { LibraryItem } from "../LayoutsEditor";
import { NewLayoutDialog, CopyLayoutDialog } from "./NewLayoutDialog";
import { ApplyLayoutDialog } from "./ApplyLayoutDialog";
import { nextDuplicateLayoutName } from "../lib/duplicate-layout-name";
import { stripDefaultPrefix } from "../lib/template-key-parse";

// Slides list — every layout in the chapter shown as a scannable row.
// MR-2c.2 added inline rename, the + New layout dialog, copy/duplicate, and
// archive actions. All operations go through the library-hook callbacks
// passed in as props from LayoutsEditor.

const CATEGORY_ORDER: ReadonlyArray<{
  label: string;
  keys: ReadonlyArray<TemplateKey>;
}> = [
  // ── 1. Opening ────────────────────────────────────────────────────────────
  {
    label: "Opening",
    keys: ["welcome"],
  },
  // ── 2. National Anthem ────────────────────────────────────────────────────
  {
    label: "National Anthem",
    keys: ["video"],
  },
  // ── 3. Success Stories ────────────────────────────────────────────────────
  {
    label: "Success Stories",
    keys: ["single_person", "side_by_side"],
  },
  // ── 4. Announcements ──────────────────────────────────────────────────────
  {
    label: "Announcements",
    keys: ["presenter_card", "title_only", "text_content", "image_slide"],
  },
  // ── 5. Sponsors & Partners ────────────────────────────────────────────────
  {
    label: "Sponsors & Partners",
    keys: ["sponsor", "multi_person", "champion", "sponsor_video_sequence"],
  },
  // ── 6. Visitors & Guests ──────────────────────────────────────────────────
  {
    label: "Visitors & Guests",
    keys: ["visitor_welcome"],
  },
  // ── 7. Mentors / MT ───────────────────────────────────────────────────────
  {
    label: "Mentors / MT",
    keys: ["mentor_card"],
  },
  // ── 8. Weekly Presentations ───────────────────────────────────────────────
  {
    label: "Weekly Presentations",
    keys: ["weekly_presentation", "referrals_testimonials"],
  },
  // ── 9. Feature Presentation ───────────────────────────────────────────────
  {
    label: "Feature Presentation",
    keys: ["speaker_rotation"],
  },
  // ── 10. Education & Core Values ───────────────────────────────────────────
  {
    label: "Education & Core Values",
    keys: ["i_have", "ethics", "core_values"],
  },
  // ── 11. Membership & Investment ───────────────────────────────────────────
  {
    label: "Membership & Investment",
    keys: ["investment_card", "renewal_columns"],
  },
  // ── 12. Stats & Metrics ───────────────────────────────────────────────────
  {
    label: "Stats & Metrics",
    keys: ["stats", "member_stats", "person_stats", "big_value"],
  },
  // ── 13. External Media ────────────────────────────────────────────────────
  {
    label: "External Media",
    keys: ["external_pptx"],
  },
];

import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";

export type LibraryActions = {
  onCreate: (input: { name: string; document?: MasterLayoutDocument }) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onCopy: (id: string, newName: string) => Promise<void>;
  // Chapter branding (MR-C) — the ONLY caller of the MR-B "publish"
  // endpoint. Never called implicitly by save/rename/copy.
  onApplyToAllSlides: (id: string, name: string) => Promise<void>;
  onArchive: (id: string) => Promise<void>;
  onResetToFactory: (id: string) => Promise<void>;
  onClearLibrary: () => Promise<{ archived: number; skipped: number }>;
};

const TEMPLATE_SEARCH_ALIASES: Record<string, string> = {
  video: "national anthem anthem video media external player national",
  welcome: "welcome slide 1 opening title meeting date chapter logo",
  visitor_welcome: "visitor welcome visitors table guests invited by",
  single_person: "success story single person member president leadership",
  multi_person: "silver sponsors chapter partners committee team grid multi person",
  presenter_card: "president announcement coordinator presenter card",
  weekly_presentation: "weekly presentation 30s timer 30 seconds member presentation",
  referrals_testimonials: "referrals testimonials 15s timer 15 seconds",
  speaker_rotation: "feature presentation speaker rotation upcoming speakers",
  investment_card: "annual investment membership fee renewal fees",
  sponsor: "title sponsor feature sponsor",
  champion: "champion monthly champion",
  mentor_card: "mentor coordinators mt mentors",
};

const TEMPLATE_SUBTITLES: Record<string, string> = {
  video: "National Anthem",
  welcome: "Meeting Opening",
  visitor_welcome: "Visitors Table",
  single_person: "Success Story / Member",
  multi_person: "Sponsors & Teams",
  presenter_card: "Announcements",
  weekly_presentation: "30s Presentation",
  referrals_testimonials: "15s Testimonials",
  speaker_rotation: "Feature Rotation",
  investment_card: "Annual Membership Fee",
};

export function EditorLeftRail({
  items,
  activeId,
  onSelect,
  actions,
  canApplyToAllSlides,
  collapsed = false,
  onToggleCollapse,
  readOnly = false,
  creationTemplateKey,
}: {
  items: LibraryItem[];
  activeId: string;
  onSelect: (id: string) => void;
  actions: LibraryActions;
  // False when there's no chapter to publish to yet (e.g. a SUPER_ADMIN
  // who hasn't selected a chapter in the switcher) — hides the action
  // rather than surfacing a confusing "No chapter selected" error.
  canApplyToAllSlides: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  readOnly?: boolean;
  creationTemplateKey?: string | null;
}) {
  const [query, setQuery] = useState("");
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [copyTarget, setCopyTarget] = useState<LibraryItem | null>(null);
  const [applyTarget, setApplyTarget] = useState<LibraryItem | null>(null);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const alias = item.templateKey ? (TEMPLATE_SEARCH_ALIASES[item.templateKey] ?? "") : "";
      const subtitle = item.templateKey ? (TEMPLATE_SUBTITLES[item.templateKey] ?? "") : "";
      const hay = `${item.name} ${item.templateKey ?? ""} ${alias} ${subtitle}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, query]);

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

  const visibleCategories = useMemo(() => {
    return [
      ...CATEGORY_ORDER.map((c) => c.label),
      "Custom",
    ].filter((label) => (groupedByCategory.get(label)?.length ?? 0) > 0);
  }, [groupedByCategory]);

  const orderedDisplayList = useMemo(() => {
    const list: LibraryItem[] = [];
    for (const label of visibleCategories) {
      const itemsInGroup = groupedByCategory.get(label) ?? [];
      for (const it of itemsInGroup) {
        list.push(it);
      }
    }
    return list;
  }, [visibleCategories, groupedByCategory]);

  const toggleCategory = (label: string) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [label]: !prev[label],
    }));
  };

  const toggleAllCategories = () => {
    const allCollapsed = visibleCategories.every((label) => Boolean(collapsedCategories[label]));
    const next: Record<string, boolean> = {};
    for (const label of visibleCategories) {
      next[label] = !allCollapsed;
    }
    setCollapsedCategories(next);
  };

  const allCategoriesCollapsed = visibleCategories.length > 0 && visibleCategories.every((label) => Boolean(collapsedCategories[label]));

  const existingDisplayNames = useMemo(
    () => items.map((item) => stripDefaultPrefix(item.name)),
    [items],
  );

  return (
    <aside
      className="editor-sidebar-rail"
      style={{
        width: collapsed ? 0 : 248,
        minWidth: collapsed ? 0 : 248,
        flexShrink: 0,
        background: "var(--panel)",
        borderRight: collapsed ? "none" : "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        opacity: collapsed ? 0 : 1,
        pointerEvents: collapsed ? "none" : "auto",
      }}
    >
      <Header
        onToggleCollapse={onToggleCollapse}
        onClickNew={() => setShowNewDialog(true)}
        readOnly={readOnly}
        onClickClear={async () => {
          if (
            !window.confirm(
              "Archive ALL slide layouts in this chapter and start fresh? You can rebuild from + New afterward. (Custom assets you uploaded are kept.)",
            )
          ) {
            return;
          }
          try {
            const r = await actions.onClearLibrary();
            window.alert(
              `Cleared ${r.archived} layout${r.archived === 1 ? "" : "s"}${r.skipped ? ` (${r.skipped} skipped).` : "."}`,
            );
          } catch (err) {
            window.alert(
              (err as { message?: string })?.message ?? "Clear failed",
            );
          }
        }}
      />
      <SearchBar
        value={query}
        onChange={setQuery}
        onToggleAll={visibleCategories.length > 1 ? toggleAllCategories : undefined}
        allCollapsed={allCategoriesCollapsed}
      />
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
              const isCollapsed = Boolean(collapsedCategories[label]);
              return (
                <div key={label} style={{ display: "flex", flexDirection: "column" }}>
                  <button
                    type="button"
                    onClick={() => toggleCategory(label)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "6px 6px",
                      background: "transparent",
                      border: "none",
                      borderRadius: 4,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      textAlign: "left",
                      userSelect: "none",
                    }}
                    title={isCollapsed ? `Expand ${label} (${groupItems.length})` : `Collapse ${label}`}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      {isCollapsed ? (
                        <ChevronRight size={12} color="var(--text-muted)" />
                      ) : (
                        <ChevronDown size={12} color="var(--text-muted)" />
                      )}
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          color: "var(--text-secondary)",
                          textTransform: "uppercase",
                          letterSpacing: 0.5,
                        }}
                      >
                        {label}
                      </span>
                    </div>
                    <span className="editor-badge-count">
                      {groupItems.length}
                    </span>
                  </button>
                  {!isCollapsed && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 2, marginBottom: 4 }}>
                      {groupItems.map((item, itemIdx) => {
                        const displayIndex = orderedDisplayList.findIndex((x) => x.id === item.id);
                        return (
                          <LibraryRow
                            key={item.id}
                            item={item}
                            index={displayIndex >= 0 ? displayIndex : itemIdx}
                            active={activeId === item.id}
                            renaming={renameTargetId === item.id}
                            onClick={() => onSelect(item.id)}
                            onStartRename={() => setRenameTargetId(item.id)}
                            onCommitRename={async (next) => {
                              if (next && next !== item.name) {
                                await actions.onRename(item.id, next);
                              }
                              setRenameTargetId(null);
                            }}
                            onCancelRename={() => setRenameTargetId(null)}
                            onCopy={() => setCopyTarget(item)}
                            canApplyToAllSlides={canApplyToAllSlides}
                            onApply={() => setApplyTarget(item)}
                            onArchive={async () => {
                              if (window.confirm(`Archive "${item.name}"?`)) {
                                await actions.onArchive(item.id);
                              }
                            }}
                            onResetToFactory={async () => {
                              if (
                                window.confirm(
                                  `Reset "${item.name}" to factory default? Your edits to this layout will be lost.`,
                                )
                              ) {
                                try {
                                  await actions.onResetToFactory(item.id);
                                } catch (err) {
                                  alert(
                                    (err as { message?: string })?.message ??
                                      "Reset failed",
                                  );
                                }
                              }
                            }}
                            readOnly={readOnly}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showNewDialog ? (
        <NewLayoutDialog
          templateKey={creationTemplateKey}
          onClose={() => setShowNewDialog(false)}
          onSubmit={async ({ name, document }) => {
            await actions.onCreate({ name, document });
          }}
        />
      ) : null}
      {copyTarget ? (
        <CopyLayoutDialog
          initialName={nextDuplicateLayoutName(
            existingDisplayNames,
            stripDefaultPrefix(copyTarget.name),
          )}
          onClose={() => setCopyTarget(null)}
          onSubmit={async (name) => {
            await actions.onCopy(copyTarget.id, name);
          }}
        />
      ) : null}
      {applyTarget ? (
        <ApplyLayoutDialog
          layoutName={stripDefaultPrefix(applyTarget.name)}
          onClose={() => setApplyTarget(null)}
          onConfirm={() =>
            actions.onApplyToAllSlides(applyTarget.id, applyTarget.name)
          }
        />
      ) : null}
    </aside>
  );
}

function SearchBar({
  value,
  onChange,
  onToggleAll,
  allCollapsed,
}: {
  value: string;
  onChange: (v: string) => void;
  onToggleAll?: () => void;
  allCollapsed?: boolean;
}) {
  return (
    <div
      style={{
        padding: "8px 12px",
        borderBottom: "1px solid var(--border)",
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        gap: 6,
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
          flex: 1,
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
      {onToggleAll ? (
        <button
          type="button"
          onClick={onToggleAll}
          title={allCollapsed ? "Expand all categories" : "Collapse all categories"}
          aria-label={allCollapsed ? "Expand all categories" : "Collapse all categories"}
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            width: 26,
            height: 26,
            padding: 0,
            borderRadius: 4,
            border: "1px solid var(--border)",
            background: "var(--raised)",
            color: "var(--text-muted)",
            cursor: "pointer",
          }}
        >
          <ChevronsUpDown size={13} />
        </button>
      ) : null}
    </div>
  );
}

function Header({
  onClickNew,
  onClickClear,
  onToggleCollapse,
  readOnly = false,
}: {
  onClickNew: () => void;
  onClickClear: () => void | Promise<void>;
  onToggleCollapse?: () => void;
  readOnly?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 6,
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
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <FolderOpen size={14} color="#3b82f6" />
        <span style={{ color: "var(--text-primary)", fontWeight: 700 }}>Slide Deck</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        {readOnly ? (
          <span
            style={{
              fontSize: 10,
              padding: "2px 6px",
              borderRadius: 4,
              background: "rgba(100,116,139,0.15)",
              color: "var(--text-muted, #94a3b8)",
              fontWeight: 600,
              border: "1px solid var(--border)",
              textTransform: "none",
            }}
          >
            View Only
          </span>
        ) : (
          <>
            <button
              type="button"
              onClick={onClickClear}
              title="Clear library — archive every layout"
              aria-label="Clear library — archive every layout"
              style={{
                background: "transparent",
                border: "1px solid var(--border-strong)",
                borderRadius: 4,
                padding: "3px 6px",
                color: "var(--danger)",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              <Trash2 size={12} />
            </button>
            <button
              type="button"
              onClick={onClickNew}
              title="New Slide Layout"
              aria-label="New Slide Layout"
              style={{
                background: "linear-gradient(135deg, #2563eb, #1d4ed8)",
                border: "none",
                borderRadius: 4,
                padding: "4px 8px",
                color: "#ffffff",
                fontWeight: 600,
                fontSize: 11,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
              }}
            >
              <Plus size={13} />
              <span>New Slide</span>
            </button>
          </>
        )}
        {onToggleCollapse ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            style={{
              background: "transparent",
              border: "1px solid var(--border)",
              borderRadius: 4,
              padding: "4px",
              color: "var(--text-muted)",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <ChevronLeft size={13} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function LibraryRow({
  item,
  index,
  active,
  renaming,
  onClick,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onCopy,
  canApplyToAllSlides,
  onApply,
  onArchive,
  onResetToFactory,
  readOnly = false,
}: {
  item: LibraryItem;
  index?: number;
  active: boolean;
  renaming: boolean;
  onClick: () => void;
  onStartRename: () => void;
  onCommitRename: (next: string) => Promise<void> | void;
  onCancelRename: () => void;
  onCopy: () => void;
  canApplyToAllSlides: boolean;
  onApply: () => void;
  onArchive: () => void | Promise<void>;
  onResetToFactory: () => void | Promise<void>;
  readOnly?: boolean;
}) {
  const displayName = stripDefaultPrefix(item.name);
  const [hover, setHover] = useState(false);

  return (
    <div
      draggable={!renaming}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", item.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        position: "relative",
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        padding: "8px 6px",
        background: active ? "var(--raised)" : hover ? "rgba(255,255,255,0.03)" : "transparent",
        border: "1px solid",
        borderColor: active ? "#3b82f6" : "transparent",
        borderRadius: 6,
        cursor: renaming ? "text" : "grab",
        transition: "all 150ms ease-in-out",
        boxShadow: active ? "0 0 0 1px #3b82f6, 0 2px 4px rgba(0,0,0,0.15)" : "none",
      }}
      onClick={() => {
        if (!renaming) onClick();
      }}
    >
      {/* PowerPoint Slide Index Badge */}
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: active ? "#3b82f6" : "var(--text-muted)",
          width: 16,
          textAlign: "right",
          paddingTop: 4,
          flexShrink: 0,
          userSelect: "none",
        }}
      >
        {typeof index === "number" ? index + 1 : "•"}
      </div>

      {/* 16:9 PowerPoint Slide Thumbnail Card */}
      <div
        style={{
          width: 54,
          height: 32,
          aspectRatio: "16 / 9",
          borderRadius: 3,
          background: active ? "linear-gradient(135deg, #1e293b, #0f172a)" : "#18181b",
          border: active ? "1.5px solid #3b82f6" : "1px solid var(--border-strong)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 3,
          boxSizing: "border-box",
          flexShrink: 0,
          overflow: "hidden",
          position: "relative",
        }}
      >
        {/* Top Header Bar inside thumbnail */}
        <div
          style={{
            height: 4,
            width: "100%",
            background: active ? "#3b82f6" : "rgba(255,255,255,0.2)",
            borderRadius: 1,
          }}
        />

        {/* Mock Content Elements in 16:9 thumbnail */}
        <div style={{ display: "flex", gap: 2, flex: 1, marginTop: 2 }}>
          <div
            style={{
              flex: 1,
              background: "rgba(255,255,255,0.1)",
              borderRadius: 1,
            }}
          />
          <div
            style={{
              flex: 1,
              background: "rgba(255,255,255,0.06)",
              borderRadius: 1,
            }}
          />
        </div>

        {/* Active dot indicator on thumbnail */}
        {item.isActive && (
          <div
            style={{
              position: "absolute",
              bottom: 2,
              right: 2,
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: "#22c55e",
            }}
          />
        )}
      </div>

      {/* Slide Title & Details */}
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
        {renaming ? (
          <RenameInput initial={item.name} onCommit={onCommitRename} onCancel={onCancelRename} />
        ) : (
          <span
            onDoubleClick={(e) => {
              e.stopPropagation();
              onStartRename();
            }}
            title={`${item.name} — double-click to rename`}
            style={{
              fontSize: 12,
              fontWeight: active ? 700 : 500,
              color: active ? "var(--text-primary)" : "var(--text-secondary)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {displayName}
          </span>
        )}

        {item.templateKey && TEMPLATE_SUBTITLES[item.templateKey] ? (
          <span
            style={{
              fontSize: 10,
              color: active ? "rgba(59, 130, 246, 0.9)" : "var(--text-muted)",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              marginTop: -1,
            }}
          >
            {TEMPLATE_SUBTITLES[item.templateKey]}
          </span>
        ) : null}

        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
          {!renaming && item.isActive ? <ActiveBadge scope={item.targetScope} /> : null}
        </div>
      </div>

      {!renaming && hover && !readOnly ? (
        <div
          style={{
            position: "absolute",
            right: 4,
            top: 4,
            background: "var(--panel)",
            padding: "2px 4px",
            borderRadius: 4,
            boxShadow: "0 2px 6px rgba(0,0,0,0.3)",
          }}
        >
          <RowActions
            onRename={onStartRename}
            onCopy={onCopy}
            canApplyToAllSlides={canApplyToAllSlides}
            onApply={onApply}
            onArchive={onArchive}
            onResetToFactory={onResetToFactory}
          />
        </div>
      ) : null}
    </div>
  );
}

// Chapter branding (MR-C) — marks whichever layout is currently published
// to the chapter (chapter.activeMasterLayoutId). Only ever moves when
// "Apply to all slides" is confirmed; editing/saving this layout's canvas
// has zero effect on it (Hard Rule #8).
function ActiveBadge({ scope }: { scope?: "ALL" | "MEMBER_SLIDES" | "STATIC_SLIDES" }) {
  const scopeLabel =
    scope === "MEMBER_SLIDES"
      ? "Member Slides (30)"
      : scope === "STATIC_SLIDES"
        ? "Title & Agenda"
        : "All Slides";

  return (
    <span
      title={`Active theme scope: ${scopeLabel}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 3,
        flexShrink: 0,
        padding: "1px 6px",
        borderRadius: 999,
        fontSize: 10,
        fontWeight: 600,
        color: "var(--success)",
        border: "1px solid var(--success)",
        whiteSpace: "nowrap",
      }}
    >
      <CheckCircle2 size={10} />
      Active: {scopeLabel}
    </span>
  );
}

function RenameInput({
  initial,
  onCommit,
  onCancel,
}: {
  initial: string;
  onCommit: (next: string) => Promise<void> | void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <input
      ref={inputRef}
      autoFocus
      type="text"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onBlur={() => onCommit(value.trim())}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          onCancel();
        }
      }}
      style={{
        flex: 1,
        background: "var(--raised)",
        border: "1px solid var(--selection)",
        borderRadius: 3,
        padding: "2px 6px",
        color: "var(--text-primary)",
        fontSize: 12,
        fontFamily: "inherit",
        outline: "none",
        minWidth: 0,
      }}
    />
  );
}

function RowActions({
  onRename,
  onCopy,
  canApplyToAllSlides,
  onApply,
  onArchive,
  onResetToFactory,
}: {
  onRename: () => void;
  onCopy: () => void;
  canApplyToAllSlides: boolean;
  onApply: () => void;
  onArchive: () => void | Promise<void>;
  onResetToFactory: () => void | Promise<void>;
}) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
      <RowActionButton title="Rename" onClick={onRename}>
        <Pencil size={12} />
      </RowActionButton>
      <RowActionButton title="Duplicate" onClick={onCopy}>
        <CopyIcon size={12} />
      </RowActionButton>
      {canApplyToAllSlides ? (
        <RowActionButton title="Apply to matching slides" onClick={onApply}>
          <Sparkles size={12} />
        </RowActionButton>
      ) : null}
      <RowActionButton title="Reset to factory default" onClick={onResetToFactory}>
        <RotateCcw size={12} />
      </RowActionButton>
      <RowActionButton title="Archive" onClick={onArchive} danger>
        <Trash2 size={12} />
      </RowActionButton>
    </span>
  );
}

function RowActionButton({
  children,
  onClick,
  title,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void | Promise<void>;
  title: string;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation();
        void onClick();
      }}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 22,
        height: 22,
        padding: 0,
        border: "none",
        background: "transparent",
        color: danger ? "var(--danger)" : "var(--text-secondary)",
        cursor: "pointer",
        borderRadius: 3,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = "var(--border)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = "transparent";
      }}
    >
      {children}
    </button>
  );
}
