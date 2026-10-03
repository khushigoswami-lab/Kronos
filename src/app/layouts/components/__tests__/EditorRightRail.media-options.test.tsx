import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { EditorRightRail } from "../EditorRightRail";
import type { LayoutDocumentState } from "../../hooks/useLayoutDocument";
import { defaultLayoutDocument } from "@/lib/ppt/layout-defaults";

function photoGridDocument(): LayoutDocumentState {
  const doc = defaultLayoutDocument("single_person");
  const photo = doc.slots.find((slot) => slot.kind === "photo_grid");
  if (!photo || photo.kind !== "photo_grid") throw new Error("fixture requires a photo grid");
  photo.id = "member-photo";
  photo.name = "member_photo";
  photo.mediaFit = "cover";
  photo.mediaType = "video";

  return {
    doc,
    selectionId: photo.id,
    updateSlot: vi.fn(),
  } as unknown as LayoutDocumentState;
}

describe("EditorRightRail photo-grid media controls", () => {
  it("exposes schema-approved image and video controls for any dynamic photo-grid slot", async () => {
    const user = userEvent.setup();
    const document = photoGridDocument();

    render(
      <EditorRightRail
        document={document}
        previewCount={1}
        onPreviewCountChange={vi.fn()}
        chapterId="chapter-1"
        chapterTheme={null}
        themeSaveStatus={{ kind: "idle" }}
        onThemeUpdate={vi.fn()}
        onThemeSave={vi.fn()}
        showThemeTab={false}
        activeTool="select"
        onInsertImage={vi.fn()}
      />,
    );

    const fit = screen.getByDisplayValue("Cover (fill region)");
    expect(within(fit).getByRole("option", { name: "Stretch (distort to fit)" })).toBeInTheDocument();
    await user.selectOptions(fit, "stretch");
    expect(document.updateSlot).toHaveBeenCalledWith("member-photo", { mediaFit: "stretch" });

    const mediaType = screen.getByDisplayValue("Video");
    await user.selectOptions(mediaType, "image");
    expect(document.updateSlot).toHaveBeenCalledWith("member-photo", { mediaType: "image" });
    expect(screen.getByText("Autoplay")).toBeInTheDocument();
  });
});
