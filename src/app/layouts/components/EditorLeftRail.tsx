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
} from "lucide-react";
import type { TemplateKey } from "@/lib/ppt/template-slots";
import type { LibraryItem } from "../LayoutsEditor";
import { NewLayoutDialog, CopyLayoutDialog } from "./NewLayoutDialog";

// Slides list — every layout in the chapter shown as a scannable row.
// MR-2c.2 added inline rename, the + New layout dialog, copy/duplicate, and
// archive actions. All operations go through the library-hook callbacks
// passed in as props from LayoutsEditor.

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

export type LibraryActions = {
  onCreate: (input: { name: string; templateKey: TemplateKey }) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onCopy: (id: string, newName: string) => Promise<void>;
  onArchive: (id: string) => Promise<void>;
  onResetToFactory: (id: string) => Promise<void>;
  onResetAllDefaults: () => Promise<{ updated: number; skipped: number }>;
};

export function EditorLeftRail({
  items,
  activeId,
  onSelect,
  actions,
}: {
  items: LibraryItem[];
  activeId: string;
  onSelect: (id: string) => void;
  actions: LibraryActions;
}) {
  const [query, setQuery] = useState("");
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [copyTarget, setCopyTarget] = useState<LibraryItem | null>(null);
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const hay = `${item.name} ${item.templateKey ?? ""}`.toLowerCase();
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
      <Header
        onClickNew={() => setShowNewDialog(true)}
        onClickRestoreAll={async () => {
          if (
            !window.confirm(
              "Restore ALL default layouts to factory? Edits to default layouts will be lost. Custom layouts you created with + New are not affected.",
            )
          ) {
            return;
          }
          try {
            const r = await actions.onResetAllDefaults();
            window.alert(
              `Restored ${r.updated} layout${r.updated === 1 ? "" : "s"} to factory${r.skipped ? ` (skipped ${r.skipped} custom or unknown).` : "."}`,
            );
          } catch (err) {
            window.alert(
              (err as { message?: string })?.message ?? "Restore failed",
            );
          }
        }}
      />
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
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showNewDialog ? (
        <NewLayoutDialog
          onClose={() => setShowNewDialog(false)}
          onSubmit={async ({ name, templateKey }) => {
            await actions.onCreate({ name, templateKey });
          }}
        />
      ) : null}
      {copyTarget ? (
        <CopyLayoutDialog
          initialName={copyTarget.name.replace(/^Default\s*[—-]\s*/, "")}
          onClose={() => setCopyTarget(null)}
          onSubmit={async (name) => {
            await actions.onCopy(copyTarget.id, name);
          }}
        />
      ) : null}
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

function Header({
  onClickNew,
  onClickRestoreAll,
}: {
  onClickNew: () => void;
  onClickRestoreAll: () => void | Promise<void>;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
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
      <FolderOpen size={14} />
      <span style={{ flex: 1 }}>Slides</span>
      <button
        type="button"
        onClick={onClickRestoreAll}
        title="Restore all default layouts to factory"
        aria-label="Restore all default layouts to factory"
        style={{
          background: "transparent",
          border: "1px solid var(--border-strong)",
          borderRadius: 4,
          padding: "2px 6px",
          color: "var(--text-primary)",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
        }}
      >
        <RotateCcw size={12} />
      </button>
      <button
        type="button"
        onClick={onClickNew}
        title="New slide layout"
        aria-label="New slide layout"
        style={{
          background: "transparent",
          border: "1px solid var(--border-strong)",
          borderRadius: 4,
          padding: "2px 6px",
          color: "var(--text-primary)",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
        }}
      >
        <Plus size={12} />
      </button>
    </div>
  );
}

function LibraryRow({
  item,
  active,
  renaming,
  onClick,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onCopy,
  onArchive,
  onResetToFactory,
}: {
  item: LibraryItem;
  active: boolean;
  renaming: boolean;
  onClick: () => void;
  onStartRename: () => void;
  onCommitRename: (next: string) => Promise<void> | void;
  onCancelRename: () => void;
  onCopy: () => void;
  onArchive: () => void | Promise<void>;
  onResetToFactory: () => void | Promise<void>;
}) {
  const displayName = item.name.replace(/^Default\s*[—-]\s*/, "");
  const [hover, setHover] = useState(false);

  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        gap: 4,
        padding: "6px 8px",
        background: active ? "var(--raised)" : "transparent",
        border: "1px solid",
        borderColor: active ? "var(--selection)" : "transparent",
        borderRadius: 4,
        cursor: renaming ? "text" : "pointer",
        transition: "background-color 150ms, border-color 150ms",
      }}
      onClick={() => {
        if (!renaming) onClick();
      }}
    >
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
            fontWeight: active ? 600 : 500,
            color: "var(--text-primary)",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            flex: 1,
            paddingLeft: 2,
          }}
        >
          {displayName}
        </span>
      )}

      {!renaming && hover ? (
        <RowActions
          onRename={onStartRename}
          onCopy={onCopy}
          onArchive={onArchive}
          onResetToFactory={onResetToFactory}
        />
      ) : null}
    </div>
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
  onArchive,
  onResetToFactory,
}: {
  onRename: () => void;
  onCopy: () => void;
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
