"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import "./editor-theme.css";
import { EditorToolbar } from "./components/EditorToolbar";
import { EditorLeftRail } from "./components/EditorLeftRail";
import { MobileFallback } from "./components/MobileFallback";
import { EditorCanvas } from "./components/EditorCanvas";
import { EditorRightRail } from "./components/EditorRightRail";
import { NewLayoutDialog } from "./components/NewLayoutDialog";
import { StarterThemeGallery } from "./components/StarterThemeGallery";
import { TEMPLATE_KEYS, type TemplateKey } from "@/lib/ppt/template-slots";
import { SLIDE_W_INCHES, SLIDE_H_INCHES, type MasterLayoutDocument } from "@/lib/ppt/master-layout";
import { useEditorTool, type EditorTool } from "./hooks/useEditorTool";
import { useLayoutDocument } from "./hooks/useLayoutDocument";
import { useLayoutLibrary, type LayoutLibrary } from "./hooks/useLayoutLibrary";
import { useChapterTheme } from "./hooks/useChapterTheme";
import type { ChapterThemeData, ThemeSaveStatus } from "./hooks/useChapterTheme";
import { useApplyActiveLayout } from "./hooks/useApplyActiveLayout";
import { useTargetLayout } from "./hooks/useTargetLayout";
import type { ApiError, LayoutFull, LayoutListEntry } from "./lib/api-client";
import { ChapterAssetsProvider } from "./lib/assets-context";
import { nextDuplicateLayoutName } from "./lib/duplicate-layout-name";
import { parseTemplateKeyFromName } from "./lib/template-key-parse";
import { openDraftPreviewWindow } from "./open-draft-preview-window";
import { publishSavedLayoutSelection } from "./lib/publish-layout-selection";
import { managedLayoutCompatibleSlides, managedLayoutInitialSelection } from "./lib/managed-layout-selection";
import {
  initialSlideManagerTargetSelection,
  resolveSlideManagerOrigin,
  type SlideManagerOrigin,
} from "./lib/slide-manager-context";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useChapter } from "@/hooks/useChapters";
import { actorCacheScope } from "@/lib/authorization/cache-scope";
import { useSlideDefinitions } from "@/hooks/useSlideDefinitions";
import { usePptLayoutOption } from "@/hooks/usePptLayoutOption";
import { getPptLayoutOptionMeta } from "@/lib/ppt/layout-options";
import type { SlideTargetSelection } from "./components/SlideTargetDropdown";

import {
  ChevronRight,
  ChevronLeft,
  Sliders,
  FolderOpen,
} from "lucide-react";
import { usePresentation } from "./hooks/usePresentation";
import { PresentationCanvas } from "./components/PresentationCanvas";
import { PresentationLeftRail } from "./components/PresentationLeftRail";
import { PresentationRightRail } from "./components/PresentationRightRail";

const MIN_DESKTOP_WIDTH = 1024;
const THEME_STORAGE_KEY = "kronos.editor-theme";
const ACTIVE_LAYOUT_ID_STORAGE_KEY_PREFIX = "kronos.editor-active-layout-id";
const LEFT_COLLAPSED_KEY = "kronos.editor-left-collapsed";
const RIGHT_COLLAPSED_KEY = "kronos.editor-right-collapsed";

function activeLayoutStorageKey(chapterId: string | null | undefined): string {
  return chapterId
    ? `${ACTIVE_LAYOUT_ID_STORAGE_KEY_PREFIX}:${chapterId}`
    : ACTIVE_LAYOUT_ID_STORAGE_KEY_PREFIX;
}
type EditorTheme = "dark" | "light";

type CurrentUser = {
  id: string;
  role: string;
  chapterId: string | null;
  permissionRevision?: string | null;
  designations?: string[];
};

export type LibraryItem = LayoutListEntry & {
  templateKey: TemplateKey | null;
  isActive: boolean;
  targetScope?: "ALL" | "MEMBER_SLIDES" | "STATIC_SLIDES";
};

export function resolveListTemplateKey(
  layout: Pick<LayoutListEntry, "name" | "templateKey">,
): TemplateKey | null {
  return layout.templateKey ?? parseTemplateKeyFromName(layout.name);
}

export function resolveInitialLayoutSelection({
  requestedId,
  requestedIdConsumed,
  activeId,
  layoutIds,
  storedId,
  welcomeId,
}: {
  requestedId: string | null | undefined;
  requestedIdConsumed: boolean;
  activeId: string | null;
  layoutIds: readonly string[];
  storedId: string | null;
  welcomeId: string | null;
}): { activeId: string | null; consumeRequestedId: boolean } {
  if (requestedId && !requestedIdConsumed && layoutIds.includes(requestedId)) {
    return { activeId: requestedId, consumeRequestedId: true };
  }
  if (activeId && layoutIds.includes(activeId)) {
    return { activeId, consumeRequestedId: false };
  }
  const fallback = storedId && layoutIds.includes(storedId)
    ? storedId
    : (welcomeId ?? layoutIds[0] ?? null);
  return { activeId: fallback, consumeRequestedId: false };
}

