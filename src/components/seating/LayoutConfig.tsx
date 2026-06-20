"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Star, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SeatingLayout } from "@/types/seating";

type ActiveMember = { id: string; firstName: string; lastName: string };

type LayoutConfigProps = {
  layout: SeatingLayout;
  onChange: (layout: SeatingLayout) => void;
  /** Active members of the chapter — used to populate showrunner pickers. */
  activeMembers?: ActiveMember[];
  /** Array of up to 3 showrunner member IDs (null = slot not set). */
  showrunnerMemberIds?: (string | null)[];
  onShowrunnerChange?: (idx: number, memberId: string | null) => void;
};

type Mode = "same" | "perRing";

function RingInput({
  label,
  value,
  onCommit,
  min = 0,
  max = 40,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
  min?: number;
  max?: number;
}) {
  const [local, setLocal] = useState(String(value));

  useEffect(() => {
    setLocal(String(value));
  }, [value]);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const raw = e.target.value;
      setLocal(raw);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        const parsed = parseInt(raw, 10);
        const safe = isNaN(parsed) || parsed < min ? min : parsed > max ? max : parsed;
        onCommit(safe);
      }, 300);
    },
    [onCommit, min, max],
  );

  const handleBlur = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const parsed = parseInt(local, 10);
    const safe = isNaN(parsed) || parsed < min ? min : parsed > max ? max : parsed;
    setLocal(String(safe));
    onCommit(safe);
  }, [local, onCommit, min, max]);

  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-2 py-[3px]">
      <label
        className="text-[12px] leading-tight"
        style={{ color: "var(--foreground)" }}
      >
        {label}
      </label>
      <Input
        type="number"
        min={min}
        max={max}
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

export function LayoutConfig({
  layout,
  onChange,
  activeMembers,
  showrunnerMemberIds = [],
  onShowrunnerChange,
}: LayoutConfigProps) {
  const [mode, setMode] = useState<Mode>("perRing");

  const handleModeChange = useCallback(
    (next: Mode) => {
      setMode(next);
      if (next === "same") {
        onChange({
          ...layout,
          middlePerSide: layout.innerPerSide,
          outerPerSide: layout.innerPerSide,
        });
      }
    },
    [layout, onChange],
  );

  const handleSameChange = useCallback(
    (v: number) => {
      onChange({
        ...layout,
        innerPerSide: v,
        middlePerSide: v,
        outerPerSide: v,
      });
    },
    [layout, onChange],
  );

  const handleLtSeatsChange = useCallback(
    (v: number) => onChange({ ...layout, ltSeats: v }),
    [layout, onChange],
  );
  const handleInnerChange = useCallback(
    (v: number) => onChange({ ...layout, innerPerSide: v }),
    [layout, onChange],
  );
  const handleMiddleChange = useCallback(
    (v: number) => onChange({ ...layout, middlePerSide: v }),
    [layout, onChange],
  );
  const handleOuterChange = useCallback(
    (v: number) => onChange({ ...layout, outerPerSide: v }),
    [layout, onChange],
  );

  // Number of visible showrunner pickers — starts at 1 or the count already filled
  const [slotCount, setSlotCount] = useState(() => {
    const filled = [showrunnerMemberIds[0], showrunnerMemberIds[1], showrunnerMemberIds[2]]
      .filter(Boolean).length;
    return Math.max(1, filled);
  });

  // Part C: sync slotCount up when a refetch fills more slots than currently shown
  useEffect(() => {
    const filled = [showrunnerMemberIds[0], showrunnerMemberIds[1], showrunnerMemberIds[2]]
      .filter(Boolean).length;
    setSlotCount((prev) => Math.max(prev, Math.max(1, filled)));
  }, [showrunnerMemberIds]);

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

      {/* Segmented toggle */}
      <div
        className="flex gap-[2px] p-[2px] rounded-[5px] mb-[6px]"
        style={{
          background: "var(--card)",
          border: "1px solid var(--border)",
        }}
        role="group"
        aria-label="Layout mode"
      >
        {(["same", "perRing"] as Mode[]).map((m) => {
          const active = mode === m;
          return (
            <button
              key={m}
              type="button"
              onClick={() => handleModeChange(m)}
              aria-pressed={active}
              className="flex-1 py-1 px-2 text-center rounded-[3px] cursor-pointer transition-all duration-150"
              style={{
                fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                fontSize: "10px",
                fontWeight: 500,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                color: active ? "var(--bni-red)" : "var(--muted-foreground)",
                background: active ? "rgba(207,32,46,0.10)" : "transparent",
                boxShadow: active ? "inset 0 0 0 1px var(--bni-red)" : "none",
                border: "none",
              }}
            >
              {m === "same" ? "All same" : "Per ring"}
            </button>
          );
        })}
      </div>

      {/* "All same" mode — single input */}
      {mode === "same" && (
        <>
          <RingInput
            label="Head table · seats"
            value={layout.ltSeats}
            onCommit={handleLtSeatsChange}
            min={1}
            max={10}
          />
          <RingInput
            label="Seats per side, every ring"
            value={layout.innerPerSide}
            onCommit={handleSameChange}
          />
        </>
      )}

      {/* "Per ring" mode — four inputs */}
      {mode === "perRing" && (
        <>
          <RingInput
            label="Head table · seats"
            value={layout.ltSeats}
            onCommit={handleLtSeatsChange}
            min={1}
            max={10}
          />
          <RingInput
            label="Inner ring · per side"
            value={layout.innerPerSide}
            onCommit={handleInnerChange}
          />
          <RingInput
            label="Middle ring · per side"
            value={layout.middlePerSide}
            onCommit={handleMiddleChange}
          />
          <RingInput
            label="Outer ring · per side"
            value={layout.outerPerSide}
            onCommit={handleOuterChange}
          />
        </>
      )}

      <p
        className="mt-1 leading-[1.4]"
        style={{
          fontSize: "10px",
          color: "var(--text-subtle, var(--muted-foreground))",
        }}
      >
        LT seats at head. L/R mirror by ring. Middle = 0 → no third ring.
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
