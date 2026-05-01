"use client";

import { useEffect } from "react";

// Generic centered modal with a translucent backdrop. Used for +New and
// Copy dialogs. Esc to dismiss; click backdrop to dismiss; first input
// inside the dialog autofocuses via the form ref pattern.

export function Modal({
  title,
  onClose,
  children,
  width = 360,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.6)",
        backdropFilter: "blur(2px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          width,
          maxWidth: "calc(100vw - 32px)",
          maxHeight: "calc(100vh - 32px)",
          background: "var(--panel)",
          border: "1px solid var(--border)",
          borderRadius: 8,
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.4)",
          color: "var(--text-primary)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "12px 16px",
            borderBottom: "1px solid var(--border)",
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {title}
        </div>
        <div style={{ padding: 16, fontSize: 13 }}>{children}</div>
      </div>
    </div>
  );
}

export const modalInputStyle: React.CSSProperties = {
  background: "var(--raised)",
  border: "1px solid var(--border)",
  borderRadius: 4,
  padding: "6px 10px",
  color: "var(--text-primary)",
  fontSize: 13,
  fontFamily: "inherit",
  outline: "none",
  width: "100%",
  boxSizing: "border-box",
};

export function ModalActions({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "flex-end",
        gap: 8,
        marginTop: 16,
      }}
    >
      {children}
    </div>
  );
}

export function ModalButton({
  children,
  onClick,
  primary,
  disabled,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  primary?: boolean;
  disabled?: boolean;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: "6px 14px",
        borderRadius: 4,
        background: primary ? "var(--selection)" : "transparent",
        color: primary ? "#FFFFFF" : "var(--text-primary)",
        border: primary ? "none" : "1px solid var(--border-strong)",
        fontSize: 13,
        fontWeight: 500,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.5 : 1,
        fontFamily: "inherit",
      }}
    >
      {children}
    </button>
  );
}