export function LayoutsEditor({
  currentUser,
  initialSlideLabel,
  initialLayoutId,
  slideManagerOrigin,
  onBack,
}: {
  currentUser: CurrentUser;
  initialSlideLabel?: string;
  initialLayoutId?: string;
  slideManagerOrigin?: SlideManagerOrigin | null;
  onBack?: () => void;
}) {
  const isSuperAdmin = currentUser.role === "SUPER_ADMIN";
  const isChapterAdmin = currentUser.role === "CHAPTER_ADMIN";
  const isShowrunner = (currentUser.designations ?? []).includes("showrunner");
  const canEditLayouts = isSuperAdmin || isChapterAdmin || isShowrunner;
  const [theme, setTheme] = useState<EditorTheme>(() => {
    if (typeof window !== "undefined") {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === "dark" || stored === "light") return stored;
    }
    return "light";
  });
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);
  const [activeId, setActiveId] = useState<string | null>(initialLayoutId ?? null);
  const consumedInitialLayoutRequestRef = useRef<string | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<"presentation" | "layouts">("layouts");
  const [leftRailCollapsed, setLeftRailCollapsed] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem(LEFT_COLLAPSED_KEY) === "true";
    }
    return false;
  });
  const [rightRailCollapsed, setRightRailCollapsed] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem(RIGHT_COLLAPSED_KEY) === "true";
    }
    return false;
  });

  const toggleLeftRail = useCallback(() => {
    setLeftRailCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LEFT_COLLAPSED_KEY, String(next));
      }
      return next;
    });
  }, []);

  const toggleRightRail = useCallback(() => {
    setRightRailCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(RIGHT_COLLAPSED_KEY, String(next));
      }
      return next;
    });
  }, []);

  const [previewCount, setPreviewCountRaw] = useState<number>(8);
  const setPreviewCount = (n: number) =>
    setPreviewCountRaw(Math.max(1, Math.min(8, n)));
  const [resetCounter, setResetCounter] = useState(0);
  const { tool, setTool } = useEditorTool();

  const { selectedChapterId, selectedChapter } = useChapterContext();
  const chapterId = selectedChapterId ?? currentUser.chapterId;
  const chapterQuery = useChapter(chapterId ?? "");
  const pptLayoutOption = usePptLayoutOption(chapterId);
  const chapterTheme = useChapterTheme(chapterId);
  const publishedLayoutId =
    chapterQuery.data?.data.activeMasterLayoutId ?? selectedChapter?.activeMasterLayoutId ?? null;
  const publishedDocument =
    chapterQuery.data?.data.activeLayoutSnapshot ?? null;

  const layoutLibraryScope = actorCacheScope(currentUser, chapterId);
  const library = useLayoutLibrary(chapterId, layoutLibraryScope);
  const presentation = usePresentation(chapterId);

  // When launched from Slide Manager, force Presentation Deck mode
  useEffect(() => {
    if (initialSlideLabel) {
      setWorkspaceMode("presentation");
    }
  }, [initialSlideLabel]);

  // Auto-select or auto-create a presentation matching initialSlideLabel
  const [slideAutoSelectDone, setSlideAutoSelectDone] = useState(false);
  const [needsInitialSlide, setNeedsInitialSlide] = useState(false);

  // Reset when the slide label changes (user opens a different slide)
  useEffect(() => {
    setSlideAutoSelectDone(false);
    setNeedsInitialSlide(false);
  }, [initialSlideLabel]);

  useEffect(() => {
    if (!initialSlideLabel || slideAutoSelectDone) return;
    if (presentation.isLoading) return;
    const match = presentation.presentations.find(
      (p) => p.name.toLowerCase() === initialSlideLabel.toLowerCase()
    );
    if (match) {
      presentation.selectPresentation(match.id)
        .then(() => setSlideAutoSelectDone(true))
        .catch(() => setSlideAutoSelectDone(true)); // stop retrying on error
    } else {
      presentation.createPresentation(initialSlideLabel)
        .then(() => {
          setNeedsInitialSlide(true); // signal to add slide after activePresentation updates
          setSlideAutoSelectDone(true);
        })
        .catch(() => setSlideAutoSelectDone(true)); // stop retrying on error
    }
  }, [initialSlideLabel, presentation.isLoading, presentation.presentations, slideAutoSelectDone]);

  // Add initial blank slide AFTER activePresentation has updated to the newly created one
  // (avoids stale closure issue where addSlide() would operate on old presentation)
  useEffect(() => {
    if (!needsInitialSlide) return;
    if (!presentation.activePresentation) return;
    if (presentation.activePresentation.name.toLowerCase() !== (initialSlideLabel ?? "").toLowerCase()) return;
    if (presentation.activePresentation.slides.length > 0) {
      setNeedsInitialSlide(false);
      return;
    }
    presentation.addSlide();
    setNeedsInitialSlide(false);
  }, [needsInitialSlide, presentation.activePresentation, initialSlideLabel]);


  const items: LibraryItem[] = useMemo(
    () =>
      library.layouts.map((l) => ({
        ...l,
        templateKey: resolveListTemplateKey(l),
        isActive: l.id === publishedLayoutId,
      })),
    [library.layouts, publishedLayoutId],
  );

  useEffect(() => {
    if (library.status.kind !== "ready" || library.loadedScope !== layoutLibraryScope) return;
    const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const requestedId = initialLayoutId || urlParams?.get("layoutId");
    const requestKey = requestedId ? `${chapterId ?? "none"}:${requestedId}` : null;
    const stored =
      typeof window !== "undefined"
        ? window.localStorage.getItem(activeLayoutStorageKey(chapterId))
        : null;
    const matched = stored ? library.layouts.find((l) => l.id === stored) : undefined;
    const welcomeLayout = library.layouts.find((l) => resolveListTemplateKey(l) === "welcome");
    const selection = resolveInitialLayoutSelection({
      requestedId,
      requestedIdConsumed: requestKey !== null && consumedInitialLayoutRequestRef.current === requestKey,
      activeId,
      layoutIds: library.layouts.map((layout) => layout.id),
      storedId: matched?.id ?? null,
      welcomeId: welcomeLayout?.id ?? null,
    });
    if (selection.consumeRequestedId && requestKey) {
      consumedInitialLayoutRequestRef.current = requestKey;
    }
    if (selection.activeId !== activeId) {
      setActiveId(selection.activeId);
    }
  }, [library.status.kind, library.loadedScope, library.layouts, activeId, initialLayoutId, chapterId, layoutLibraryScope]);

  const activeFull: LayoutFull | null = activeId
    ? (library.getCached(activeId) ?? null)
    : null;

  // Deck generation gives every concrete preset precedence over the chapter's
  // custom snapshot. Keep the editor header on that same source of truth so
  // selecting or saving a layout cannot imply that it is currently exported.
  const currentPptLayoutLabel = useMemo(() => {
    const option = pptLayoutOption.data?.pptLayoutOption ?? "CUSTOM";
    if (option !== "CUSTOM") return getPptLayoutOptionMeta(option).label;
    const applied = library.layouts.find((layout) => layout.id === publishedLayoutId);
    return applied?.name ?? "No custom layout applied";
  }, [library.layouts, pptLayoutOption.data?.pptLayoutOption, publishedLayoutId]);

  const currentPptLayoutIsCustom =
    (pptLayoutOption.data?.pptLayoutOption ?? "CUSTOM") === "CUSTOM";

  const [loadingActiveError, setLoadingActiveError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeId) return;
    if (library.getCached(activeId)) {
      setLoadingActiveError(null);
      return;
    }
    setLoadingActiveError(null);
    let isCancelled = false;
    library
      .ensureLoaded(activeId)
      .catch((err) => {
        if (isCancelled) return;
        const msg = (err as ApiError)?.message ?? "Failed to load layout";
        console.error("Failed to load active layout:", err);
        setLoadingActiveError(msg);
        // Fall back to first available layout if current one fails
        const fallback = library.layouts.find((l) => l.id !== activeId);
        if (fallback) {
          setActiveId(fallback.id);
        }
      });
    return () => {
      isCancelled = true;
    };
  }, [activeId, library.ensureLoaded, library.getCached, library.layouts]);

  // Sync photo count with active layout's own slot configuration
  useEffect(() => {
    if (!activeFull?.document) return;
    const photoSlot = activeFull.document.slots.find((s) => s.kind === "photo_grid");
    if (photoSlot && "photoCount" in photoSlot && typeof photoSlot.photoCount === "number") {
      setPreviewCountRaw(photoSlot.photoCount);
    } else if (
      activeFull.document.templateKey === "single_person" ||
      activeFull.document.templateKey === "side_by_side" ||
      activeFull.document.templateKey === "presenter_card" ||
      activeFull.document.templateKey === "champion" ||
      activeFull.document.templateKey === "sponsor"
    ) {
      setPreviewCountRaw(1);
    } else if (activeFull.document.templateKey === "multi_person") {
      setPreviewCountRaw(8);
    } else {
      setPreviewCountRaw(1);
    }
  }, [activeFull?.id, activeFull?.document]);

  useEffect(() => {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (storedTheme === "light" || storedTheme === "dark") setTheme(storedTheme);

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

  const handleSelectLayout = (id: string) => {
    setActiveId(id);
    window.localStorage.setItem(activeLayoutStorageKey(chapterId), id);
  };

  const masterLayoutsList = useMemo(() => {
    return library.layouts
      .map((l) => {
        const cached = library.getCached(l.id);
        return cached ? { id: l.id, name: l.name, document: cached.document } : null;
      })
      .filter(Boolean) as { id: string; name: string; document: MasterLayoutDocument }[];
  }, [library.layouts, library]);

  const masterLayoutsMap = useMemo(() => {
    const map: Record<string, MasterLayoutDocument> = {};
    for (const l of masterLayoutsList) {
      map[l.id] = l.document;
    }
    return map;
  }, [masterLayoutsList]);

  const handleExportPPTX = async () => {
    if (!presentation.activePresentation) return;
    toast.loading("Generating PowerPoint presentation...", { id: "export-ppt" });
    try {
      const res = await fetch(
        `/api/presentations/${presentation.activePresentation.id}/export`,
        { method: "POST" }
      );
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${presentation.activePresentation.name.replace(/[^a-zA-Z0-9_-]/g, "_")}.pptx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("PowerPoint downloaded successfully!", { id: "export-ppt" });
    } catch (err) {
      toast.error("Failed to export PPTX presentation", { id: "export-ppt" });
    }
  };

  if (viewportWidth !== null && viewportWidth < MIN_DESKTOP_WIDTH) {
    return <MobileFallback theme={theme} />;
  }

  if (workspaceMode === "presentation") {
    return (
      <ChapterAssetsProvider chapterId={chapterId}>
        <div
          className={`editor-root ${theme === "light" ? "editor-light" : ""}`}
          style={{ height: "100vh", display: "flex", flexDirection: "column", overflow: "hidden" }}
        >
          <EditorToolbar
            theme={theme}
            onToggleTheme={toggleTheme}
            layoutName={presentation.activePresentation?.name ?? "Presentation Deck"}
            canUndo={presentation.canUndo}
            canRedo={presentation.canRedo}
            onUndo={presentation.undo}
            onRedo={presentation.redo}
            isDirty={presentation.isDirty}
            onSave={presentation.savePresentation}
            saveStatus={presentation.saveStatus}
            activeTool={tool}
            onSelectTool={setTool}
            workspaceMode={workspaceMode}
            onWorkspaceModeChange={setWorkspaceMode}
            onExportPPTX={handleExportPPTX}
            onBack={onBack}
          />
          <div style={{ flex: 1, display: "flex", overflow: "hidden", position: "relative" }}>
            <PresentationLeftRail
              presentation={presentation}
              masterLayouts={masterLayoutsList}
              collapsed={leftRailCollapsed}
              onToggleCollapse={toggleLeftRail}
            />
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                minWidth: 0,
                position: "relative",
              }}
            >
              {leftRailCollapsed && (
                <button
                  type="button"
                  onClick={() => setLeftRailCollapsed(false)}
                  className="editor-floating-toggle editor-floating-toggle-left"
                  title="Expand Slide Deck sidebar"
                  aria-label="Expand Slide Deck sidebar"
                >
                  <ChevronRight size={14} color="#3b82f6" />
                  <span>Slide Deck</span>
                </button>
              )}
              {rightRailCollapsed && (
                <button
                  type="button"
                  onClick={() => setRightRailCollapsed(false)}
                  className="editor-floating-toggle editor-floating-toggle-right"
                  title="Expand Edit Properties sidebar"
                  aria-label="Expand Edit Properties sidebar"
                >
                  <Sliders size={14} color="#3b82f6" />
                  <span>Edit Properties</span>
                  <ChevronLeft size={14} />
                </button>
              )}
              <PresentationCanvas
                theme={theme}
                presentation={presentation}
                activeTool={tool}
                onSelectTool={setTool}
                masterLayouts={masterLayoutsMap}
                chapterTheme={chapterTheme.theme}
              />
            </div>
            <PresentationRightRail
              presentation={presentation}
              masterLayouts={masterLayoutsList}
              chapterId={chapterId}
              collapsed={rightRailCollapsed}
              onToggleCollapse={toggleRightRail}
              onInsertImage={(url) => {
                presentation.addElement({
                  id: `img-${Date.now()}`,
                  type: "image",
                  bbox: { x: 4.6, y: 2.2, w: 4, h: 3 },
                  url,
                });
              }}
            />
          </div>
        </div>
      </ChapterAssetsProvider>
    );
  }

  if (library.status.kind === "loading") {
    return <FullScreenStatus theme={theme}>Loading slides…</FullScreenStatus>;
  }
  if (library.status.kind === "error") {
    return (
      <FullScreenStatus theme={theme}>
        Couldn&rsquo;t load slides: {library.status.message}
      </FullScreenStatus>
    );
  }

  const hasActive = activeFull && activeFull.id === activeId;
  const hasLayouts = library.layouts.length > 0;

  if (!hasLayouts) {
    return (
      <ChapterAssetsProvider chapterId={chapterId}>
        <EmptyLibrary
          theme={theme}
          chapterId={chapterId}
          onCreate={async ({ name, document }) => {
            const created = await library.createNew({ name, document });
            handleSelectLayout(created.id);
          }}
          onThemeCloned={(cloned) => {
            if (!library.addExisting(cloned)) return;
            handleSelectLayout(cloned.id);
          }}
        />
      </ChapterAssetsProvider>
    );
  }

  if (!hasActive) {
    if (loadingActiveError) {
      return (
        <FullScreenStatus theme={theme}>
          <div style={{ textAlign: "center", maxWidth: 420, padding: 24 }}>
            <p style={{ marginBottom: 16, color: "var(--text-primary, #FFFFFF)" }}>
              Couldn&rsquo;t load layout: {loadingActiveError}
            </p>
            {library.layouts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  window.localStorage.removeItem(activeLayoutStorageKey(chapterId));
                  if (library.layouts[0]) setActiveId(library.layouts[0].id);
                }}
                style={{
                  padding: "8px 18px",
                  background: "#2563EB",
                  color: "#FFFFFF",
                  border: "none",
                  borderRadius: 6,
                  cursor: "pointer",
                  fontSize: 13,
                  fontWeight: 600,
                }}
              >
                Open First Available Layout
              </button>
            )}
          </div>
        </FullScreenStatus>
      );
    }
    return <FullScreenStatus theme={theme}>Loading layout…</FullScreenStatus>;
  }

  return (
    <ChapterAssetsProvider chapterId={chapterId}>
      <div
        className={`editor-root ${theme === "light" ? "editor-light" : ""}`}
        style={{
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <LayoutSession
          key={`${chapterId ?? "none"}:${activeFull.id}:${resetCounter}`}
          activeFull={activeFull}
          theme={theme}
          onToggleTheme={toggleTheme}
          items={items}
          onSelectLayout={handleSelectLayout}
          activeTool={tool}
          onSelectTool={setTool}
          previewCount={previewCount}
          onPreviewCountChange={setPreviewCount}
          library={library}
          onResetActiveSession={() => setResetCounter((n) => n + 1)}
          chapterId={chapterId}
          chapterSlug={
            chapterQuery.data?.data.id === chapterId
              ? chapterQuery.data.data.slug
              : null
          }
          chapterName={selectedChapter?.name ?? null}
          currentPptLayoutLabel={currentPptLayoutLabel}
          currentPptLayoutIsCustom={currentPptLayoutIsCustom}
          publishedLayoutId={publishedLayoutId}
          publishedDocument={publishedDocument}
          chapterTheme={chapterTheme.theme}
          themeSaveStatus={chapterTheme.saveStatus}
          onThemeUpdate={chapterTheme.update}
          onThemeSave={chapterTheme.save}
          workspaceMode={workspaceMode}
          onWorkspaceModeChange={setWorkspaceMode}
          leftRailCollapsed={leftRailCollapsed}
          onToggleLeftRail={toggleLeftRail}
          rightRailCollapsed={rightRailCollapsed}
          onToggleRightRail={toggleRightRail}
          onExpandLeftRail={() => setLeftRailCollapsed(false)}
          onExpandRightRail={() => setRightRailCollapsed(false)}
          onBack={onBack}
          slideManagerOrigin={slideManagerOrigin}
          canEditLayouts={canEditLayouts}
        />
      </div>
    </ChapterAssetsProvider>
  );
}

// Empty-library landing — what admins see on a fresh chapter or after
// clicking Clear library. Leads with the starter-theme gallery (MR-D) so
// the first thing a new chapter sees is 5 ready-made palettes plus a
// "Start from blank" escape hatch, instead of a blank canvas prompt.
// Nothing here creates a MasterLayout row until the admin explicitly picks
// one — see StarterThemeGallery's header comment.
export function EmptyLibrary({
  theme,
  chapterId,
  onCreate,
  onThemeCloned,
}: {
  theme: EditorTheme;
  chapterId: string | null;
  onCreate: (input: { name: string; document?: MasterLayoutDocument }) => Promise<void>;
  onThemeCloned: (layout: LayoutFull) => void;
}) {
  const [showDialog, setShowDialog] = useState(false);
  return (
    <>
      <div
        className={`editor-root ${theme === "light" ? "editor-light" : ""}`}
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "var(--canvas-backdrop)",
          flexDirection: "column",
          padding: "48px 24px",
          boxSizing: "border-box",
        }}
      >
        <StarterThemeGallery
          chapterId={chapterId}
          onThemeCloned={onThemeCloned}
          onStartBlank={() => setShowDialog(true)}
        />
      </div>
      {showDialog ? (
        <NewLayoutDialog
          onClose={() => setShowDialog(false)}
          onSubmit={onCreate}
        />
      ) : null}
    </>
  );
}


