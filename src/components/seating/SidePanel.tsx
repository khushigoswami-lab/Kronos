"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileUp, Loader2, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LayoutConfig } from "@/components/seating/LayoutConfig";
import { AtAGlance } from "@/components/seating/AtAGlance";
import { ShuffleButton } from "@/components/seating/ShuffleButton";
import { AvoidancePairsSection } from "@/components/seating/AvoidancePairsSection";
import type { ResolvedAssignment, SeatingLayout } from "@/types/seating";
import type { PowerTeamMember } from "@/hooks/useSeating";

// ─── Prop types ─────────────────────────────────────────────────────────────

type ActiveMember = { id: string; firstName: string; lastName: string };

type SidePanelProps = {
  layout: SeatingLayout;
  assignments: ResolvedAssignment[];
  isDraft: boolean;
  onLayoutChange: (layout: SeatingLayout) => void;
  onVisitorCountChange: (count: number) => void;
  visitorCount: number;
  onRandomize: () => void;
  isRandomizing?: boolean;
  onApplyPrevious: () => void;
  onResetDraft: () => void;
  onImportCsv: () => void;
  /** Active chapter members — populates showrunner pickers. */
  activeMembers?: ActiveMember[];
  /** Up to 3 showrunner member IDs (null = slot not set). */
  showrunnerMemberIds?: (string | null)[];
  onShowrunnerChange?: (idx: number, memberId: string | null) => void;
  /** Power Team */
  powerTeamMembers?: PowerTeamMember[];
  onAddPowerTeamMember?: (memberId: string) => void;
  onRemovePowerTeamMember?: (memberId: string) => void;
  isAddingPowerTeam?: boolean;
  /** Chapter ID — required for avoidance-pairs section. */
  chapterId: string;
  /** MR-4: Shuffle ignore-locks toggle */
  ignoreLocks?: boolean;
  onIgnoreLocksChange?: (v: boolean) => void;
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

// ─── Power Team section ───────────────────────────────────────────────────────

type PowerTeamSectionProps = {
  activeMembers: ActiveMember[];
  powerTeamMembers: PowerTeamMember[];
  onAdd: (memberId: string) => void;
  onRemove: (memberId: string) => void;
  isAdding?: boolean;
};

function PowerTeamSection({
  activeMembers,
  powerTeamMembers,
  onAdd,
  onRemove,
  isAdding = false,
}: PowerTeamSectionProps) {
  const [selectedId, setSelectedId] = useState("");

  const powerTeamMemberIds = new Set(powerTeamMembers.map((p) => p.memberId));
  const available = [...activeMembers]
    .filter((m) => !powerTeamMemberIds.has(m.id))
    .sort((a, b) =>
      `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
    );

  const handleAdd = () => {
    if (!selectedId) return;
    onAdd(selectedId);
    setSelectedId("");
  };

  return (
    <div className="panel-section">
      <SectionHeader>Power Team</SectionHeader>

      {/* Picker + Add */}
      <div style={{ display: "flex", gap: "6px", marginBottom: "6px" }}>
        <Select value={selectedId} onValueChange={setSelectedId}>
          <SelectTrigger className="flex-1 h-7 text-[11px]">
            <SelectValue placeholder="Add member…" />
          </SelectTrigger>
          <SelectContent>
            {available.length === 0 ? (
              <div style={{ padding: "8px 12px", fontSize: "11px", color: "var(--muted-foreground)" }}>
                All members added
              </div>
            ) : (
              available.map((m) => (
                <SelectItem key={m.id} value={m.id} className="text-xs">
                  {m.firstName} {m.lastName}
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
        <Button
          size="sm"
          disabled={!selectedId || isAdding}
          onClick={handleAdd}
          style={{ height: "28px", padding: "0 8px", flexShrink: 0 }}
          title="Add to Power Team"
        >
          {isAdding ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <Plus size={12} />
          )}
        </Button>
      </div>

      <p
        style={{
          fontSize: "10px",
          color: "var(--text-subtle, var(--muted-foreground))",
          margin: "0 0 8px 0",
          lineHeight: 1.4,
        }}
      >
        Power Team members are marked with a <strong>P</strong> badge on the chart.
      </p>

      {/* Member list */}
      {powerTeamMembers.length === 0 ? (
        <p style={{ fontSize: "11px", color: "var(--muted-foreground)", fontStyle: "italic" }}>
          No members added yet.
        </p>
      ) : (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "4px" }}>
          {powerTeamMembers.map((pt) => (
            <li
              key={pt.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "4px 8px",
                borderRadius: "4px",
                background: "var(--card)",
                border: "1px solid var(--border)",
                fontSize: "11px",
                color: "var(--foreground)",
              }}
            >
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {pt.member.firstName} {pt.member.lastName}
              </span>
              <button
                type="button"
                onClick={() => onRemove(pt.memberId)}
                aria-label="Remove from Power Team"
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--muted-foreground)",
                  padding: "0",
                  display: "flex",
                  alignItems: "center",
                  flexShrink: 0,
                }}
                onMouseEnter={(e) => { e.currentTarget.style.color = "var(--destructive)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = "var(--muted-foreground)"; }}
              >
                <X size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── SidePanel ───────────────────────────────────────────────────────────────

export function SidePanel({
  layout,
  assignments,
  isDraft,
  onLayoutChange,
  onVisitorCountChange,
  visitorCount,
  onRandomize,
  isRandomizing = false,
  onApplyPrevious,
  onResetDraft,
  onImportCsv,
  activeMembers,
  showrunnerMemberIds = [],
  onShowrunnerChange,
  powerTeamMembers = [],
  onAddPowerTeamMember,
  onRemovePowerTeamMember,
  isAddingPowerTeam = false,
  chapterId,
  ignoreLocks = false,
  onIgnoreLocksChange,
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
      {/* 1 — Layout · This Meeting (ring inputs + multi-showrunner) */}
      <LayoutConfig
        layout={layout}
        onChange={onLayoutChange}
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
          {onIgnoreLocksChange !== undefined && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px" }}>
              <span style={{ fontSize: "11px", color: "var(--foreground)" }}>Ignore locks when shuffling</span>
              <button
                type="button"
                role="switch"
                aria-checked={ignoreLocks}
                onClick={() => onIgnoreLocksChange(!ignoreLocks)}
                style={{
                  width: "32px", height: "18px", borderRadius: "9px",
                  border: "none", cursor: "pointer",
                  background: ignoreLocks ? "var(--bni-red, #CF202E)" : "var(--border)",
                  position: "relative", flexShrink: 0,
                  transition: "background 150ms ease",
                }}
              >
                <span style={{
                  position: "absolute", top: "2px",
                  left: ignoreLocks ? "16px" : "2px",
                  width: "14px", height: "14px", borderRadius: "50%",
                  background: "white", transition: "left 150ms ease",
                }} />
              </button>
            </div>
          )}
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

      {/* 4.5 — Avoidance Pairs */}
      <AvoidancePairsSection chapterId={chapterId} activeMembers={activeMembers ?? []} />

      {/* 5 — Power Team */}
      {onAddPowerTeamMember && onRemovePowerTeamMember && (
        <PowerTeamSection
          activeMembers={activeMembers ?? []}
          powerTeamMembers={powerTeamMembers}
          onAdd={onAddPowerTeamMember}
          onRemove={onRemovePowerTeamMember}
          isAdding={isAddingPowerTeam}
        />
      )}

      {/* 6 — At a Glance */}
      <AtAGlance assignments={assignments} layout={layout} />
    </aside>
  );
}
