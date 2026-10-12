"use client";

import { useEffect, useRef, useState } from "react";
import { Lock, Unlock } from "lucide-react";
import type { ResolvedAssignment } from "@/types/seating";
import { isEditable, sortMembersByDisplayName } from "@/lib/seating/seat-editor-logic";
import { isInactiveSeatHolder } from "@/lib/seating/member-status";

type Member = { id: string; firstName: string; lastName: string };

type RoleOption = { id: string; name: string; slug: string; allowMultiple: boolean };

type SeatEditorProps = {
  seatNumber: number | null;
  assignment: ResolvedAssignment | null;
  open: boolean;
  isDraft: boolean;
  activeMembers: Member[];
  /** IDs of members that already have a seat assigned */
  seatedMemberIds: string[];
  /** Active roles available to lock onto this seat */
  roles: RoleOption[];
  /** IDs of roles already ROLE_LOCKED in current assignments */
  lockedRoleIds: string[];
  onAssign: (seatNumber: number, memberId: string) => void | Promise<void>;
  onClear: (seatNumber: number) => void | Promise<void>;
  onRoleLock: (seatNumber: number, roleId: string, roleName: string, roleSlug: string) => void | Promise<void>;
  onLockToggle?: (seatNumber: number) => void | Promise<void>;
  isSaving?: boolean;
  disabled?: boolean;
  onClose: () => void;
};

