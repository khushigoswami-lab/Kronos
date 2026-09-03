/**
 * R6 / M22 — Simplified Add Slide dialog regression tests.
 *
 * Locks in the post-M22 contract:
 *   1. The Type select is gone (no DATA_DRIVEN / DESIGNATION / RULES_BASED
 *      escape hatches in the Add Slide flow).
 *   2. The Insert After select exists and supports an "End of deck" sentinel.
 *   3. The submit payload always carries `slideType: "STATIC"`.
 *   4. `templateKey` defaults to "blank".
 *   5. With "End of deck" selected, displayOrder is omitted.
 *   6. With a specific slide selected, displayOrder = source.displayOrder + 1.
 *
 * Pure-helper tests use buildAddSlideSubmitPayload directly so we can assert
 * exact JSON shape without mounting React. The render tests cover the DOM
 * structure that users see.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  buildAddSlideSubmitPayload,
  INSERT_AT_END,
  INSERT_AT_START,
} from "../buildAddSlideSubmitPayload";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";

// We import the dialog via a module-level dynamic require inside a helper —
// page.tsx is a heavy module ("use client" + many hooks) but the dialog
// itself is a small functional component with explicit props.
import { AddSlideDialog } from "@/components/slide-manager/AddSlideDialog";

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
  makeSlide({ id: "b", section: "Opening", displayOrder: 2, label: "B" }),
  makeSlide({ id: "c", section: "Middle", displayOrder: 5, label: "C" }),
];

describe("M22 — AddSlideDialog DOM contract", () => {
  it("does NOT render a Type select (regression of simplification)", () => {
    render(
      <AddSlideDialog
        open
        onClose={() => {}}
        onAdd={() => {}}
        sections={SECTIONS}
        isPending={false}
        slides={SLIDES}
      />
    );
    // The old Type select had a label "Type". After M22 it must be gone —
    // queryByText returns null rather than throwing on absence.
    expect(screen.queryByText(/^Type$/)).toBeNull();
    // Defensive: also assert that the 4 known slide-type labels are not in
    // any selectable position. We use queryAllByText so the assertion is
    // tolerant of accidental text matches in helper copy.
    expect(screen.queryByRole("option", { name: /Designation/i })).toBeNull();
    expect(screen.queryByRole("option", { name: /Rules Based/i })).toBeNull();
    expect(screen.queryByRole("option", { name: /Data Driven/i })).toBeNull();
  });

  // R10 / M31 — replaces M22's "Insert after" select. New slides land at the
  // END of the chosen section block (Round 9 invariant); there is no anchor
  // picker. This test now verifies the absence of that legacy control.
  it("does NOT render an Insert After select (R10 places at section end)", () => {
    render(
      <AddSlideDialog
        open
        onClose={() => {}}
        onAdd={() => {}}
        sections={SECTIONS}
        isPending={false}
        slides={SLIDES}
      />
    );
    expect(screen.queryByText(/Insert\s+after/i)).toBeNull();
  });
});

describe("M22 — buildAddSlideSubmitPayload", () => {
  it("omits displayOrder when insertAfterId === INSERT_AT_END", () => {
    const payload = buildAddSlideSubmitPayload(
      {
        label: "QA Blank Test",
        section: "Opening",
        templateKey: "blank",
        insertAfterId: INSERT_AT_END,
      },
      SLIDES
    );
    expect(payload.displayOrder).toBeUndefined();
  });

  it("sets displayOrder = target.displayOrder + 1 when a specific slide is selected", () => {
    const payload = buildAddSlideSubmitPayload(
      {
        label: "After A",
        section: "Opening",
        templateKey: "blank",
        insertAfterId: "a", // source has displayOrder 1
      },
      SLIDES
    );
    expect(payload.displayOrder).toBe(2);
  });

  it("always submits slideType = STATIC", () => {
    const payload = buildAddSlideSubmitPayload(
      {
        label: "Anything",
        section: "Middle",
        templateKey: "blank",
        insertAfterId: INSERT_AT_END,
      },
      SLIDES
    );
    expect(payload.slideType).toBe("STATIC");
  });

  it("uses INSERT_AT_START to land before a section's first slide", () => {
    // The server-side contract: passing the first slide's displayOrder
    // shifts that slide up by 1, leaving the new slide in the chosen slot.
    const payload = buildAddSlideSubmitPayload(
      {
        label: "Top of Opening",
        section: "Opening",
        templateKey: "blank",
        insertAfterId: INSERT_AT_START,
      },
      SLIDES
    );
    expect(payload.displayOrder).toBe(1); // first slide in Opening has displayOrder 1
  });

  it("sets config = { full_slide: 'true' } only for image_slide", () => {
    const blankPayload = buildAddSlideSubmitPayload(
      {
        label: "Blank",
        section: "Opening",
        templateKey: "blank",
        insertAfterId: INSERT_AT_END,
      },
      SLIDES
    );
    expect(blankPayload.config).toBeUndefined();

    const imagePayload = buildAddSlideSubmitPayload(
      {
        label: "Image",
        section: "Opening",
        templateKey: "image_slide",
        insertAfterId: INSERT_AT_END,
      },
      SLIDES
    );
    expect(imagePayload.config).toEqual({ full_slide: "true" });
  });
});

describe("R10 — Step 1 no longer has a Template select", () => {
  // R10/M31 replaced the Template select with a 5-card option grid. The
  // 'blank' template still exists (option a routes to it) but the user
  // never picks it from a Select dropdown. This test guards against
  // accidental reintroduction of the old picker.
  it("AddSlideDialog step 1 has no Template select", () => {
    render(
      <AddSlideDialog
        open
        onClose={() => {}}
        onAdd={() => {}}
        sections={SECTIONS}
        isPending={false}
        slides={SLIDES}
      />
    );
    // Old picker had a visible "Template" label tied to its select trigger.
    expect(screen.queryByText(/^Template$/)).toBeNull();
  });
});
