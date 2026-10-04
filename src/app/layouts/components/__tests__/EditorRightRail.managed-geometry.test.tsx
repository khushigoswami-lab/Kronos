import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { EditorRightRail } from "../EditorRightRail";
import type { LayoutDocumentState } from "../../hooks/useLayoutDocument";
import type { ChapterThemeData } from "../../hooks/useChapterTheme";
import { getMaxGap } from "../../lib/arrange-photos";
import {
  SLIDE_H_INCHES,
  SLIDE_W_INCHES,
  type MasterLayoutDocument,
} from "@/lib/ppt/master-layout";
import { createManagedLayoutCanvasState } from "../../lib/managed-layout-canvas-state";

function managedDocument(): MasterLayoutDocument {
  return {
    version: 1,
    size: { w: SLIDE_W_INCHES, h: SLIDE_H_INCHES, unit: "in" },
    background: { type: "theme" },
    elements: [{
      id: "title",
      type: "text",
      bbox: { x: 1, y: 1, w: 10, h: 1 },
      text: "Base title",
      font: { family: "Calibri", size: 32, weight: 700, color: "#000000" },
      align: "left",
      verticalAlign: "middle",
    }],
    slots: [{
      id: "video",
      name: "video_path",
      kind: "photo_grid",
      bbox: { x: 2, y: 2, w: 8, h: 3 },
      nativeGeometrySeed: { x: 2, y: 2, w: 8, h: 3 },
      photoShape: "rect",
      mediaType: "video",
      photoCount: 8,
      gap: 0.2,
    }],
    meta: {
      managedLayout: {
        catalogId: "bni-video",
        category: "video",
        variant: "branded-large",
        chromeMode: "reserved",
        contentBounds: { x: 1, y: 1, w: 10, h: 5 },
      },
    },
  };
}

function chapterTheme(overrides: Partial<ChapterThemeData> = {}): ChapterThemeData {
  return {
    logos: [],
    headerEnabled: true,
    headerHeightIn: 1,
    headerText: "Chapter header",
    footerEnabled: true,
    footerHeightIn: 0.5,
    footerText: "Chapter footer",
    ...overrides,
  } as ChapterThemeData;
}

function state(doc: MasterLayoutDocument): LayoutDocumentState {
  const updateSlot = vi.fn((id: string, partial: Record<string, unknown>) => {
    doc.slots = doc.slots.map((slot) => slot.id === id ? { ...slot, ...partial } : slot);
  });
  return {
    doc,
    selectionId: "video",
    updateSlot,
    updateElement: vi.fn(),
  } as unknown as LayoutDocumentState;
}

function renderRail(document: LayoutDocumentState, theme: ChapterThemeData) {
  return render(
    <EditorRightRail
      document={document}
      previewCount={8}
      onPreviewCountChange={vi.fn()}
      chapterId="chapter-1"
      chapterTheme={theme}
      themeSaveStatus="idle"
      onThemeUpdate={vi.fn()}
      onThemeSave={vi.fn()}
      showThemeTab={false}
      activeTool="select"
      onInsertImage={vi.fn()}
    />,
  );
}

describe("EditorRightRail managed geometry", () => {
  it("uses the fitted slot bounds for the real spacing field and persists only the base-document patch", () => {
    const baseDocument = managedDocument();
    const theme = chapterTheme();
    const document = state(baseDocument);
    const fitted = createManagedLayoutCanvasState(baseDocument, {
      headerEnabled: theme.headerEnabled,
      headerHeightIn: theme.headerHeightIn,
      headerText: theme.headerText,
      footerEnabled: theme.footerEnabled,
      footerHeightIn: theme.footerHeightIn,
      footerText: theme.footerText,
      logos: [],
    });
    const visibleSlot = fitted.displayDocument.slots[0];
    const expectedMax = Math.floor(getMaxGap(8, visibleSlot.bbox.w) * 50);

    renderRail(document, theme);

    const spacing = screen.getByDisplayValue("10");
    expect(spacing).toHaveAttribute("max", String(expectedMax));
    fireEvent.change(spacing, { target: { value: "15" } });

    expect(document.updateSlot).toHaveBeenCalledWith("video", { gap: 0.3 });
    expect(baseDocument.slots[0]).toMatchObject({
      bbox: { x: 2, y: 2, w: 8, h: 3 },
      nativeGeometrySeed: { x: 2, y: 2, w: 8, h: 3 },
      gap: 0.3,
    });
    expect(baseDocument.background).toEqual({ type: "theme" });
    expect(baseDocument.elements).toEqual([expect.objectContaining({
      id: "title",
      bbox: { x: 1, y: 1, w: 10, h: 1 },
      font: { family: "Calibri", size: 32, weight: 700, color: "#000000" },
    })]);
    expect(createManagedLayoutCanvasState(baseDocument, {
      headerEnabled: theme.headerEnabled,
      headerHeightIn: theme.headerHeightIn,
      headerText: theme.headerText,
      footerEnabled: theme.footerEnabled,
      footerHeightIn: theme.footerHeightIn,
      footerText: theme.footerText,
      logos: [],
    }).displayDocument.slots[0].bbox).toEqual(visibleSlot.bbox);
  });

  it("shows an actionable alert and keeps the stored document editable when branding geometry is impossible", () => {
    const baseDocument = managedDocument();
    const document = state(baseDocument);

    renderRail(document, chapterTheme({
      headerHeightIn: 4,
      footerHeightIn: 4,
    }));

    expect(screen.getByRole("alert")).toHaveTextContent(/no positive content area/i);
    expect(screen.getByText("Photo style")).toBeInTheDocument();
  });
});
