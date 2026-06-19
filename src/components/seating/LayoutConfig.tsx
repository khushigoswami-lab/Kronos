"use client";

import { useState } from "react";
import { Plus, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ActiveMember = { id: string; firstName: string; lastName: string };

type LayoutConfigProps = {
  /** Total ring-seat member count (excludes LT). */
  memberCount: number;
  columnCount: number;
  ltSeats: number;
  onColumnCountChange: (count: number) => void;
  /** Active members of the chapter — used to populate showrunner pickers. */
  activeMembers?: ActiveMember[];
  /** Array of up to 3 showrunner member IDs (null = slot not set). */
  showrunnerMemberIds?: (string | null)[];
  onShowrunnerChange?: (idx: number, memberId: string | null) => void;
};

export function LayoutConfig({
  memberCount,
  columnCount,
  ltSeats,
  onColumnCountChange,
  activeMembers,
  showrunnerMemberIds = [],
  onShowrunnerChange,
}: LayoutConfigProps) {
  const rowsPerColumn = columnCount > 0 ? Math.ceil(memberCount / columnCount) : 0;

  // Number of visible showrunner pickers — starts at 1 or the count already filled
  const [slotCount, setSlotCount] = useState(() => {
    const filled = [showrunnerMemberIds[0], showrunnerMemberIds[1], showrunnerMemberIds[2]]
      .filter(Boolean).length;
    return Math.max(1, filled);
  });

  const sorted = activeMembers
    ? [...activeMembers].sort((a, b) =>
        `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
      )
    : [];

  return (
    <div className="panel-section">
      {/* Section header */}
      <h3
        className="mb-2"
        style={{
          fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
          fontSize: "9px",
          fontWeight: 600,
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: "var(--text-subtle, var(--muted-foreground))",
          margin: "0 0 8px 0",
        }}
      >
        Layout · This Meeting
      </h3>

      {/* Members — read-only, auto-derived from active roster */}
      <div className="grid grid-cols-[1fr_auto] items-center gap-2 py-[3px]">
        <label
          className="text-[12px] leading-tight"
          style={{ color: "var(--foreground)" }}
        >
          Members
        </label>
        <span
          className="w-14 text-right text-[12px] font-medium"
          style={{
            fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
            color: "var(--foreground)",
          }}
        >
          {memberCount + ltSeats}
        </span>
      </div>

      {/* Columns dropdown */}
      <div className="grid grid-cols-[1fr_auto] items-center gap-2 py-[3px]">
        <label
          className="text-[12px] leading-tight"
          style={{ color: "var(--foreground)" }}
        >
          Columns
        </label>
        <Select
          value={String(columnCount)}
          onValueChange={(v) => onColumnCountChange(Number(v))}
        >
          <SelectTrigger
            className="w-14 h-[26px] text-[12px] px-2"
            style={{
              fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
              background: "var(--card)",
              borderColor: "var(--border)",
            }}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="2" className="text-xs">2</SelectItem>
            <SelectItem value="4" className="text-xs">4</SelectItem>
            <SelectItem value="6" className="text-xs">6</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <p
        className="mt-1 leading-[1.4]"
        style={{
          fontSize: "10px",
          color: "var(--text-subtle, var(--muted-foreground))",
        }}
      >
        {rowsPerColumn} rows × {columnCount} columns = {memberCount} seats
        {ltSeats > 0 ? ` + ${ltSeats} LT` : ""}.
      </p>

      {/* Showrunner pickers (1–3 dynamic slots) */}
      {activeMembers && onShowrunnerChange && (
        <div className="mt-3 pt-3 border-t" style={{ borderColor: "var(--border)" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: "6px",
            }}
          >
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "4px",
                fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                fontSize: "9px",
                fontWeight: 600,
                letterSpacing: "0.18em",
                textTransform: "uppercase" as const,
                color: "var(--text-subtle, var(--muted-foreground))",
              }}
            >
              <Star size={9} className="shrink-0" />
              Showrunner
            </label>
            {slotCount < 3 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSlotCount((n) => Math.min(3, n + 1))}
                style={{ height: "20px", padding: "0 6px", fontSize: "10px", gap: "3px" }}
                title="Add showrunner slot"
              >
                <Plus size={10} /> Add
              </Button>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {Array.from({ length: slotCount }, (_, idx) => {
              const currentId = showrunnerMemberIds[idx] ?? null;
              const usedIds = new Set(
                showrunnerMemberIds.filter((id, i) => id && i !== idx)
              );
              const available = sorted.filter((m) => !usedIds.has(m.id));

              return (
                <div key={idx} style={{ display: "flex", gap: "4px", alignItems: "center" }}>
                  <Select
                    value={currentId ?? "__none__"}
                    onValueChange={(v) =>
                      onShowrunnerChange(idx, v === "__none__" ? null : v)
                    }
                  >
                    <SelectTrigger
                      className="flex-1 h-8 text-[12px]"
                      style={{ background: "var(--card)", borderColor: "var(--border)" }}
                    >
                      <SelectValue placeholder="None" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">None</SelectItem>
                      {available.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.firstName} {m.lastName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {/* Remove button — only slots beyond the first can be removed */}
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        onShowrunnerChange(idx, null);
                        setSlotCount((n) => n - 1);
                      }}
                      aria-label="Remove showrunner slot"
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
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = "var(--destructive)";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = "var(--muted-foreground)";
                      }}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <p
            className="mt-1 leading-[1.4]"
            style={{
              fontSize: "10px",
              color: "var(--text-subtle, var(--muted-foreground))",
            }}
          >
            A red star marks showrunner seats in the chart.
          </p>
        </div>
      )}
    </div>
  );
}
