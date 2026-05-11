"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { Input } from "@/components/ui/input";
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
  /** Active members of the chapter — used to populate the showrunner picker. */
  activeMembers?: ActiveMember[];
  showrunnerMemberId?: string | null;
  onShowrunnerChange?: (memberId: string | null) => void;
};

type Mode = "same" | "perRing";

/**
 * Controlled number input that shows a local string for editing but
 * commits a parsed integer on blur / after debounce.
 */
function RingInput({
  label,
  value,
  onCommit,
}: {
  label: string;
  value: number;
  onCommit: (v: number) => void;
}) {
  const [local, setLocal] = useState(String(value));

  // Keep local in sync when parent value changes (e.g. mode switch)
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
        const safe = isNaN(parsed) || parsed < 0 ? 0 : parsed;
        onCommit(safe);
      }, 300);
    },
    [onCommit],
  );

  const handleBlur = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const parsed = parseInt(local, 10);
    const safe = isNaN(parsed) || parsed < 0 ? 0 : parsed;
    setLocal(String(safe));
    onCommit(safe);
  }, [local, onCommit]);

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
        min={0}
        max={40}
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
  showrunnerMemberId,
  onShowrunnerChange,
}: LayoutConfigProps) {
  const [mode, setMode] = useState<Mode>("perRing");

  const handleModeChange = useCallback(
    (next: Mode) => {
      setMode(next);
      if (next === "same") {
        // Collapse all three rings to the current inner value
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
        <RingInput
          label="Seats per side, every ring"
          value={layout.innerPerSide}
          onCommit={handleSameChange}
        />
      )}

      {/* "Per ring" mode — three inputs */}
      {mode === "perRing" && (
        <>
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
        LT always at head (3 fixed). L/R mirror by ring. Middle = 0 → no third
        ring.
      </p>

      {/* Showrunner picker — only rendered when caller provides the data */}
      {activeMembers && onShowrunnerChange && (
        <div className="mt-3 pt-3 border-t" style={{ borderColor: "var(--border)" }}>
          <label
            className="flex items-center gap-1 mb-1 text-[10px]"
            style={{
              fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
              fontWeight: 600,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "var(--text-subtle, var(--muted-foreground))",
            }}
          >
            <Star size={10} className="shrink-0" />
            Showrunner
          </label>
          <Select
            value={showrunnerMemberId ?? "__none__"}
            onValueChange={(v) =>
              onShowrunnerChange(v === "__none__" ? null : v)
            }
          >
            <SelectTrigger
              className="w-full h-8 text-[12px]"
              style={{ background: "var(--card)", borderColor: "var(--border)" }}
            >
              <SelectValue placeholder="None" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__none__">None</SelectItem>
              {activeMembers.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.firstName} {m.lastName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p
            className="mt-1 leading-[1.4]"
            style={{
              fontSize: "10px",
              color: "var(--text-subtle, var(--muted-foreground))",
            }}
          >
            A red star will mark this member&apos;s seat in the chart.
          </p>
        </div>
      )}
    </div>
  );
}
