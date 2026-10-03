import { describe, expect, it, vi } from "vitest";
import { openDraftPreviewWindow } from "../open-draft-preview-window";

describe("openDraftPreviewWindow", () => {
  it("retains the synchronously opened preview window while severing its opener", () => {
    const previewWindow = { opener: window } as unknown as Window;
    const openWindow = vi.fn(() => previewWindow);

    expect(openDraftPreviewWindow(openWindow)).toBe(previewWindow);
    expect(openWindow).toHaveBeenCalledWith("", "_blank");
    expect(previewWindow.opener).toBeNull();
  });

  it("does not replace the editor when the browser blocks a popup", () => {
    const openWindow = vi.fn(() => null);

    expect(openDraftPreviewWindow(openWindow)).toBeNull();
    expect(openWindow).toHaveBeenCalledWith("", "_blank");
  });
});
