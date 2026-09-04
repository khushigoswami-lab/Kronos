"use client";

import { useEffect, useState } from "react";

// Active tool drives canvas behavior. "select" is the resting state — clicking
// elements selects them; clicking empty deselects. The other tools enter a
// drag-to-create flow: mousedown anchors a starting corner, mousemove draws
// a preview, mouseup commits the new element and snaps back to "select".

export const TOOLS = ["select", "rect", "text", "line", "ellipse", "image", "arrow", "table", "media"] as const;
export type EditorTool = (typeof TOOLS)[number];

const HOTKEYS: Record<string, EditorTool> = {
  v: "select",
  V: "select",
  r: "rect",
  R: "rect",
  t: "text",
  T: "text",
  l: "line",
  L: "line",
  o: "ellipse",
  O: "ellipse",
  i: "image",
  I: "image",
  a: "arrow",
  A: "arrow",
  b: "table",
  B: "table",
  m: "media",
  M: "media",
};

export function useEditorTool() {
  const [tool, setTool] = useState<EditorTool>("select");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Don't hijack typing in form fields.
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // Don't hijack modifier-bearing key combos (cmd+R is browser refresh, etc.).
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const next = HOTKEYS[e.key];
      if (next) setTool(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return { tool, setTool };
}
