"use client";

import { useEffect, useMemo, useState } from "react";
import "./editor-theme.css";
import { EditorToolbar } from "./components/EditorToolbar";
import { EditorLeftRail } from "./components/EditorLeftRail";
import { MobileFallback } from "./components/MobileFallback";
import { EditorWorkspace } from "./components/EditorWorkspace";
import { defaultLayoutDocument, defaultLayoutName } from "@/lib/ppt/layout-defaults";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { useEditorTool } from "./hooks/useEditorTool";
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
  // Pending asset insert: when admin clicks an asset thumbnail in the library,
  // we stage its id here. The active workspace consumes it in an effect to
  // add an image element at slide center, then clears the staging slot.
  const [pendingAssetId, setPendingAssetId] = useState<string | null>(null);
  void currentUser; // currentUser will scope save endpoints in A2.9.

  // Pre-populate the library with all 26 factory defaults until A2.4 wires
  // the API list. These are exactly what Phase B's seed migration creates
  // per chapter, so admins see real content from day one.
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
        <EditorToolbar
          theme={theme}
          onToggleTheme={toggleTheme}
          layoutName={activeItem.name}
        />
        <div style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0 }}>
          <EditorLeftRail
            library={library}
            activeKey={activeKey}
            onSelect={handleSelectLayout}
            activeTool={tool}
            onSelectTool={setTool}
            onInsertAsset={(assetId) => setPendingAssetId(assetId)}
          />
          {/* Re-mount workspace on activeKey change so useLayoutDocument re-initializes
              with the new document. A2.9 replaces this with stateful loading + autosave. */}
          <EditorWorkspace
            key={activeKey}
            theme={theme}
            initialDocument={activeItem.document}
            activeTool={tool}
            onSelectTool={setTool}
            previewCount={previewCount}
            onPreviewCountChange={setPreviewCount}
            pendingAssetId={pendingAssetId}
            onPendingAssetConsumed={() => setPendingAssetId(null)}
          />
        </div>
      </div>
    </ChapterAssetsProvider>
  );
}
