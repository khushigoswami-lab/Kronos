"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { useSeatingOrders, useRestoreOrder } from "@/hooks/useSeating";

type HistoryPanelProps = {
  chapterId: string;
  open: boolean;
  onClose: () => void;
  hasDraft: boolean;
  expectedUpdatedAt?: string;
  disabled?: boolean;
};

function formatDate(dateStr: string | null): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function HistoryPanel({
  chapterId,
  open,
  onClose,
  hasDraft,
  expectedUpdatedAt,
  disabled = false,
}: HistoryPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  const { data, isLoading, error } = useSeatingOrders(chapterId);
  const restoreMut = useRestoreOrder(chapterId);

  // Focus trap: focus panel when opened
  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  const orders = data?.data ?? [];

  return (
    <>
      {/* Backdrop */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 48,
          background: "rgba(0,0,0,0.35)",
        }}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Seating history"
        tabIndex={-1}
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: "300px",
          zIndex: 49,
          background: "var(--card)",
          borderLeft: "1px solid var(--border)",
          display: "flex",
          flexDirection: "column",
          boxShadow: "-4px 0 24px rgba(0,0,0,0.25)",
          outline: "none",
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 16px",
            borderBottom: "1px solid var(--border)",
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-display, 'Fraunces', serif)",
              fontSize: "16px",
              fontWeight: 500,
              color: "var(--foreground)",
            }}
          >
            Seating History
          </span>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--muted-foreground)",
              padding: "4px",
              lineHeight: 1,
              fontSize: "18px",
              fontFamily: "inherit",
              borderRadius: "4px",
            }}
            aria-label="Close history panel"
          >
            ×
          </button>
        </div>

        {/* Body */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "12px 0",
          }}
        >
          {isLoading && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "32px 16px",
                gap: "8px",
                color: "var(--muted-foreground)",
              }}
            >
              <Loader2
                className="animate-spin"
                style={{ width: 16, height: 16 }}
              />
              <span
                style={{
                  fontFamily: "var(--font-mono, 'Geist Mono', monospace)",
                  fontSize: "11px",
                }}
              >
                Loading history…
              </span>
            </div>
          )}

          {error && (
            <div
              style={{
                padding: "16px",
                color: "var(--destructive)",
                fontSize: "12px",
              }}
            >
              Failed to load history.
            </div>
          )}

          {!isLoading && !error && orders.length === 0 && (
            <div
              style={{
                padding: "32px 16px",
                textAlign: "center",
                color: "var(--muted-foreground)",
                fontSize: "12px",
              }}
            >
              No published orders yet.
            </div>
          )}

          {restoreMut.error && (
            <p role="alert" className="px-4 py-2 text-sm text-destructive">
              {restoreMut.error.message}
            </p>
          )}

          {!isLoading &&
            !error &&
            orders.map((order) => {
              const isRestoring =
                restoreMut.isPending && restoreMut.variables?.orderId === order.id;

              return (
                <div
                  key={order.id}
                  style={{
                    padding: "10px 16px",
                    borderBottom: "1px solid var(--border)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  {/* Month label */}
                  <span
                    style={{
                      fontFamily: "var(--font-display, 'Fraunces', serif)",
                      fontSize: "14px",
                      fontWeight: 500,
                      color: "var(--foreground)",
                    }}
                  >
                    {order.monthLabel ?? "Untitled"}
                  </span>

                  {/* Meta row */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span
                      style={{
                        fontFamily:
                          "var(--font-mono, 'Geist Mono', monospace)",
                        fontSize: "10px",
                        color: "var(--muted-foreground)",
                      }}
                    >
                      {formatDate(order.publishedAt)} · {order._count.assignments} seats
                    </span>

                    <div style={{ position: "relative" }}>
                      <button
                        type="button"
                        disabled={disabled || hasDraft || restoreMut.isPending}
                        title={
                          hasDraft
                            ? "Reset draft first"
                            : "Restore this arrangement as a new draft"
                        }
                        onClick={() => {
                          restoreMut.mutate({ orderId: order.id, expectedUpdatedAt }, {
                            onSuccess: () => onClose(),
                          });
                        }}
                        style={{
                          fontFamily: "inherit",
                          fontSize: "11px",
                          fontWeight: 600,
                          padding: "4px 10px",
                          borderRadius: "4px",
                          border: "1px solid var(--bni-red, #CF202E)",
                          background: hasDraft
                            ? "transparent"
                            : "var(--bni-red, #CF202E)",
                          color: hasDraft
                            ? "var(--muted-foreground)"
                            : "white",
                          cursor:
                            disabled || hasDraft || restoreMut.isPending
                              ? "not-allowed"
                              : "pointer",
                          opacity: isRestoring ? 0.7 : 1,
                          transition: "all 150ms ease",
                          display: "flex",
                          alignItems: "center",
                          gap: "4px",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {isRestoring && (
                          <Loader2
                            className="animate-spin"
                            style={{ width: 10, height: 10 }}
                          />
                        )}
                        Restore
                      </button>
                    </div>
                  </div>

                  {/* Draft exists hint */}
                  {hasDraft && (
                    <span
                      style={{
                        fontFamily:
                          "var(--font-mono, 'Geist Mono', monospace)",
                        fontSize: "9px",
                        color: "var(--muted-foreground)",
                        fontStyle: "italic",
                      }}
                    >
                      Reset draft first to restore
                    </span>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </>
  );
}
