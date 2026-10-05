import { render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DisplayModeSelect } from "../DisplayModeSelect";
import { DESIGNATION_DISPLAY_MODE_OPTIONS } from "@/lib/ppt/designation-template-registry";

beforeAll(() => {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  HTMLElement.prototype.scrollIntoView ??= () => {};
});

describe("DisplayModeSelect", () => {
  it("lists all five modes with the shared labels", () => {
    render(<DisplayModeSelect value="MEMBER_NAME" onValueChange={vi.fn()} ariaLabel="Role display mode" defaultOpen />);
    const listbox = screen.getByRole("listbox");
    const labels = within(listbox).getAllByRole("option").map((option) => option.textContent);
    expect(labels).toEqual(DESIGNATION_DISPLAY_MODE_OPTIONS.map((option) => option.label));
    expect(labels).toHaveLength(5);
  });
});