function FullScreenStatus({
  children,
  theme,
}: {
  children: React.ReactNode;
  theme: EditorTheme;
}) {
  return (
    <div
      className={`editor-root ${theme === "light" ? "editor-light" : ""}`}
      style={{
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--canvas-backdrop)",
        color: "var(--text-secondary)",
        fontSize: 14,
      }}
    >
      {children}
    </div>
  );
}

// Per-active-layout container: owns the document state so the header,
// canvas and right rail can all read undo/redo / isDirty / mutators from
// a single source. Re-mounted by parent on layout switch via `key`.
function LayoutSession({
  activeFull,
  theme,
  onToggleTheme,
  items,
  onSelectLayout,
  activeTool,
  onSelectTool,
  previewCount,
  onPreviewCountChange,
  library,
  onResetActiveSession,
  chapterId,
  chapterSlug,
  chapterName,
  currentPptLayoutLabel,
  currentPptLayoutIsCustom,
  publishedLayoutId,
  publishedDocument,
  chapterTheme,
  themeSaveStatus,
  onThemeUpdate,
  onThemeSave,
  workspaceMode,
  onWorkspaceModeChange,
  leftRailCollapsed = false,
  onToggleLeftRail,
  rightRailCollapsed = false,
  onToggleRightRail,
  onExpandLeftRail,
  onExpandRightRail,
  onBack,
  slideManagerOrigin,
  canEditLayouts = true,
}: {
  activeFull: LayoutFull;
  theme: EditorTheme;
  onToggleTheme: () => void;
  items: LibraryItem[];
  onSelectLayout: (id: string) => void;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  previewCount: number;
  onPreviewCountChange: (n: number) => void;
  library: LayoutLibrary;
  onResetActiveSession: () => void;
  chapterId: string | null;
  chapterSlug: string | null;
  chapterName: string | null;
  currentPptLayoutLabel: string;
  currentPptLayoutIsCustom: boolean;
  publishedLayoutId: string | null;
  publishedDocument: MasterLayoutDocument | null;
  chapterTheme: ChapterThemeData | null;
  themeSaveStatus: ThemeSaveStatus;
  onThemeUpdate: (patch: Partial<ChapterThemeData>) => void;
  onThemeSave: () => void;
  workspaceMode: "presentation" | "layouts";
  onWorkspaceModeChange: (mode: "presentation" | "layouts") => void;
  leftRailCollapsed?: boolean;
  onToggleLeftRail?: () => void;
  rightRailCollapsed?: boolean;
  onToggleRightRail?: () => void;
  onExpandLeftRail?: () => void;
  onExpandRightRail?: () => void;
  onBack?: () => void;
  slideManagerOrigin?: SlideManagerOrigin | null;
  canEditLayouts?: boolean;
}) {
  const docState = useLayoutDocument(activeFull.document);
  const applyLayout = useApplyActiveLayout(chapterId);
  const targetLayoutMutation = useTargetLayout(chapterId);
  const { data: slideDefsResp } = useSlideDefinitions(chapterId);
  const slides = useMemo(() => slideDefsResp?.data ?? [], [slideDefsResp?.data]);
  const compatibleSlides = useMemo(() => managedLayoutCompatibleSlides(docState.doc, slides), [docState.doc, slides]);
  const resolvedSlideManagerOrigin = useMemo(
    () =>
      resolveSlideManagerOrigin({
        origin: slideManagerOrigin,
        currentChapterId: chapterId,
        currentChapterSlug: chapterSlug,
        slides,
        layoutIds: library.layouts.map((layout) => layout.id),
        activeLayoutId: activeFull.id,
      }),
    [activeFull.id, chapterId, chapterSlug, library.layouts, slideManagerOrigin, slides],
  );
  const initialOriginSelection = useMemo(
    () => initialSlideManagerTargetSelection(resolvedSlideManagerOrigin),
    [resolvedSlideManagerOrigin],
  );
  const initialOriginSelectionKey = initialOriginSelection
    ? `${chapterId}:${activeFull.id}:${resolvedSlideManagerOrigin?.slide.id}:${resolvedSlideManagerOrigin?.slide.slideKey}`
    : null;
  const appliedOriginSelectionRef = useRef<string | null>(null);

  const [targetSelection, setTargetSelection] = useState<SlideTargetSelection>({
    scope: "ALL",
    selectedSlideKeys: [],
  });

  // A valid Slide Manager launch focuses its one originating owned slide once.
  // This only changes editor state; Save and Apply remain explicit user actions.
  // Ordinary library navigation keeps the persisted target-scope behavior below.
  useEffect(() => {
    if (!slides.length) return;
    if (initialOriginSelection && initialOriginSelectionKey) {
      if (appliedOriginSelectionRef.current !== initialOriginSelectionKey) {
        setTargetSelection(initialOriginSelection);
        appliedOriginSelectionRef.current = initialOriginSelectionKey;
      }
      return;
    }
    appliedOriginSelectionRef.current = null;
    const managedSelection = managedLayoutInitialSelection(activeFull.document, resolvedSlideManagerOrigin, slides);
    if (managedSelection) {
      const alreadyApplied = slides.filter((slide) =>
        managedSelection.selectedSlideKeys.includes(slide.slideKey) && slide.masterLayoutId === activeFull.id,
      );
      setTargetSelection(alreadyApplied.length && !resolvedSlideManagerOrigin
        ? { scope: "CUSTOM", selectedSlideKeys: alreadyApplied.map((slide) => slide.slideKey) }
        : managedSelection);
      return;
    }
    const targetedKeys = slides
      .filter((s) => s.masterLayoutId === activeFull.id)
      .map((s) => s.slideKey);

    const memberKeys = slides.filter((s) => s.slideType !== "STATIC").map((s) => s.slideKey);
    const staticKeys = slides.filter((s) => s.slideType === "STATIC").map((s) => s.slideKey);

    const isAllMember =
      memberKeys.length > 0 &&
      targetedKeys.length === memberKeys.length &&
      memberKeys.every((k) => targetedKeys.includes(k));
    const isAllStatic =
      staticKeys.length > 0 &&
      targetedKeys.length === staticKeys.length &&
      staticKeys.every((k) => targetedKeys.includes(k));
    const isAll = targetedKeys.length === slides.length;

    if (isAll) {
      setTargetSelection({ scope: "ALL", selectedSlideKeys: slides.map((s) => s.slideKey) });
    } else if (isAllMember) {
      setTargetSelection({ scope: "MEMBER_SLIDES", selectedSlideKeys: memberKeys });
    } else if (isAllStatic) {
      setTargetSelection({ scope: "STATIC_SLIDES", selectedSlideKeys: staticKeys });
    } else if (targetedKeys.length > 0) {
      setTargetSelection({ scope: "CUSTOM", selectedSlideKeys: targetedKeys });
    } else {
      // Default to ALL if no specific override set
      setTargetSelection({ scope: "ALL", selectedSlideKeys: slides.map((s) => s.slideKey) });
    }
  }, [activeFull.id, activeFull.document, initialOriginSelection, initialOriginSelectionKey, resolvedSlideManagerOrigin, slides]);

  const handleTargetSelectionChange = (newSel: SlideTargetSelection) => {
    setTargetSelection(newSel);
  };

  const handleSelectLayoutWithAutoSave = useCallback(
    (id: string) => {
      if (id === activeFull.id) return;
      onSelectLayout(id);
    },
    [activeFull.id, onSelectLayout],
  );

  const duplicateLayoutAndSelect = useCallback(
    async (
      id: string,
      newName: string,
      options: { swallowError?: boolean } = {},
    ) => {
      try {
        const created = await library.duplicate(id, newName);
        if (created) handleSelectLayoutWithAutoSave(created.id);
        return created;
      } catch (err) {
        toast.error(
          (err as { message?: string })?.message ?? "Failed to duplicate layout",
        );
        if (options.swallowError) return null;
        throw err;
      }
    },
    [handleSelectLayoutWithAutoSave, library],
  );

  // PowerPoint Slide Deck keyboard shortcuts (Up/Down arrow navigation, Cmd+D duplicate)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const currentIndex = items.findIndex((x) => x.id === activeFull.id);
        if (currentIndex < 0) return;
        let nextIndex = currentIndex;
        if (e.key === "ArrowUp" && currentIndex > 0) {
          nextIndex = currentIndex - 1;
        } else if (e.key === "ArrowDown" && currentIndex < items.length - 1) {
          nextIndex = currentIndex + 1;
        }
        if (nextIndex !== currentIndex) {
          e.preventDefault();
          const targetItem = items[nextIndex];
          if (targetItem) {
            void handleSelectLayoutWithAutoSave(targetItem.id);
          }
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        void (async () => {
          const newName = nextDuplicateLayoutName(
            library.layouts.map((layout) => layout.name),
            activeFull.name,
          );
          await duplicateLayoutAndSelect(activeFull.id, newName, {
            swallowError: true,
          });
        })();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    items,
    activeFull,
    library,
    duplicateLayoutAndSelect,
    handleSelectLayoutWithAutoSave,
  ]);

  // Save handler — reset transient save status whenever the doc moves so
  // a "Saved" pip clears as soon as the admin starts editing again.
  useEffect(() => {
    if (
      library.saveStatus.kind === "saved" ||
      library.saveStatus.kind === "error" ||
      library.saveStatus.kind === "stale"
    ) {
      // Auto-clear after a tick if the doc gets dirty again.
      if (docState.isDirty) library.resetSaveStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docState.isDirty]);

  const autoSaveDocTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onSave = async () => {
    if (autoSaveDocTimerRef.current) {
      clearTimeout(autoSaveDocTimerRef.current);
      autoSaveDocTimerRef.current = null;
    }
    const saved = await library.saveDocument(activeFull.id, docState.doc);
    onThemeSave();
    docState.markSaved();
    return saved;
  };

  useEffect(() => {
    if (docState.isDirty) {
      if (autoSaveDocTimerRef.current) clearTimeout(autoSaveDocTimerRef.current);
      autoSaveDocTimerRef.current = setTimeout(() => {
        void onSave().catch((error) => {
          toast.error((error as { message?: string })?.message ?? "Failed to save layout");
        });
      }, 1500);
    }
    return () => {
      if (autoSaveDocTimerRef.current) clearTimeout(autoSaveDocTimerRef.current);
    };
  }, [docState.isDirty, docState.doc]);

  // Image tool has no drag-to-create preview (there's no asset picked yet
  // when the drag starts) — instead, picking or uploading an asset in the
  // right rail's Uploads panel drops it in at a sensible default size,
  // centered on the slide, then hands control back to the select tool so
  // the admin can immediately drag/resize it into place.
  const onInsertImage = (assetId: string) => {
    const w = 3;
    const h = 2;
    const id = `el-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    docState.addElement({
      id,
      type: "image",
      bbox: { x: (SLIDE_W_INCHES - w) / 2, y: (SLIDE_H_INCHES - h) / 2, w, h },
      assetId,
    });
    docState.setSelection(id);
    onSelectTool("select");
  };

  const decoratedItems = useMemo(
    () =>
      items.map((i) =>
        i.id === activeFull.id
          ? {
            ...i,
            targetScope:
              targetSelection.scope === "CUSTOM" ? "ALL" : targetSelection.scope,
          }
          : i,
      ),
    [items, activeFull.id, targetSelection],
  );

  const previewSlide = useMemo(() => {
    if (resolvedSlideManagerOrigin && compatibleSlides.some(slide => slide.id === resolvedSlideManagerOrigin.slide.id)) {
      return resolvedSlideManagerOrigin.slide;
    }
    const templateKey = activeFull.document.templateKey ?? parseTemplateKeyFromName(activeFull.name);
    return (
      compatibleSlides.find((slide) => slide.masterLayoutId === activeFull.id) ??
      compatibleSlides.find((slide) => templateKey !== null && (slide.effectiveTemplateKey || slide.templateKey) === templateKey) ??
      null
    );
  }, [activeFull.document.templateKey, activeFull.id, activeFull.name, resolvedSlideManagerOrigin, compatibleSlides]);
  const resolvedOriginBack = resolvedSlideManagerOrigin
    ? () => window.location.assign(resolvedSlideManagerOrigin.returnHref)
    : onBack;

  const previewDraft = useCallback(async () => {
    if (!chapterId || !previewSlide) return;
    // Open synchronously so normal popup policy permits the result window;
    // the image is supplied only after the POST returns its in-memory render.
    const previewWindow = openDraftPreviewWindow();
    if (!previewWindow) {
      toast.error("Preview window was blocked. Allow pop-ups and try again.");
      return;
    }
    try {
      const response = await fetch(
        `/api/ppt/preview-slide/${encodeURIComponent(previewSlide.slideKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "image/png" },
          body: JSON.stringify({
            chapterId,
            slideId: previewSlide.id,
            document: docState.doc,
            previewMode: "draft",
          }),
        },
      );
      if (!response.ok) {
        const error = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(error.error ?? `Preview failed (HTTP ${response.status})`);
      }
      const url = URL.createObjectURL(await response.blob());
      previewWindow.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      previewWindow?.close();
      toast.error((error as { message?: string })?.message ?? "Draft preview failed");
    }
  }, [chapterId, docState.doc, previewSlide]);

  const matchingDocument = (snapshot: MasterLayoutDocument | null | undefined) =>
    snapshot != null && JSON.stringify(snapshot) === JSON.stringify(activeFull.document);
  const selectedTargets = compatibleSlides.filter((slide) =>
    targetSelection.scope === "ALL"
      ? true
      : targetSelection.scope === "MEMBER_SLIDES"
      ? slide.slideType !== "STATIC"
      : targetSelection.scope === "STATIC_SLIDES"
        ? slide.slideType === "STATIC"
        : targetSelection.selectedSlideKeys.includes(slide.slideKey),
  );
  const savedDocumentIsApplied = targetSelection.scope === "ALL" && !activeFull.document.meta?.managedLayout
    ? currentPptLayoutIsCustom && publishedLayoutId === activeFull.id && matchingDocument(publishedDocument)
    : selectedTargets.length > 0 && selectedTargets.every((slide) =>
        slide.masterLayoutId === activeFull.id && matchingDocument(slide.appliedLayoutSnapshot),
      );

  return (
    <>
      <EditorToolbar
        docState={docState}
        theme={theme}
        onToggleTheme={onToggleTheme}
        layoutName={activeFull.name}
        layoutContext={{
          chapterName,
          currentPptLayoutLabel,
          applicationStatus: docState.isDirty
            ? "Unsaved"
            : savedDocumentIsApplied
              ? "Applied"
              : "Saved, not applied",
        }}
        canUndo={docState.canUndo}
        canRedo={docState.canRedo}
        onUndo={docState.undo}
        onRedo={docState.redo}
        isDirty={docState.isDirty}
        onSave={async () => {
          try { await onSave(); }
          catch (error) { toast.error((error as { message?: string })?.message ?? "Failed to save layout"); }
        }}
        saveStatus={library.saveStatus}
        activeTool={activeTool}
        onSelectTool={onSelectTool}
        targetScope={targetSelection.scope === "CUSTOM" ? "ALL" : targetSelection.scope}
        onTargetScopeChange={(scope) => handleTargetSelectionChange({ scope, selectedSlideKeys: [] })}
        slides={compatibleSlides}
        targetSelection={targetSelection}
        onTargetSelectionChange={handleTargetSelectionChange}
        workspaceMode={workspaceMode}
        onWorkspaceModeChange={onWorkspaceModeChange}
        onApplyToAllSlides={
          chapterId
            ? async () => {
                try {
                  const saved = docState.isDirty ? await onSave() : await library.ensureLoaded(activeFull.id);
                  const applied = await publishSavedLayoutSelection({
                    layout: saved,
                    selection: targetSelection,
                    applyDefault: (input) => applyLayout.mutateAsync(input),
                    applyTargets: (input) => targetLayoutMutation.mutateAsync(input),
                  });
                  if (applied === "CHAPTER_DEFAULT") {
                    toast.success(`"${saved.name}" is now the chapter default. Individual slide layouts are retained.`);
                  } else {
                    toast.success(`"${saved.name}" is applied to the selected slides.`);
                  }
                } catch (error) {
                  toast.error((error as { message?: string })?.message ?? "Failed to apply layout");
                }
              }
            : undefined
        }
        onPreviewDraft={chapterId && previewSlide ? previewDraft : undefined}
        onBack={resolvedOriginBack}
      />
      <div style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0, position: "relative" }}>
        <EditorLeftRail
          items={decoratedItems}
          activeId={activeFull.id}
          onSelect={handleSelectLayoutWithAutoSave}
          canApplyToAllSlides={Boolean(chapterId) && canEditLayouts}
          creationTemplateKey={resolvedSlideManagerOrigin?.slide.effectiveTemplateKey || resolvedSlideManagerOrigin?.slide.templateKey}
          readOnly={!canEditLayouts}
          collapsed={leftRailCollapsed}
          onToggleCollapse={onToggleLeftRail}
          actions={{
            onCreate: async ({ name, document }) => {
              const created = await library.createNew({ name, document });
              handleSelectLayoutWithAutoSave(created.id);
            },
            onRename: async (id, name) => {
              await library.rename(id, name);
            },
            onCopy: async (id, newName) => {
              await duplicateLayoutAndSelect(id, newName);
            },
            onApplyToAllSlides: async (id, name) => {
              const saved = id === activeFull.id && docState.isDirty
                ? await onSave()
                : await library.ensureLoaded(id);
              const result = await publishSavedLayoutSelection({
                layout: saved,
                selection: { scope: "ALL", selectedSlideKeys: [] },
                applyDefault: (request) => applyLayout.mutateAsync(request),
                applyTargets: (request) => targetLayoutMutation.mutateAsync(request),
              });
              toast.success(result === "CHAPTER_DEFAULT"
                ? `"${name}" is now the chapter default.`
                : `"${name}" applied to its compatible slides.`);
            },
            onArchive: async (id) => {
              await library.archive(id);
              // If we just archived the active layout, fall back to the
              // first remaining one (the parent's effect will pick a
              // sensible new active when items[] changes).
              if (id === activeFull.id) {
                const next = items.find((i) => i.id !== id);
                if (next) onSelectLayout(next.id);
              }
            },
            onResetToFactory: async (id) => {
              await library.resetToFactory(id);
              // The hook updated docCache + the list entry's updatedAt.
              // Bump the reset counter via parent callback so the keyed
              // LayoutSession remounts and useLayoutDocument re-initializes
              // with the fresh doc.
              if (id === activeFull.id) {
                onResetActiveSession();
              }
            },
            onClearLibrary: async () => {
              const r = await library.clearAllLayouts();
              return r;
            },
          }}
        />
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            minWidth: 0,
            position: "relative",
          }}
        >
          {leftRailCollapsed && (
            <button
              type="button"
              onClick={onExpandLeftRail}
              className="editor-floating-toggle editor-floating-toggle-left"
              title="Expand Slide Deck sidebar"
              aria-label="Expand Slide Deck sidebar"
            >
              <ChevronRight size={14} color="#3b82f6" />
              <span>Slide Deck</span>
            </button>
          )}
          {rightRailCollapsed && (
            <button
              type="button"
              onClick={onExpandRightRail}
              className="editor-floating-toggle editor-floating-toggle-right"
              title="Expand Edit Properties sidebar"
              aria-label="Expand Edit Properties sidebar"
            >
              <Sliders size={14} color="#3b82f6" />
              <span>Edit Properties</span>
              <ChevronLeft size={14} />
            </button>
          )}
          <EditorCanvas
            theme={theme}
            document={docState}
            activeTool={activeTool}
            onSelectTool={onSelectTool}
            previewCount={previewCount}
            chapterTheme={chapterTheme}
            onUpdateChapterTheme={onThemeUpdate}
            chapterId={chapterId}
          />
        </div>
        <EditorRightRail
          document={docState}
          previewCount={previewCount}
          onPreviewCountChange={onPreviewCountChange}
          chapterId={chapterId}
          chapterTheme={chapterTheme}
          themeSaveStatus={themeSaveStatus}
          onThemeUpdate={onThemeUpdate}
          onThemeSave={onThemeSave}
          showThemeTab={Boolean(chapterId)}
          activeTool={activeTool}
          onInsertImage={onInsertImage}
          collapsed={rightRailCollapsed}
          onToggleCollapse={onToggleRightRail}
        />
      </div>
    </>
  );
}

// Re-export so other modules can refer to the document type alias.
export type { MasterLayoutDocument };
