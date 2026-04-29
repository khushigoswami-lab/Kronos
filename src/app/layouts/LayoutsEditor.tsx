"use client";

import { useEffect, useState } from "react";
import "./editor-theme.css";
import { EditorToolbar } from "./components/EditorToolbar";
import { EditorLeftRail } from "./components/EditorLeftRail";
import { EditorRightRail } from "./components/EditorRightRail";
import { EditorCanvas } from "./components/EditorCanvas";
import { MobileFallback } from "./components/MobileFallback";

const MIN_DESKTOP_WIDTH = 1024;
const THEME_STORAGE_KEY = "kronos.editor-theme";
type EditorTheme = "dark" | "light";

type CurrentUser = { id: string; role: string; chapterId: string | null };

export function LayoutsEditor({ currentUser }: { currentUser: CurrentUser }) {
  const [theme, setTheme] = useState<EditorTheme>("dark");
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);
  // Stash for Phase A2.2 — list/save endpoints will scope by currentUser.chapterId.
  // Touch the var so lint doesn't flag it; the cost is ~zero.
  void currentUser;

  // Load persisted theme + track viewport width.
  useEffect(() => {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") setTheme(stored);

    const onResize = () => setViewportWidth(window.innerWidth);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const toggleTheme = () => {
    setTheme((t) => {
      const next: EditorTheme = t === "dark" ? "light" : "dark";
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
      return next;
    });
  };

  if (viewportWidth !== null && viewportWidth < MIN_DESKTOP_WIDTH) {
    return <MobileFallback theme={theme} />;
  }

  return (
    <div
      className={`editor-root ${theme === "light" ? "editor-light" : ""}`}
      style={{ height: "100vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
    >
      <EditorToolbar theme={theme} onToggleTheme={toggleTheme} />
      <div style={{ flex: 1, display: "flex", overflow: "hidden" }}>
        <EditorLeftRail />
        <EditorCanvas theme={theme} />
        <EditorRightRail />
      </div>
    </div>
  );
}
