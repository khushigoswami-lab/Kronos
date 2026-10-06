/**
 * R10 / M31 — Step 1 of the new Add Slide dialog: 5 option cards.
 *
 * The dialog opens at step 1 and shows five clickable cards, one for each
 * option (a–e). Clicking a card navigates to step 2 with that option pre-
 * selected. Cards are accessible (button role / 44pt touch target) and use
 * Title Case copy.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  AddSlideOptionCard,
  type AddSlideOptionValue,
} from "@/components/slide-manager/AddSlideOptionCard";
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
  makeSlide({ id: "a", section: "Opening", displayOrder: 1, label: "A" }),
];

describe("R10 — AddSlideOptionCard primitive", () => {
  it("renders the label and description", () => {
    render(
      <AddSlideOptionCard
        value="a"
        label="Blank + Text"
        description="A blank slide with optional centered text."
        selected={false}
        onClick={() => {}}
      />,
    );
    expect(screen.getByText("Blank + Text")).toBeInTheDocument();
    expect(
      screen.getByText("A blank slide with optional centered text."),
    ).toBeInTheDocument();
  });

  it("invokes onClick when clicked", () => {
    const onClick = vi.fn();
    render(
      <AddSlideOptionCard
        value="b"
        label="Blank + Image"
        description="A blank slide with an uploaded image."
        selected={false}
        onClick={onClick}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Blank \+ Image/i }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("exposes a button role with the label as the accessible name", () => {
    render(
      <AddSlideOptionCard
        value="c"
        label="Designation"
        description="Single or multiple members."
        selected={false}
        onClick={() => {}}
      />,
    );
    const btn = screen.getByRole("button", { name: /Designation/i });
    expect(btn).toBeInTheDocument();
  });

  it("marks the selected card with aria-pressed", () => {
    render(
      <AddSlideOptionCard
        value="d"
        label="Video"
        description="Upload a video clip."
        selected={true}
        onClick={() => {}}
      />,
    );
    const btn = screen.getByRole("button", { name: /Video/i });
    expect(btn.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("R10 — AddSlideDialog renders five option cards in step 1", () => {
  function openDialog() {
    render(
      <AddSlideDialog
        open
        onClose={() => {}}
        onAdd={() => {}}
        sections={SECTIONS}
        isPending={false}
        slides={SLIDES}
      />,
    );
  }

  it("shows all five option cards", () => {
    openDialog();
    expect(
      screen.getByRole("button", { name: /Blank [+/] Text/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Blank [+/] Image/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Designation/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Video/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /PowerPoint Embed/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Adds one slide with a ▶ Start Presentation button. Your attached PowerPoint opens when you click it during the slideshow; keep the presentations folder from the downloaded ZIP next to main.pptx."),
    ).toBeInTheDocument();
  });

  it("clicking a card navigates to step 2", () => {
    openDialog();
    fireEvent.click(screen.getByRole("button", { name: /Blank [+/] Text/i }));
    // Step 2 must show the universal title input.
    expect(
      screen.getByPlaceholderText(/Optional.*slide title/i),
    ).toBeInTheDocument();
  });

  it("step 2 has a Back button to return to step 1", () => {
    openDialog();
    fireEvent.click(screen.getByRole("button", { name: /Blank [+/] Text/i }));
    const back = screen.getByRole("button", { name: /Back/i });
    expect(back).toBeInTheDocument();
    fireEvent.click(back);
    // Re-rendered step 1 — five option cards again.
    expect(
      screen.getByRole("button", { name: /Blank [+/] Image/i }),
    ).toBeInTheDocument();
  });
});

describe("R10 — AddSlideOptionCard value type", () => {
  it("accepts the five expected option values", () => {
    const values: AddSlideOptionValue[] = ["a", "b", "c", "d", "e"];
    expect(values).toHaveLength(5);
  });
});
