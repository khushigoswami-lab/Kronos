"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { Input } from "@/components/ui/input";
import { LayoutConfig } from "@/components/seating/LayoutConfig";
import { AtAGlance } from "@/components/seating/AtAGlance";
import { ShuffleButton } from "@/components/seating/ShuffleButton";
import type { ResolvedAssignment, SeatingLayout } from "@/types/seating";

// ─── Prop types ─────────────────────────────────────────────────────────────

type ActiveMember = { id: string; firstName: string; lastName: string };

type SidePanelProps = {
  layout: SeatingLayout;
  assignments: ResolvedAssignment[];
  isDraft: boolean;
  onVisitorCountChange: (count: number) => void;
  visitorCount: number;
  onRandomize: () => void;
  isRandomizing?: boolean;
  onApplyPrevious: () => void;
  onResetDraft: () => void;
  onImportCsv: () => void;
  /** Active chapter members — populates showrunner pickers. */
  activeMembers?: ActiveMember[];
  memberCount: number;
  columnCount: number;
  onColumnCountChange: (count: number) => void;
  /** Up to 3 showrunner member IDs (null = slot not set). */
  showrunnerMemberIds?: (string | null)[];
  onShowrunnerChange?: (idx: number, memberId: string | null) => void;
};

// ─── Section header ──────────────────────────────────────────────────────────

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <h3
      style={{
        fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
        fontSize: "9px",
        fontWeight: 600,
        letterSpacing: "0.18em",
        textTransform: "uppercase" as const,
        color: "var(--text-subtle, var(--muted-foreground))",
        margin: "0 0 8px 0",
      }}
    >
      {children}
    </h3>
  );
}

// ─── Draft action button ──────────────────────────────────────────────────────

type ActionButtonProps = {
  label: string;
  symbol?: string;
  icon?: React.ReactNode;
  onClick: () => void;
};

function ActionButton({ label, symbol, icon, onClick }: ActionButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center justify-between text-left px-[10px] py-[7px] rounded-[5px] cursor-pointer transition-all duration-150 mb-1"
      style={{
        background: "var(--card)",
        border: "1px solid var(--border)",
        color: "var(--foreground)",
        fontSize: "12px",
        fontWeight: 500,
        fontFamily: "inherit",
      }}
      onMouseEnter={(e) => {
        const el = e.currentTarget;
        el.style.background = "var(--card-hover, var(--accent))";
        el.style.borderColor = "var(--border-strong, var(--border))";
      }}
      onMouseLeave={(e) => {
        const el = e.currentTarget;
        el.style.background = "var(--card)";
        el.style.borderColor = "var(--border)";
      }}
    >
      <span className="flex items-center gap-2">
        {icon}
        {label}
      </span>
      {symbol && (
        <span
          aria-hidden="true"
          style={{
            color: "var(--text-subtle, var(--muted-foreground))",
            fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
            marginLeft: "8px",
          }}
        >
          {symbol}
        </span>
      )}
    </button>
  );
}

// ─── Visitor count input ──────────────────────────────────────────────────────

type VisitorInputProps = {
  value: number;
  onChange: (n: number) => void;
};

function VisitorInput({ value, onChange }: VisitorInputProps) {
  const [local, setLocal] = useState(String(value));
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocal(String(value));
  }, [value]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      setLocal(raw);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        const parsed = parseInt(raw, 10);
        const safe = isNaN(parsed) || parsed < 0 ? 0 : parsed;
        onChange(safe);
      }, 300);
    },
    [onChange],
  );

  const handleBlur = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const parsed = parseInt(local, 10);
    const safe = isNaN(parsed) || parsed < 0 ? 0 : parsed;
    setLocal(String(safe));
    onChange(safe);
  }, [local, onChange]);

  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-2 py-[3px]">
      <label
        className="text-[12px] leading-tight"
        style={{ color: "var(--foreground)" }}
      >
        Expected today
      </label>
      <Input
        type="number"
        min={0}
        max={20}
        value={local}
        onChange={handleChange}
        onBlur={handleBlur}
        className="w-14 h-[26px] px-2 py-0 text-right text-[12px] font-medium"
        style={{
          fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
          background: "var(--card)",
          borderColor: "var(--border)",
        }}
      />
    </div>
  );
}

// ─── SidePanel ───────────────────────────────────────────────────────────────

export function SidePanel({
  layout,
  assignments,
  isDraft,
  onVisitorCountChange,
  visitorCount,
  onRandomize,
  isRandomizing = false,
  onApplyPrevious,
  onResetDraft,
  onImportCsv,
  activeMembers,
  memberCount,
  columnCount,
  onColumnCountChange,
  showrunnerMemberIds = [],
  onShowrunnerChange,
}: SidePanelProps) {
  return (
    <aside
      className="flex flex-col gap-4 overflow-y-auto"
      style={{
        width: "290px",
        flexShrink: 0,
        borderLeft: "1px solid var(--border)",
        background: "var(--surface)",
        padding: "16px 18px",
        position: "sticky",
        top: 0,
        maxHeight: "100%",
      }}
      aria-label="Seating controls"
    >
      {/* 1 — Layout · This Meeting (column picker + member count + multi-showrunner) */}
      <LayoutConfig
        memberCount={memberCount}
        columnCount={columnCount}
        ltSeats={layout.ltSeats}
        onColumnCountChange={onColumnCountChange}
        activeMembers={activeMembers}
        showrunnerMemberIds={showrunnerMemberIds}
        onShowrunnerChange={onShowrunnerChange}
      />

      {/* 2 — Visitors */}
      <div className="panel-section">
        <SectionHeader>Visitors</SectionHeader>
        <VisitorInput value={visitorCount} onChange={onVisitorCountChange} />
        <p
          className="mt-1 leading-[1.4]"
          style={{
            fontSize: "10px",
            color: "var(--text-subtle, var(--muted-foreground))",
          }}
        >
          Click a seat in the chart to mark/unmark as visitor anchor.
        </p>
      </div>

      {/* 3 — Import (always available; route creates a draft if none exists) */}
      <div className="panel-section">
        <SectionHeader>Import</SectionHeader>
        <ActionButton
          label="Import from CSV"
          icon={<FileUp className="w-3 h-3" />}
          onClick={onImportCsv}
        />
        <p
          className="mt-1 leading-[1.4]"
          style={{
            fontSize: "10px",
            color: "var(--text-subtle, var(--muted-foreground))",
          }}
        >
          {isDraft
            ? "Replaces the current draft. Publish to make it live."
            : "Creates a new draft from the CSV. Publish to make it live."}
        </p>
      </div>

      {/* 4 — Draft Actions (only shown when in draft mode) */}
      {isDraft && (
        <div className="panel-section">
          <SectionHeader>Draft Actions</SectionHeader>
          <ShuffleButton
            disabled={!isDraft}
            isPending={isRandomizing}
            onConfirm={onRandomize}
          />
          <ActionButton
            label="Apply previous month"
            symbol="↻"
            onClick={onApplyPrevious}
          />
          <ActionButton
            label="Reset draft"
            symbol="×"
            onClick={onResetDraft}
          />
        </div>
      )}

      {/* 4 — At a Glance */}
      <AtAGlance assignments={assignments} layout={layout} />
    </aside>
  );
}