export function SeatEditor({
  seatNumber,
  assignment,
  open,
  isDraft,
  activeMembers,
  seatedMemberIds,
  roles,
  lockedRoleIds,
  onAssign,
  onClear,
  onRoleLock,
  onLockToggle,
  isSaving = false,
  disabled = false,
  onClose,
}: SeatEditorProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const busy = saving || isSaving || disabled;
  const close = () => { if (!saving && !isSaving && !savingRef.current) onClose(); };
  const persist = async (operation: () => void | Promise<void>) => {
    if (busy || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await operation();
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Failed to save this seat. Please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  useEffect(() => {
    if (open) {
      dialogRef.current?.focus();
      setSelectedRoleId(""); // reset role picker each time editor opens or seat changes
      setError(null);
    }
  }, [open, seatNumber]);

  if (!open || seatNumber === null) return null;

  const padded = String(seatNumber).padStart(3, "0");
  const type = assignment?.assignmentType ?? "EMPTY";
  const editable = assignment ? isEditable(assignment, isDraft) : isDraft;
  const isLocked = type === "PERSON_LOCKED" || type === "ROLE_LOCKED";

  const name = assignment?.member
    ? `${assignment.member.firstName} ${assignment.member.lastName}`
    : assignment?.role?.name ?? "—";

  const hasAssignedMember = assignment?.member != null;
  const removesInactive = isInactiveSeatHolder(assignment?.member ?? null);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 40,
        pointerEvents: "none",
      }}
      onClick={close}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Seat ${padded} editor`}
        tabIndex={-1}
        style={{
          position: "fixed",
          bottom: "24px",
          left: "50%",
          transform: "translateX(-50%)",
          background: "var(--card)",
          border: "1px solid var(--border-strong, var(--border))",
          borderRadius: "8px",
          padding: "12px 16px",
          minWidth: "260px",
          maxWidth: "340px",
          width: "calc(100vw - 48px)",
          boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
          pointerEvents: "auto",
          zIndex: 41,
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === "Escape") close(); }}
      >
        {/* ── Header row ── */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "6px",
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
              fontSize: "10px",
              color: "var(--muted-foreground)",
              letterSpacing: "0.08em",
            }}
          >
            Seat {padded}
          </span>
          <button
            onClick={close}
            disabled={saving || isSaving}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--muted-foreground)",
              fontSize: "16px",
              lineHeight: 1,
              padding: "0 2px",
            }}
            aria-label="Close seat editor"
          >
            ×
          </button>
        </div>

        {/* ── Current occupant name ── */}
        <p
          style={{
            fontFamily: "var(--font-display, 'Fraunces', serif)",
            fontSize: "15px",
            fontWeight: 500,
            color: "var(--foreground)",
            margin: "0 0 4px 0",
            letterSpacing: "-0.01em",
          }}
        >
          {name}
        </p>

        {/* ── Clear status badge indicator ── */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "12px", flexWrap: "wrap" }}>
          {type === "PERSON_LOCKED" ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "10px",
                fontWeight: 600,
                color: "#FFFFFF",
                background: "var(--seating-lock, #D97706)",
                padding: "2px 7px",
                borderRadius: "4px",
                letterSpacing: "0.02em",
              }}
            >
              <Lock size={11} strokeWidth={2.4} />
              Member Locked
            </span>
          ) : type === "ROLE_LOCKED" ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "10px",
                fontWeight: 600,
                color: "#FFFFFF",
                background: "var(--bni-red, #CF202E)",
                padding: "2px 7px",
                borderRadius: "4px",
                letterSpacing: "0.02em",
              }}
            >
              <Lock size={11} strokeWidth={2.4} />
              Role Locked
            </span>
          ) : hasAssignedMember ? (
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                fontSize: "10px",
                fontWeight: 500,
                color: "var(--foreground)",
                background: "var(--accent, rgba(0,0,0,0.06))",
                border: "1px solid var(--border)",
                padding: "2px 7px",
                borderRadius: "4px",
                letterSpacing: "0.02em",
              }}
            >
              <Unlock size={11} strokeWidth={2} />
              Member Unlocked
            </span>
          ) : (
            <span
              style={{
                fontSize: "10px",
                color: "var(--muted-foreground)",
                fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
              }}
            >
              Empty seat
            </span>
          )}

          {!isDraft && (
            <span
              style={{
                fontSize: "9px",
                fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                padding: "1px 5px",
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: "3px",
                color: "var(--muted-foreground)",
                letterSpacing: "0.08em",
              }}
            >
              Published
            </span>
          )}
        </div>

        {(saving || isSaving) && <p role="status" style={{ fontSize: "12px", margin: "6px 0" }}>Saving seating…</p>}
        {error && <p role="alert" style={{ fontSize: "12px", color: "var(--destructive, #b91c1c)", margin: "8px 0" }}>{error}</p>}
        {isLocked && !hasAssignedMember && <p style={{ fontSize: "12px", margin: "8px 0" }}>This legacy lock has no member. Unlock this seat to recover it.</p>}

        {/* ── Info-only mode: ROLE_LOCKED or published order ── */}
        {!editable && (
          <p
            style={{
              fontSize: "10px",
              color: "var(--text-subtle, var(--muted-foreground))",
              borderTop: "1px dashed var(--border)",
              paddingTop: "8px",
              margin: 0,
              fontStyle: "italic",
            }}
          >
            Create a draft on a desktop to edit seating.
          </p>
        )}

        {/* ── Edit controls ── */}
        {editable && (
          <div style={{ borderTop: "1px solid var(--border)", paddingTop: "10px" }}>
            {removesInactive && <p style={{ fontSize: "12px", margin: "0 0 10px" }}>Clear this seat or choose an ACTIVE replacement. The inactive occupant and any seat lock are removed together in one save. A replacement already seated elsewhere leaves that seat empty.</p>}
            {/* Explicit Lock / Unlock Member action */}
            {(hasAssignedMember || isLocked) && !removesInactive && onLockToggle && (
              <div style={{ marginBottom: "10px" }}>
                {isLocked ? (
                  <div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void persist(() => onLockToggle(seatNumber))}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        width: "100%",
                        padding: "7px 10px",
                        borderRadius: "5px",
                        border: "1px solid var(--seating-lock, #D97706)",
                        background: "rgba(217, 119, 6, 0.08)",
                        color: "var(--seating-lock, #D97706)",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        transition: "all 120ms ease",
                      }}
                    >
                      <Unlock size={14} strokeWidth={2.2} />
                      {hasAssignedMember ? "Unlock Member" : "Unlock Seat"}
                    </button>
                    <p
                      style={{
                        fontSize: "10px",
                        color: "var(--muted-foreground)",
                        margin: "4px 0 0 0",
                        textAlign: "center",
                      }}
                    >
                      Member is fixed. Unlock to allow moving or shuffling.
                    </p>
                  </div>
                ) : type === "FREE" ? (
                  <div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void persist(() => onLockToggle(seatNumber))}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "6px",
                        width: "100%",
                        padding: "7px 10px",
                        borderRadius: "5px",
                        border: "1px solid var(--border-strong, var(--border))",
                        background: "var(--card)",
                        color: "var(--foreground)",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                        fontFamily: "inherit",
                        transition: "all 120ms ease",
                      }}
                    >
                      <Lock size={14} strokeWidth={2.2} />
                      Lock Member to Seat
                    </button>
                    <p
                      style={{
                        fontSize: "10px",
                        color: "var(--muted-foreground)",
                        margin: "4px 0 0 0",
                        textAlign: "center",
                      }}
                    >
                      Lock to keep this member fixed in this seat during Shuffle.
                    </p>
                  </div>
                ) : null}
              </div>
            )}

            {/* Inactive occupants can be cleared together with their lock. */}
            {hasAssignedMember && (!isLocked || removesInactive) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void persist(() => onClear(seatNumber))}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  padding: "6px 8px",
                  marginBottom: "8px",
                  borderRadius: "5px",
                  border: "1px solid var(--destructive, #b91c1c)",
                  background: "transparent",
                  color: "var(--destructive, #b91c1c)",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer",
                  fontFamily: "inherit",
                  letterSpacing: "0.02em",
                }}
              >
                Clear seat
              </button>
            )}

            {/* ── Role-lock subsection ── */}
            {roles.length > 0 && !isLocked && !removesInactive && (
              <div style={{ marginBottom: "10px" }}>
                <label
                  htmlFor="seat-role-select"
                  style={{
                    display: "block",
                    fontSize: "9px",
                    fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                    letterSpacing: "0.08em",
                    color: "var(--muted-foreground)",
                    textTransform: "uppercase",
                    margin: "0 0 5px 0",
                  }}
                >
                  Lock role
                </label>
                <select
                  id="seat-role-select"
                  value={selectedRoleId}
                  disabled={busy}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  style={{
                    display: "block",
                    width: "100%",
                    height: "26px",
                    background: "var(--card)",
                    border: "1px solid var(--border)",
                    borderRadius: "4px",
                    fontSize: "12px",
                    color: "var(--foreground)",
                    marginBottom: "5px",
                    padding: "0 6px",
                    fontFamily: "inherit",
                    cursor: "pointer",
                  }}
                >
                  <option value="">— pick role —</option>
                  {[...roles]
                    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
                    .map((r) => {
                      const alreadyLocked = !r.allowMultiple && lockedRoleIds.includes(r.id);
                      return (
                        <option key={r.id} value={r.id} disabled={alreadyLocked}>
                          {r.name}{alreadyLocked ? " (already assigned)" : ""}
                        </option>
                      );
                    })}
                </select>
                <button
                  type="button"
                  disabled={!selectedRoleId || busy}
                  onClick={() => {
                    if (!selectedRoleId || seatNumber === null) return;
                    const role = roles.find((r) => r.id === selectedRoleId);
                    if (!role) return;
                    void persist(() => onRoleLock(seatNumber, role.id, role.name, role.slug));
                  }}
                  style={{
                    display: "block",
                    width: "100%",
                    padding: "5px 8px",
                    borderRadius: "4px",
                    border: "1px solid var(--bni-red, #CF202E)",
                    background: "transparent",
                    color: selectedRoleId
                      ? "var(--bni-red, #CF202E)"
                      : "var(--muted-foreground)",
                    fontSize: "12px",
                    fontWeight: 600,
                    fontFamily: "inherit",
                    cursor: selectedRoleId ? "pointer" : "default",
                    opacity: selectedRoleId ? 1 : 0.45,
                    transition: "color 100ms ease, background 100ms ease",
                    letterSpacing: "0.02em",
                  }}
                  onMouseEnter={(e) => {
                    if (selectedRoleId) {
                      e.currentTarget.style.background = "rgba(207,32,46,0.08)";
                      e.currentTarget.style.color = "var(--bni-red, #CF202E)";
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (selectedRoleId) {
                      e.currentTarget.style.background = "transparent";
                      e.currentTarget.style.color = "";
                    }
                  }}
                >
                  Lock
                </button>
              </div>
            )}

            {/* Member picker section */}
            {isLocked && !removesInactive ? (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: "6px",
                  background: "rgba(217, 119, 6, 0.08)",
                  border: "1px dashed var(--seating-lock, #D97706)",
                  marginTop: "8px",
                  marginBottom: "8px",
                }}
              >
                <p
                  style={{
                    margin: 0,
                    fontSize: "11px",
                    color: "var(--seating-lock, #D97706)",
                    fontWeight: 500,
                    lineHeight: 1.4,
                  }}
                >
                  This member is locked to Seat {padded}. To reassign or clear this seat, click &ldquo;Unlock Member&rdquo; above.
                </p>
              </div>
            ) : (
              <>
                {/* Member picker label */}
                <p
                  style={{
                    fontSize: "9px",
                    fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                    letterSpacing: "0.08em",
                    color: "var(--muted-foreground)",
                    textTransform: "uppercase",
                    margin: "0 0 6px 0",
                  }}
                >
                  {hasAssignedMember ? "Change to…" : "Assign member"}
                </p>

            {/* Scrollable member list */}
            <div
              style={{
                maxHeight: "240px",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "1px",
              }}
            >
              {activeMembers.length === 0 && (
                <p
                  style={{
                    fontSize: "11px",
                    color: "var(--muted-foreground)",
                    fontStyle: "italic",
                    padding: "4px 0",
                    margin: 0,
                  }}
                >
                  No active members found.
                </p>
              )}
              {sortMembersByDisplayName(activeMembers).map((m) => {
                const alreadySeated = seatedMemberIds.includes(m.id);
                const isCurrentOccupant = assignment?.member?.id === m.id;
                // exclude current occupant from "already seated" — they are already in this seat
                const showSeatedBadge = alreadySeated && !isCurrentOccupant;

                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={busy || isCurrentOccupant}
                    onClick={() => void persist(() => onAssign(seatNumber, m.id))}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      width: "100%",
                      textAlign: "left",
                      padding: "5px 8px",
                      borderRadius: "4px",
                      border: isCurrentOccupant
                        ? "1px solid var(--bni-red, #CF202E)"
                        : "1px solid transparent",
                      background: isCurrentOccupant
                        ? "rgba(207,32,46,0.08)"
                        : "transparent",
                      color: "var(--foreground)",
                      fontSize: "10px",
                      fontFamily: "inherit",
                      cursor: busy || isCurrentOccupant ? "not-allowed" : "pointer",
                      opacity: busy ? 0.55 : 1,
                      transition: "background 100ms ease, border-color 100ms ease",
                    }}
                    onMouseEnter={(e) => {
                      if (!busy && !isCurrentOccupant) {
                        e.currentTarget.style.background = "var(--accent, rgba(207,32,46,0.06))";
                        e.currentTarget.style.borderColor = "var(--border)";
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!busy && !isCurrentOccupant) {
                        e.currentTarget.style.background = "transparent";
                        e.currentTarget.style.borderColor = "transparent";
                      }
                    }}
                  >
                    <span>
                      {m.firstName} {m.lastName}
                    </span>
                    {showSeatedBadge && (
                      <span
                        style={{
                          fontSize: "9px",
                          fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                          letterSpacing: "0.06em",
                          color: "var(--muted-foreground)",
                        }}
                      >
                        seated
                      </span>
                    )}
                    {isCurrentOccupant && (
                      <span
                        style={{
                          fontSize: "9px",
                          fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                          letterSpacing: "0.06em",
                          color: "var(--bni-red, #CF202E)",
                        }}
                      >
                        here
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    )}
      </div>
    </div>
  );
}
