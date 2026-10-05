import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { EditorRightRail } from "../EditorRightRail";
import type { LayoutDocumentState } from "../../hooks/useLayoutDocument";
import { emptyChapterTheme } from "../../hooks/useChapterTheme";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";

describe("EditorRightRail timer section", () => {
  it("offers the same four timer shapes as the Theme tab", async () => {
    const user = userEvent.setup();
    const onThemeUpdate = vi.fn();
    const document = {
      doc: defaultLayoutDocument("single_person"),
      selectionId: null,
    } as unknown as LayoutDocumentState;

    render(
      <EditorRightRail
        document={document}
        previewCount={1}
        onPreviewCountChange={vi.fn()}
        chapterId="chapter-1"
        chapterTheme={{ ...emptyChapterTheme("chapter-1"), timerEnabled: true }}
        themeSaveStatus="idle"
        onThemeUpdate={onThemeUpdate}
        onThemeSave={vi.fn()}
        showThemeTab
        activeTool="select"
        onInsertImage={vi.fn()}
      />,
    );

    const shape = screen.getByDisplayValue("Rectangle");
    expect(within(shape).getAllByRole("option").map((o) => [o.getAttribute("value"), o.textContent])).toEqual([
      ["rect", "Rectangle"],
      ["rounded", "Rounded"],
      ["circle", "Circle"],
      ["snip-top-left", "Snipped corner"],
    ]);
    await user.selectOptions(shape, "snip-top-left");
    expect(onThemeUpdate).toHaveBeenCalledWith({ timerShape: "snip-top-left" });
  });
});
