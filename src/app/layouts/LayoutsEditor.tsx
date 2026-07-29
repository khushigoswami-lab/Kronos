"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import type { LayoutFull, LayoutListEntry } from "./lib/api-client";
import { ChapterAssetsProvider } from "./lib/assets-context";
import { useChapterContext } from "@/contexts/ChapterContext";
import { useSlideDefinitions } from "@/hooks/useSlideDefinitions";
import type { SlideTargetSelection } from "./components/SlideTargetDropdown";

const MIN_DESKTOP_WIDTH = 1024;
const THEME_STORAGE_KEY = "kronos.editor-theme";
const ACTIVE_LAYOUT_ID_STORAGE_KEY = "kronos.editor-active-layout-id";
type EditorTheme = "dark" | "light";

type CurrentUser = { id: string; role: string; chapterId: string | null };

// LibraryItem now mirrors the DB list entry plus a derived templateKey for
// categorization in the left rail. Documents are loaded lazily by the
// LayoutSession when the user selects a layout.
export type LibraryItem = LayoutListEntry & {
  templateKey: TemplateKey | null;
  isActive: boolean;
  targetScope?: "ALL" | "MEMBER_SLIDES" | "STATIC_SLIDES";
};

export function LayoutsEditor({ currentUser }: { currentUser: CurrentUser }) {
  const [theme, setTheme] = useState<EditorTheme>("dark");
  const [viewportWidth, setViewportWidth] = useState<number | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  // Photo count preview is capped at 8 — practical max-per-slide for
  // Kronos layouts. Larger meetings paginate at generation time.
  const [previewCount, setPreviewCountRaw] = useState<number>(8);
  const setPreviewCount = (n: number) =>
    setPreviewCountRaw(Math.max(2, Math.min(8, n)));
  // Bumped after Reset-to-factory so the keyed LayoutSession remounts
  // with the fresh document the server returned, instead of the stale
  // copy in useLayoutDocument's history.
  const [resetCounter, setResetCounter] = useState(0);
  const { tool, setTool } = useEditorTool();
  // SUPER_ADMIN accounts aren't tied to a chapter (currentUser.chapterId is
  // null) — they manage theme/branding for whichever chapter is currently
  // selected via the app's chapter switcher. CHAPTER_ADMINs fall back to
  // their own assigned chapter.
  const { selectedChapterId, selectedChapter } = useChapterContext();
  const chapterId = selectedChapterId ?? currentUser.chapterId;
  const chapterTheme = useChapterTheme(chapterId);
  // Chapter branding (MR-C) — which layout is currently published, for the
  // "Active" badge. `selectedChapter` is already fetched by ChapterContext
  // (the app's chapter switcher) — reusing it here avoids firing a second,
  // redundant GET /api/chapters/:id just for this one field. ChapterContext
  // doesn't auto-refresh after a mutation elsewhere, so a successful "Apply
  // to all slides" also sets `optimisticActiveLayoutId` (below) so the badge
  // moves immediately without waiting on the context to re-fetch.
  const [optimisticActiveLayoutId, setOptimisticActiveLayoutId] = useState<
    string | null
  >(null);
  useEffect(() => {
    // Switching chapters (super admin) invalidates any optimistic override
    // from the previously-selected chapter.
    setOptimisticActiveLayoutId(null);
  }, [chapterId]);
  const publishedLayoutId =
    optimisticActiveLayoutId ?? selectedChapter?.activeMasterLayoutId ?? null;

  const library = useLayoutLibrary();

  // Decorate list entries with parsed templateKey for left-rail categorization.
  // Default layouts have predictable names ("Default — multi_person"); custom
  // layouts the admin creates carry their templateKey in `document.templateKey`
  // once loaded — until then they show as "Custom". Memoized so identity is
  // stable across renders that don't touch layouts/publishedLayoutId — the
  // left rail's own search/category memos key off this array's identity.
  const items: LibraryItem[] = useMemo(
    () =>
      library.layouts.map((l) => ({
        ...l,
        templateKey: parseTemplateKeyFromName(l.name),
        isActive: l.id === publishedLayoutId,
      })),
    [library.layouts, publishedLayoutId],
  );

  // Resolve the active layout — sticky-by-id from localStorage, falling
  // back to the first available layout once the list has loaded.
  useEffect(() => {
    if (library.status.kind !== "ready") return;
    if (activeId && library.layouts.some((l) => l.id === activeId)) return;
    const stored = window.localStorage.getItem(ACTIVE_LAYOUT_ID_STORAGE_KEY);
    const matched = stored && library.layouts.find((l) => l.id === stored);
    setActiveId(matched ? matched.id : (library.layouts[0]?.id ?? null));
  }, [library.status.kind, library.layouts, activeId]);

  // Derive the active layout's full document straight from the library
  // cache. Lazy-load on miss. Pulling from cache (vs. holding a separate
  // activeFull state) means cache updates from save / reset / rename
  // automatically flow through to the editor without manual re-fetching.
  const activeFull: LayoutFull | null = activeId
    ? (library.getCached(activeId) ?? null)
    : null;
  useEffect(() => {
    if (activeId && !library.getCached(activeId)) {
      library.ensureLoaded(activeId).catch(() => {
        // Per-doc errors surface via library.status; not fatal for the list.
      });
    }
  }, [activeId, library]);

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
    window.localStorage.setItem(ACTIVE_LAYOUT_ID_STORAGE_KEY, id);
  };

  if (viewportWidth !== null && viewportWidth < MIN_DESKTOP_WIDTH) {
    return <MobileFallback theme={theme} />;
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

  // Empty library (fresh chapter or just-cleared) — show a friendly
  // call-to-action with the + New dialog primed. No editor shell to
  // distract from the one action available: create your first layout.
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
            // The clone already happened server-side (StarterThemeGallery
            // posted it via api-client); fold the returned layout into the
            // local list/cache and select it — no extra list re-fetch.
            library.addExisting(cloned);
            handleSelectLayout(cloned.id);
          }}
        />
      </ChapterAssetsProvider>
    );
  }

  if (!hasActive) {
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
        {/* Re-mount the session whenever the active layout changes. The
            resetCounter forces a remount after Reset to factory so the
            doc state inside picks up the freshly-regenerated factory
            document instead of the stale snapshot the hook was created
            with. Regular saves do NOT remount (would clobber selection /
            undo stack). */}
        <LayoutSession
          key={`${activeFull.id}:${resetCounter}`}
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
          chapterTheme={chapterTheme.theme}
          themeSaveStatus={chapterTheme.saveStatus}
          onThemeUpdate={chapterTheme.update}
          onThemeSave={chapterTheme.save}
          onLayoutApplied={setOptimisticActiveLayoutId}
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

function parseTemplateKeyFromName(name: string): TemplateKey | null {
  // Default layouts ship as "Default — <templateKey>". Once the editor
  // pulls the document, doc.templateKey overrides this heuristic.
  const m = name.match(/^Default\s*[—-]\s*([a-z_]+)\s*$/i);
  if (!m) return null;
  const candidate = m[1].toLowerCase();
  return (TEMPLATE_KEYS as readonly string[]).includes(candidate)
    ? (candidate as TemplateKey)
    : null;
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
  chapterTheme,
  themeSaveStatus,
  onThemeUpdate,
  onThemeSave,
  onLayoutApplied,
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
  chapterTheme: ChapterThemeData | null;
  themeSaveStatus: ThemeSaveStatus;
  onThemeUpdate: (patch: Partial<ChapterThemeData>) => void;
  onThemeSave: () => void;
  // Chapter branding (MR-C) — notifies the parent so it can optimistically
  // move the "Active" badge without waiting on ChapterContext to re-fetch.
  onLayoutApplied: (layoutId: string) => void;
}) {
  const docState = useLayoutDocument(activeFull.document);
  const applyLayout = useApplyActiveLayout(chapterId);
  const targetLayoutMutation = useTargetLayout(chapterId);
  const { data: slideDefsResp } = useSlideDefinitions(chapterId);
  const slides = slideDefsResp?.data ?? [];

  const [targetSelection, setTargetSelection] = useState<SlideTargetSelection>({
    scope: "ALL",
    selectedSlideKeys: [],
  });

  // Hydrate targetSelection from database slide definitions when loaded or layout changes
  useEffect(() => {
    if (!slides.length) return;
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
  }, [slides, activeFull.id]);

  const handleTargetSelectionChange = (newSel: SlideTargetSelection) => {
    setTargetSelection(newSel);
    if (chapterId) {
      void targetLayoutMutation.mutateAsync({
        masterLayoutId: activeFull.id,
        scope: newSel.scope,
        selectedSlideKeys: newSel.selectedSlideKeys,
      }).catch((err) => {
        console.error("Failed to set target layout:", err);
        toast.error("Failed to update target slides");
      });
    }
  };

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
          const newName = `${activeFull.name} (Copy)`;
          const created = await library.duplicate(activeFull.id, newName);
          if (created) handleSelectLayoutWithAutoSave(created.id);
        })();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [items, activeFull, library]);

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

  const onSave = async () => {
    await library.saveDocument(activeFull.id, docState.doc);
    onThemeSave();
    docState.markSaved();
  };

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

  const handleSelectLayoutWithAutoSave = (id: string) => {
    if (id === activeFull.id) return;
    onSelectLayout(id);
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

  return (
    <>
      <EditorToolbar
        docState={docState}
        theme={theme}
        onToggleTheme={onToggleTheme}
        layoutName={activeFull.name}
        canUndo={docState.canUndo}
        canRedo={docState.canRedo}
        onUndo={docState.undo}
        onRedo={docState.redo}
        isDirty={docState.isDirty}
        onSave={onSave}
        saveStatus={library.saveStatus}
        activeTool={activeTool}
        onSelectTool={onSelectTool}
        targetScope={targetSelection.scope === "CUSTOM" ? "ALL" : targetSelection.scope}
        onTargetScopeChange={(scope) => handleTargetSelectionChange({ scope, selectedSlideKeys: [] })}
        slides={slides}
        targetSelection={targetSelection}
        onTargetSelectionChange={handleTargetSelectionChange}
        onApplyToAllSlides={
          chapterId
            ? async () => {
                if (docState.isDirty) {
                  await onSave();
                }
                await applyLayout.mutateAsync({ masterLayoutId: activeFull.id });
                onLayoutApplied(activeFull.id);
                toast.success(`"${activeFull.name}" is now applied to all slides!`);
              }
            : undefined
        }
      />
      <div style={{ flex: 1, display: "flex", overflow: "hidden", minHeight: 0 }}>
        <EditorLeftRail
          items={decoratedItems}
          activeId={activeFull.id}
          onSelect={handleSelectLayoutWithAutoSave}
          canApplyToAllSlides={Boolean(chapterId)}
          actions={{
            onCreate: async ({ name, document }) => {
              const created = await library.createNew({ name, document });
              handleSelectLayoutWithAutoSave(created.id);
            },
            onRename: async (id, name) => {
              await library.rename(id, name);
            },
            onCopy: async (id, newName) => {
              const created = await library.duplicate(id, newName);
              handleSelectLayoutWithAutoSave(created.id);
            },
            onApplyToAllSlides: async (id, name) => {
              // The ONLY call site for the MR-B publish endpoint — never
              // triggered by save/rename/etc. (Hard Rule #8).
              await applyLayout.mutateAsync({ masterLayoutId: id });
              onLayoutApplied(id);
              toast.success(`"${name}" is now your active theme.`);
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
          }}
        >
          <EditorCanvas
            theme={theme}
            document={docState}
            activeTool={activeTool}
            onSelectTool={onSelectTool}
            previewCount={previewCount}
            chapterTheme={chapterTheme}
            onUpdateChapterTheme={onThemeUpdate}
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
        />
      </div>
    </>
  );
}

// Re-export so other modules can refer to the document type alias.
export type { MasterLayoutDocument };
