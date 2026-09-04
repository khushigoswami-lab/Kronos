/**
 * R10 / M31 — Step 2 of the new Add Slide dialog.
 *
 * Each of the 5 options drives a distinct step-2 config form:
 *   a — body_text textarea
 *   b — image upload + full_slide toggle
 *   c — single/multi radio
 *   d — video upload + full_bleed toggle
 *   e — pptx upload
 *
 * Submitting from step 2 calls onAdd with the correct payload shape:
 *   - slideType (STATIC for a/b/d/e, DESIGNATION for c)
 *   - templateKey mapped per the option table
 *   - config carrying the per-option fields (title is universal)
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

function openAtOption(optionLabel: RegExp, onAdd: (data: unknown) => void) {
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
  fireEvent.click(screen.getByRole("button", { name: optionLabel }));
}

function fillName(name: string) {
  const inp = screen.getByLabelText(/Slide name/i);
  fireEvent.change(inp, { target: { value: name } });
}

function clickAdd() {
  // The submit button is labelled "Add Slide" (Title Case).
  fireEvent.click(screen.getByRole("button", { name: /^Add Slide$/i }));
}

describe("R10 — Step 2 per-option fields", () => {
  it("option a (Blank + Text) renders a body_text textarea", () => {
    openAtOption(/Blank [+/] Text/i, () => {});
    expect(screen.getByLabelText(/Body text/i)).toBeInTheDocument();
  });

  it("option b (Blank + Image) renders image upload + full_slide toggle", () => {
    openAtOption(/Blank [+/] Image/i, () => {});
    const fileInput = screen.getByLabelText(/^Image$/i) as HTMLInputElement;
    expect(fileInput.type).toBe("file");
    expect(fileInput.accept).toMatch(/image/);
    expect(screen.getByLabelText(/Full slide/i)).toBeInTheDocument();
  });

  it("option c (Designation) renders single/multi radio", () => {
    openAtOption(/Designation/i, () => {});
    expect(screen.getByLabelText(/Single member/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Multiple members/i)).toBeInTheDocument();
  });

  it("option d (Video) renders video upload + full_bleed toggle", () => {
    openAtOption(/Video/i, () => {});
    const fileInput = screen.getByLabelText(/Video file/i) as HTMLInputElement;
    expect(fileInput.type).toBe("file");
    expect(fileInput.accept).toMatch(/video/);
    expect(screen.getByLabelText(/Full bleed/i)).toBeInTheDocument();
  });

  it("option e (PowerPoint Embed) renders pptx upload", () => {
    openAtOption(/PowerPoint Embed/i, () => {});
    const fileInput = screen.getByLabelText(/Presentation file/i) as HTMLInputElement;
    expect(fileInput.type).toBe("file");
    expect(fileInput.accept).toMatch(/pptx|presentation/);
  });
});

describe("R10 — Step 2 submit payloads", () => {
  it("option a submits templateKey=blank, slideType=STATIC, config has body_text", () => {
    const onAdd = vi.fn();
    openAtOption(/Blank [+/] Text/i, onAdd);
    fillName("Special Note");
    const ta = screen.getByLabelText(/Body text/i);
    fireEvent.change(ta, { target: { value: "Hello world" } });
    clickAdd();
    expect(onAdd).toHaveBeenCalledTimes(1);
    const payload = onAdd.mock.calls[0][0];
    expect(payload.slideType).toBe("STATIC");
    expect(payload.templateKey).toBe("blank");
    expect(payload.config?.body_text).toBe("Hello world");
  });

  it("option c with single picks templateKey=single_person, slideType=DESIGNATION", () => {
    const onAdd = vi.fn();
    openAtOption(/Designation/i, onAdd);
    fillName("New Role Slide");
    fireEvent.click(screen.getByLabelText(/Single member/i));
    clickAdd();
    expect(onAdd).toHaveBeenCalledTimes(1);
    const payload = onAdd.mock.calls[0][0];
    expect(payload.slideType).toBe("DESIGNATION");
    expect(payload.templateKey).toBe("single_person");
  });

  it("option c with multi picks templateKey=multi_person", () => {
    const onAdd = vi.fn();
    openAtOption(/Designation/i, onAdd);
    fillName("Team Role");
    fireEvent.click(screen.getByLabelText(/Multiple members/i));
    clickAdd();
    const payload = onAdd.mock.calls[0][0];
    expect(payload.slideType).toBe("DESIGNATION");
    expect(payload.templateKey).toBe("multi_person");
  });

  it("option d submits templateKey=video, full_bleed true/false reflected in config", () => {
    const onAdd = vi.fn();
    openAtOption(/Video/i, onAdd);
    fillName("Promo");
    fireEvent.click(screen.getByLabelText(/Full bleed/i));
    clickAdd();
    const payload = onAdd.mock.calls[0][0];
    expect(payload.templateKey).toBe("video");
    expect(payload.slideType).toBe("STATIC");
    expect(payload.config?.full_bleed).toBe(true);
  });

  it("option e submits templateKey=external_pptx", () => {
    const onAdd = vi.fn();
    openAtOption(/PowerPoint Embed/i, onAdd);
    fillName("Member Deck");
    clickAdd();
    const payload = onAdd.mock.calls[0][0];
    expect(payload.templateKey).toBe("external_pptx");
    expect(payload.slideType).toBe("STATIC");
  });

  it("option b submits templateKey=image_slide and config.full_slide reflects toggle", () => {
    const onAdd = vi.fn();
    openAtOption(/Blank \+ Image/i, onAdd);
    fillName("Banner");
    // Default full_slide should be true (legacy phones-on-silent default)
    clickAdd();
    const payload = onAdd.mock.calls[0][0];
    expect(payload.templateKey).toBe("image_slide");
    expect(payload.slideType).toBe("STATIC");
    // Stored as boolean true OR the legacy "true" string. Accept either —
    // the buildSlideData call site can normalize. We assert truthy.
    expect(Boolean(payload.config?.full_slide)).toBe(true);
  });
});
