/**
 * R10 / M31 — Universal optional `title` field on every option.
 *
 * Every option (a–e) renders the same `<Input>` above its option-specific
 * config block. Empty submits with no title; non-empty stores `config.title`.
 * The title field carries the placeholder copy "Optional — slide title shown
 * at top".
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AddSlideDialog } from "@/components/slide-manager/AddSlideDialog";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

function makeSlide(overrides: Partial<SlideDefinition> = {}): SlideDefinition {
  return {
    id: overrides.id ?? "slide-1",
    chapterId: overrides.chapterId ?? "chapter-1",
    slideKey: overrides.slideKey ?? "slide_01_welcome",
    label: overrides.label ?? "Welcome",
    slideType: overrides.slideType ?? "STATIC",
    section: overrides.section ?? "Opening",
    templateKey: overrides.templateKey ?? "title_only",
    displayOrder: overrides.displayOrder ?? 1,
    isEnabled: overrides.isEnabled ?? true,
    isCustom: overrides.isCustom ?? false,
    config: overrides.config ?? {},
  } as SlideDefinition;
}

const SECTIONS = ["Opening", "Middle", "Closing"];
const SLIDES: SlideDefinition[] = [
  makeSlide({ id: "s1", section: "Opening", displayOrder: 1, label: "S1" }),
];

const OPTIONS: { name: RegExp; templateKey: string }[] = [
  { name: /Blank [+/] Text/i, templateKey: "blank" },
  { name: /Blank [+/] Image/i, templateKey: "image_slide" },
  { name: /Designation/i, templateKey: "single_person" },
  { name: /Video/i, templateKey: "video" },
  { name: /PowerPoint Embed/i, templateKey: "external_pptx" },
];

function openDialog(onAdd: (data: unknown) => void) {
  render(
    <AddSlideDialog
      open
      onClose={() => {}}
      onAdd={onAdd as never}
      sections={SECTIONS}
      isPending={false}
      slides={SLIDES}
    />,
  );
}

describe("R10 — Universal title field on every option", () => {
  for (const opt of OPTIONS) {
    it(`option ${opt.templateKey} renders the universal title input with placeholder`, () => {
      openDialog(() => {});
      fireEvent.click(screen.getByRole("button", { name: opt.name }));
      const titleInp = screen.getByPlaceholderText(/Optional.*slide title/i);
      expect(titleInp).toBeInTheDocument();
    });

    it(`option ${opt.templateKey}: empty title produces no config.title`, () => {
      const onAdd = vi.fn();
      openDialog(onAdd);
      fireEvent.click(screen.getByRole("button", { name: opt.name }));
      // Need to fill the slide name (required) and pick designation kind if c.
      fireEvent.change(screen.getByLabelText(/Slide name/i), {
        target: { value: "Untitled" },
      });
      // For option c we need a kind to be selected (default to single).
      const single = screen.queryByLabelText(/Single member/i);
      if (single) fireEvent.click(single);

      fireEvent.click(screen.getByRole("button", { name: /^Add Slide$/i }));
      expect(onAdd).toHaveBeenCalledTimes(1);
      const payload = onAdd.mock.calls[0][0];
      // No title, or null/empty: must not send a non-empty title.
      const tval = payload.config?.title;
      expect(tval === undefined || tval === "" || tval === null).toBe(true);
    });

    it(`option ${opt.templateKey}: filled title appears as config.title`, () => {
      const onAdd = vi.fn();
      openDialog(onAdd);
      fireEvent.click(screen.getByRole("button", { name: opt.name }));
      fireEvent.change(screen.getByLabelText(/Slide name/i), {
        target: { value: "Whatever" },
      });
      const titleInp = screen.getByPlaceholderText(/Optional.*slide title/i);
      fireEvent.change(titleInp, { target: { value: "My Top Title" } });
      const single = screen.queryByLabelText(/Single member/i);
      if (single) fireEvent.click(single);

      fireEvent.click(screen.getByRole("button", { name: /^Add Slide$/i }));
      expect(onAdd).toHaveBeenCalledTimes(1);
      const payload = onAdd.mock.calls[0][0];
      expect(payload.config?.title).toBe("My Top Title");
    });
  }
});
