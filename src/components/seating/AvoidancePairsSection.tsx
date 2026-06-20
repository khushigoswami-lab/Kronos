"use client";

import { useState } from "react";
import { X } from "lucide-react";
import {
  useAvoidancePairs,
  useAddAvoidancePair,
  useRemoveAvoidancePair,
} from "@/hooks/useAvoidancePairs";

// ─── Section header (matches SidePanel style) ─────────────────────────────────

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

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  chapterId: string;
  activeMembers: Array<{ id: string; firstName: string; lastName: string }>;
};

// ─── AvoidancePairsSection ────────────────────────────────────────────────────

export function AvoidancePairsSection({ chapterId, activeMembers }: Props) {
  const { data: pairs = [] } = useAvoidancePairs(chapterId || null);
  const addMut = useAddAvoidancePair(chapterId || null);
  const removeMut = useRemoveAvoidancePair(chapterId || null);

  const [memberAId, setMemberAId] = useState("");
  const [memberBId, setMemberBId] = useState("");

  // Sorted alphabetically
  const sorted = [...activeMembers].sort((a, b) =>
    `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`)
  );

  // Exclude the other side's selection from each dropdown
  const optionsForA = sorted.filter((m) => m.id !== memberBId);
  const optionsForB = sorted.filter((m) => m.id !== memberAId);

  const canAdd = !!memberAId && !!memberBId && memberAId !== memberBId;

  const handleAdd = () => {
    if (!canAdd) return;
    addMut.mutate(
      { memberAId, memberBId },
      {
        onSuccess: () => {
          setMemberAId("");
          setMemberBId("");
        },
      }
    );
  };

  return (
    <div className="panel-section">
      <SectionHeader>Avoid Together</SectionHeader>

      {/* Two selects + Add button */}
      <div style={{ display: "flex", flexDirection: "column", gap: "5px", marginBottom: "8px" }}>
        <select
          value={memberAId}
          onChange={(e) => setMemberAId(e.target.value)}
          aria-label="Select member A"
          style={{
            width: "100%",
            height: "28px",
            fontSize: "11px",
            padding: "0 6px",
            borderRadius: "4px",
            border: "1px solid var(--border)",
            background: "var(--card)",
            color: memberAId ? "var(--foreground)" : "var(--muted-foreground)",
            fontFamily: "inherit",
          }}
        >
          <option value="">Member A…</option>
          {optionsForA.map((m) => (
            <option key={m.id} value={m.id}>
              {m.firstName} {m.lastName}
            </option>
          ))}
        </select>

        <select
          value={memberBId}
          onChange={(e) => setMemberBId(e.target.value)}
          aria-label="Select member B"
          style={{
            width: "100%",
            height: "28px",
            fontSize: "11px",
            padding: "0 6px",
            borderRadius: "4px",
            border: "1px solid var(--border)",
            background: "var(--card)",
            color: memberBId ? "var(--foreground)" : "var(--muted-foreground)",
            fontFamily: "inherit",
          }}
        >
          <option value="">Member B…</option>
          {optionsForB.map((m) => (
            <option key={m.id} value={m.id}>
              {m.firstName} {m.lastName}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleAdd}
          disabled={!canAdd || addMut.isPending}
          style={{
            width: "100%",
            height: "28px",
            fontSize: "11px",
            fontWeight: 600,
            fontFamily: "inherit",
            borderRadius: "4px",
            border: "1px solid var(--border)",
            background: canAdd && !addMut.isPending ? "var(--card)" : "transparent",
            color: canAdd && !addMut.isPending ? "var(--foreground)" : "var(--muted-foreground)",
            cursor: canAdd && !addMut.isPending ? "pointer" : "not-allowed",
            transition: "all 150ms ease",
            opacity: addMut.isPending ? 0.6 : 1,
          }}
          onMouseEnter={(e) => {
            if (!canAdd || addMut.isPending) return;
            e.currentTarget.style.background = "var(--card-hover, var(--accent))";
            e.currentTarget.style.borderColor = "var(--border-strong, var(--border))";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = canAdd ? "var(--card)" : "transparent";
            e.currentTarget.style.borderColor = "var(--border)";
          }}
        >
          {addMut.isPending ? "Adding…" : "Add pair"}
        </button>
      </div>

      {/* Existing pairs list */}
      {pairs.length === 0 ? (
        <p
          style={{
            fontSize: "11px",
            color: "var(--muted-foreground)",
            fontStyle: "italic",
            margin: 0,
          }}
        >
          (none)
        </p>
      ) : (
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "flex",
            flexDirection: "column",
            gap: "4px",
          }}
        >
          {pairs.map((pair) => (
            <li
              key={pair.id}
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
              <span
                style={{
                  flex: 1,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {pair.memberA.firstName} {pair.memberA.lastName}
                <span
                  style={{
                    color: "var(--muted-foreground)",
                    margin: "0 4px",
                  }}
                >
                  ·
                </span>
                {pair.memberB.firstName} {pair.memberB.lastName}
              </span>
              <button
                type="button"
                onClick={() => removeMut.mutate({ pairId: pair.id })}
                disabled={removeMut.isPending}
                aria-label={`Remove avoidance pair: ${pair.memberA.firstName} ${pair.memberA.lastName} and ${pair.memberB.firstName} ${pair.memberB.lastName}`}
                style={{
                  background: "none",
                  border: "none",
                  cursor: removeMut.isPending ? "not-allowed" : "pointer",
                  color: "var(--muted-foreground)",
                  padding: "0",
                  display: "flex",
                  alignItems: "center",
                  flexShrink: 0,
                  marginLeft: "4px",
                }}
                onMouseEnter={(e) => {
                  if (!removeMut.isPending)
                    e.currentTarget.style.color = "var(--destructive)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = "var(--muted-foreground)";
                }}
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
