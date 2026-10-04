import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MasterLayoutDocument } from "@/lib/ppt/master-layout";
import type { LayoutFull } from "../lib/api-client";
import { LayoutSession } from "../LayoutsEditor";

const state = vi.hoisted(() => ({
  document: {
    version: 1,
    size: { w: 13.333, h: 7.5, unit: "in" as const },
    background: { type: "color" as const, value: "#ffffff" },
    elements: [],
    slots: [],
  } satisfies MasterLayoutDocument,
  markSaved: vi.fn(),
  saveDocument: vi.fn(),
  onThemeSave: vi.fn(),
}));

vi.mock("../hooks/useLayoutDocument", () => ({
  useLayoutDocument: () => ({
    doc: state.document,
    selectionId: null,
    setSelection: vi.fn(),
    addElement: vi.fn(),
    updateElement: vi.fn(),
    updateElementInteractive: vi.fn(),
    removeElement: vi.fn(),
    addSlot: vi.fn(),
    updateSlot: vi.fn(),
    updateSlotInteractive: vi.fn(),
    removeSlot: vi.fn(),
    updateBackground: vi.fn(),
    commitInteractive: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    canUndo: false,
    canRedo: false,
    isDirty: true,
    markSaved: state.markSaved,
  }),
}));

vi.mock("../hooks/useApplyActiveLayout", () => ({ useApplyActiveLayout: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("../hooks/useTargetLayout", () => ({ useTargetLayout: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("@/hooks/useSlideDefinitions", () => ({ useSlideDefinitions: () => ({ data: { data: [] } }) }));
vi.mock("../components/EditorToolbar", () => ({
  EditorToolbar: ({ onSave }: { onSave: () => Promise<unknown> }) => (
    <button type="button" onClick={() => void onSave()}>Save layout</button>
  ),
}));
vi.mock("../components/EditorLeftRail", () => ({ EditorLeftRail: () => null }));
vi.mock("../components/EditorCanvas", () => ({ EditorCanvas: () => null }));
vi.mock("../components/EditorRightRail", () => ({ EditorRightRail: () => null }));

const timestamp = "2026-10-04T00:00:00.000Z";
const activeLayout: LayoutFull = {
  id: "layout-1",
  chapterId: "chapter-1",
  name: "Welcome",
  description: null,
  thumbnailUrl: null,
  schemaVersion: 1,
  isArchived: false,
  createdAt: timestamp,
  updatedAt: timestamp,
  document: state.document,
};

function renderSession() {
  return render(
    <LayoutSession
      activeFull={activeLayout}
      theme="light"
      onToggleTheme={vi.fn()}
      items={[]}
      onSelectLayout={vi.fn()}
      activeTool="select"
      onSelectTool={vi.fn()}
      previewCount={8}
      onPreviewCountChange={vi.fn()}
      library={{
        layouts: [{ ...activeLayout, templateKey: null }],
        saveStatus: { kind: "idle" },
        saveDocument: state.saveDocument,
        ensureLoaded: vi.fn(),
        duplicate: vi.fn(),
      } as never}
      onResetActiveSession={vi.fn()}
      chapterId="chapter-1"
      chapterSlug="chapter"
      chapterName="Chapter"
      currentPptLayoutLabel="Welcome"
      currentPptLayoutIsCustom
      publishedLayoutId={null}
      publishedDocument={null}
      chapterTheme={null}
      themeSaveStatus="idle"
      onThemeUpdate={vi.fn()}
      onThemeSave={state.onThemeSave}
      workspaceMode="layouts"
      onWorkspaceModeChange={vi.fn()}
    />,
  );
}

describe("LayoutSession explicit save", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    state.markSaved.mockReset();
    state.saveDocument.mockReset().mockResolvedValue(activeLayout);
    state.onThemeSave.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not persist a dirty layout before the admin explicitly saves", async () => {
    renderSession();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(state.saveDocument).not.toHaveBeenCalled();
    expect(state.onThemeSave).not.toHaveBeenCalled();
  });

  it("saves the layout without writing an unchanged chapter theme", async () => {
    renderSession();

    await act(async () => {
      await screen.getByRole("button", { name: "Save layout" }).click();
    });

    expect(state.saveDocument).toHaveBeenCalledWith("layout-1", state.document);
    expect(state.markSaved).toHaveBeenCalledTimes(1);
    expect(state.onThemeSave).not.toHaveBeenCalled();
  });
});
