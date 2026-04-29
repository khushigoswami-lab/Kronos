"use client";

import Link from "next/link";
import { Monitor } from "lucide-react";

export function MobileFallback({ theme }: { theme: "dark" | "light" }) {
  return (
    <div
      className={`editor-root ${theme === "light" ? "editor-light" : ""}`}
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
      }}
    >
      <div style={{ maxWidth: 380, textAlign: "center" }}>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: "50%",
            background: "var(--raised)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 20,
            color: "var(--selection)",
          }}
        >
          <Monitor size={28} />
        </div>
        <h1
          style={{
            fontSize: 20,
            fontWeight: 700,
            color: "var(--text-primary)",
            marginBottom: 8,
          }}
        >
          Desktop required
        </h1>
        <p
          style={{
            fontSize: 14,
            color: "var(--text-secondary)",
            lineHeight: 1.6,
            marginBottom: 20,
          }}
        >
          The Layouts editor is built for precise drag-and-drop work that
          doesn&apos;t translate to touch. Open this page on a laptop or
          desktop with a viewport at least 1024px wide.
        </p>
        <Link
          href="/traffic-lights"
          style={{
            display: "inline-block",
            padding: "8px 16px",
            background: "var(--selection)",
            color: "#FFFFFF",
            textDecoration: "none",
            fontSize: 13,
            fontWeight: 600,
            borderRadius: 4,
          }}
        >
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
