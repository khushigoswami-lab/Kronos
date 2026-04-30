"use client";

import { useEffect, useMemo, useState } from "react";
import "./editor-theme.css";
import { EditorToolbar } from "./components/EditorToolbar";
import { EditorLeftRail } from "./components/EditorLeftRail";
import { MobileFallback } from "./components/MobileFallback";
import { EditorCanvas } from "./components/EditorCanvas";
import { EditorRightRail } from "./components/EditorRightRail";
import { defaultLayoutDocument, defaultLayoutName } from "@/lib/ppt/layout-defaults";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { useEditorTool, type EditorTool } from "./hooks/useEditorTool";
import { useLayoutDocument } from "./hooks/useLayoutDocument";
import { ChapterAssetsProvider } from "./lib/assets-context";

const MIN_DESKTOP_WIDTH = 1024;
const THEME_STORAGE_KEY = "kronos.editor-theme";
const ACTIVE_LAYOUT_STORAGE_KEY = "kronos.editor-active-layout";
type EditorTheme = "dark" | "light";

type CurrentUser = { id: string; role: string; chapterId: string | null };

export type LibraryItem = {
  templateKey: TemplateKey;
  name: string;
  document: MasterLayoutDocument;
};

export function LayoutsEditor({ currentUser }: { currentUser: CurrentUser }) {
  const [theme, setTheme] = useState<EditorTheme>("dark");
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);
  const [activeKey, setActiveKey] = useState<TemplateKey>("multi_person");
  // Photo count preview is capped at 8 — practical max-per-slide for
  // Kronos layouts. Larger meetings paginate at generation time.
  const [previewCount, setPreviewCountRaw] = useState<number>(8);
  const setPreviewCount = (n: number) => setPreviewCountRaw(Math.max(2, Math.min(8, n)));
  const { tool, setTool } = useEditorTool();
  void currentUser; // currentUser will scope save endpoints in MR-2c.

  // Pre-populate the library with the 26 factory defaults until MR-2c
  // wires the real /api/master-layout list. These are exactly what Phase
  // B's seed migration creates per chapter, so admins see real content.
  const library = useMemo<LibraryItem[]>(
    () =>
      TEMPLATE_KEYS.map((key) => ({
        templateKey: key,
        name: defaultLayoutName(key),
        document: defaultLayoutDocument(key),
      })),
    [],
  );

  const activeItem = library.find((l) => l.templateKey === activeKey) ?? library[0];

  useEffect(() => {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (storedTheme === "light" || storedTheme === "dark") setTheme(storedTheme);

    const storedActive = window.localStorage.getItem(ACTIVE_LAYOUT_STORAGE_KEY);
    if (storedActive && (TEMPLATE_KEYS as readonly string[]).includes(storedActive)) {
      setActiveKey(storedActive as TemplateKey);
    }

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

  const handleSelectLayout = (key: TemplateKey) => {
    setActiveKey(key);
    window.localStorage.setItem(ACTIVE_LAYOUT_STORAGE_KEY, key);
  };

  if (viewportWidth !== null && viewportWidth < MIN_DESKTOP_WIDTH) {
    return <MobileFallback theme={theme} />;
  }

  return (
    <ChapterAssetsProvider>
      <div
        className={`editor-root ${theme === "light" ? "editor-light" : ""}`}
        style={{ height: "100vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
      >
        {/* The session is keyed by activeKey so useLayoutDocument re-initializes
            with the new document on layout switch. MR-2c replaces this with
            stateful loading + autosave against /api/master-layout. */}
        <LayoutSession
          key={activeKey}
          initialDocument={activeItem.document}
          layoutName={activeItem.name}
          theme={theme}
          onToggleTheme={toggleTheme}
          library={library}
          activeKey={activeKey}
          onSelectLayout={handleSelectLayout}
          activeTool={tool}
          onSelectTool={setTool}
          previewCount={previewCount}
          onPreviewCountChange={setPreviewCount}
        />
      </div>
    </ChapterAssetsProvider>
  );
}

// Per-active-layout container: owns the document state so the header,
// canvas and right rail can all read undo/redo / isDirty / mutators from
// a single source. Re-mounted by parent on layout switch via `key`.
function LayoutSession({
  initialDocument,
  layoutName,
  theme,
  onToggleTheme,
  library,
  activeKey,
  onSelectLayout,
  activeTool,
  onSelectTool,
  previewCount,
  onPreviewCountChange,
}: {
  initialDocument: MasterLayoutDocument;
  layoutName: string;
  theme: EditorTheme;
  onToggleTheme: () => void;
  library: LibraryItem[];
  activeKey: TemplateKey;
  onSelectLayout: (key: TemplateKey) => void;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
}) {
  const docState = useLayoutDocument(initialDocument);

  return (
    <>
      <EditorToolbar
        theme={theme}
        onToggleTheme={onToggleTheme}
        layoutName={layoutName}
        canUndo={docState.canUndo}
        canRedo={docState.canRedo}
        onUndo={docState.undo}
        onRedo={docState.redo}
        isDirty={docState.isDirty}
      />
      <div style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0 }}>
        <EditorLeftRail
          library={library}
          activeKey={activeKey}
          onSelect={onSelectLayout}
        />
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            minWidth: 0,
          }}
        >
          <EditorCanvas
            theme={theme}
            document={docState}
            activeTool={activeTool}
            onSelectTool={onSelectTool}
            previewCount={previewCount}
          />
        </div>
        <EditorRightRail
          document={docState}
          previewCount={previewCount}
          onPreviewCountChange={onPreviewCountChange}
        />
      </div>
    </>
  );
}
