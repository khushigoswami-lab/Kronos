/**
 * PhotoCurrentVsProposed component tests.
 *
 * Renders one OR two panes depending on whether the proposed photo differs
 * from the live snapshot. Two panes communicate "you have unsaved changes
 * the chapter admin hasn't approved yet" — until then the live photo is
 * what gets rendered into the PPT.
 *
 * Pure unit tests: photosEqual is a small helper extracted for reuse.
 * Component tests cover the empty / single-pane / two-pane / revert paths.
 */

import { describe, it, test, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  PhotoCurrentVsProposed,
  photosEqual,
} from "./PhotoCurrentVsProposed";

const baseProps = {
  token: "tok",
  memberId: "m1",
  url: "/uploads/c/m/photo.jpg",
  cropX: 0.5,
  cropY: 0.5,
  cropZoom: 1,
};

describe("photosEqual (pure helper)", () => {
  test("treats null original as 'no original' (not equal to a real proposal)", () => {
    expect(
      photosEqual(null, {
        url: "/uploads/x.jpg",
        cropX: null,
        cropY: null,
        cropZoom: null,
      }),
    ).toBe(false);
  });

  test("identical url + null crops on both sides → equal", () => {
    const a = { url: "/uploads/x.jpg", cropX: null, cropY: null, cropZoom: null };
    const b = { url: "/uploads/x.jpg", cropX: null, cropY: null, cropZoom: null };
    expect(photosEqual(a, b)).toBe(true);
  });

  test("null crops normalize to defaults (0.5, 0.5, 1)", () => {
    // Original has explicit defaults, proposed has nulls → semantically equal.
    const a = { url: "/u/x.jpg", cropX: 0.5, cropY: 0.5, cropZoom: 1 };
    const b = { url: "/u/x.jpg", cropX: null, cropY: null, cropZoom: null };
    expect(photosEqual(a, b)).toBe(true);
  });

  test("different URL → not equal", () => {
    const a = { url: "/u/old.jpg", cropX: 0.5, cropY: 0.5, cropZoom: 1 };
    const b = { url: "/u/new.jpg", cropX: 0.5, cropY: 0.5, cropZoom: 1 };
    expect(photosEqual(a, b)).toBe(false);
  });

  test("different cropX → not equal", () => {
    const a = { url: "/u/x.jpg", cropX: 0.5, cropY: 0.5, cropZoom: 1 };
    const b = { url: "/u/x.jpg", cropX: 0.4, cropY: 0.5, cropZoom: 1 };
    expect(photosEqual(a, b)).toBe(false);
  });

  test("different cropY → not equal", () => {
    const a = { url: "/u/x.jpg", cropX: 0.5, cropY: 0.5, cropZoom: 1 };
    const b = { url: "/u/x.jpg", cropX: 0.5, cropY: 0.6, cropZoom: 1 };
    expect(photosEqual(a, b)).toBe(false);
  });

  test("different cropZoom → not equal", () => {
    const a = { url: "/u/x.jpg", cropX: 0.5, cropY: 0.5, cropZoom: 1 };
    const b = { url: "/u/x.jpg", cropX: 0.5, cropY: 0.5, cropZoom: 1.5 };
    expect(photosEqual(a, b)).toBe(false);
  });
});

describe("PhotoCurrentVsProposed — single pane", () => {
  test("renders only the proposed pane when original is null (first-time member)", () => {
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={null}
        url=""
        cropX={null}
        cropY={null}
        cropZoom={null}
        onChange={() => {}}
      />,
    );
    // PhotoPositioner from the proposed branch.
    expect(screen.getByTestId("photo-positioner-frame")).toBeInTheDocument();
    // No Current pane label, no Proposed badge, no Revert button.
    expect(screen.queryByText(/^Current$/)).toBeNull();
    expect(screen.queryByText(/^Proposed$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /revert/i })).toBeNull();
    expect(screen.queryByText(/pending review/i)).toBeNull();
  });

  test("renders only the proposed pane (no Revert) when proposed equals current", () => {
    const orig = {
      url: "/uploads/c/m/photo.jpg",
      cropX: 0.5,
      cropY: 0.5,
      cropZoom: 1,
    };
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={orig}
        url={orig.url}
        cropX={orig.cropX}
        cropY={orig.cropY}
        cropZoom={orig.cropZoom}
        onChange={() => {}}
      />,
    );
    // One PhotoPositioner — same single-pane path as the empty case.
    expect(screen.getAllByTestId("photo-positioner-frame")).toHaveLength(1);
    expect(screen.queryByText(/pending review/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /revert/i })).toBeNull();
  });
});

describe("PhotoCurrentVsProposed — two panes (diff)", () => {
  const original = {
    url: "/uploads/c/m/old.jpg",
    cropX: 0.3,
    cropY: 0.4,
    cropZoom: 1,
  };

  function renderTwoPane(extra: Partial<React.ComponentProps<typeof PhotoCurrentVsProposed>> = {}) {
    return render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={original}
        url="/uploads/c/m/new.jpg"
        cropX={0.5}
        cropY={0.5}
        cropZoom={1.5}
        onChange={() => {}}
        {...extra}
      />,
    );
  }

  test("renders both Current (read-only pill) and Proposed (PhotoPositioner) panes", () => {
    renderTwoPane();
    // Read-only Current pane uses PhotoPillView (separate testid).
    expect(screen.getByTestId("photo-pill-view")).toBeInTheDocument();
    // Proposed pane uses the editable PhotoPositioner.
    expect(screen.getByTestId("photo-positioner-frame")).toBeInTheDocument();
    // Captions.
    expect(screen.getByText(/^Current$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Proposed$/i)).toBeInTheDocument();
  });

  test("shows the 'Pending review' badge on the Proposed pane when there's a diff", () => {
    renderTwoPane();
    expect(screen.getByText(/pending review/i)).toBeInTheDocument();
  });

  test("Revert button restores proposed values to match original", () => {
    const onChange = vi.fn();
    renderTwoPane({ onChange });
    const revert = screen.getByRole("button", { name: /revert/i });
    fireEvent.click(revert);
    expect(onChange).toHaveBeenCalledWith({
      url: original.url,
      cropX: original.cropX,
      cropY: original.cropY,
      cropZoom: original.cropZoom,
    });
  });

  test("uses a side-by-side grid on sm+ screens (sm:grid-cols-2)", () => {
    renderTwoPane();
    const grid = screen.getByTestId("photo-current-vs-proposed-grid");
    expect(grid.className).toContain("sm:grid-cols-2");
  });
});

describe("PhotoCurrentVsProposed — control positioning", () => {
  // Symptom verified 2026-04-30: previously top-2 right-2 placed buttons
  // OUTSIDE the visible pill (rounded-full masks the corners). The fix moves
  // them to the top-center of the visible ellipse via top-3 + left-1/2 +
  // -translate-x-1/2. Pending badge moves to bottom-center to avoid clash.

  test("Replace/Remove controls sit at top-center inside the pill (single pane)", () => {
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={null}
        url="/uploads/x.jpg"
        cropX={0.5}
        cropY={0.5}
        cropZoom={1}
        onChange={() => {}}
        onUploadClick={() => {}}
        onRemove={() => {}}
      />,
    );
    const controls = screen.getByTestId("photo-pill-controls");
    expect(controls.className).toContain("top-3");
    expect(controls.className).toContain("left-1/2");
    expect(controls.className).toContain("-translate-x-1/2");
    // Confirm we are NOT regressing back to top-2 right-2.
    expect(controls.className).not.toContain("right-2");
  });

  test("Pending badge sits at bottom-center inside the pill (two-pane diff)", () => {
    const original = {
      url: "/uploads/old.jpg",
      cropX: 0.3,
      cropY: 0.4,
      cropZoom: 1,
    };
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={original}
        url="/uploads/new.jpg"
        cropX={0.5}
        cropY={0.5}
        cropZoom={1.5}
        onChange={() => {}}
        onUploadClick={() => {}}
        onRemove={() => {}}
      />,
    );
    const badge = screen.getByTestId("photo-pending-badge");
    expect(badge.className).toContain("bottom-3");
    expect(badge.className).toContain("left-1/2");
    expect(badge.className).toContain("-translate-x-1/2");
    // Confirm we are NOT regressing back to top-2 left-2.
    expect(badge.className).not.toContain("top-2");
  });

  test("Pending badge is rendered INSIDE the pill frame (not below the slider)", () => {
    // Regression guard against the layout bug observed in prod after MR !95:
    // when the badge was a sibling of <PhotoPositioner> inside a wrapper that
    // also contained the slider, `bottom-3` anchored to the wrapper's bottom
    // (under the slider) instead of the pill. Anchoring it inside the
    // photo-positioner-frame element ensures `bottom-3` is relative to the
    // pill itself.
    const original = {
      url: "/uploads/old.jpg",
      cropX: 0.3,
      cropY: 0.4,
      cropZoom: 1,
    };
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={original}
        url="/uploads/new.jpg"
        cropX={0.5}
        cropY={0.5}
        cropZoom={1.5}
        onChange={() => {}}
        onUploadClick={() => {}}
        onRemove={() => {}}
      />,
    );
    const frame = screen.getByTestId("photo-positioner-frame");
    const badge = screen.getByTestId("photo-pending-badge");
    expect(frame.contains(badge)).toBe(true);
  });

  test("Replace/Remove controls are rendered INSIDE the pill frame (single pane)", () => {
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={null}
        url="/uploads/x.jpg"
        cropX={0.5}
        cropY={0.5}
        cropZoom={1}
        onChange={() => {}}
        onUploadClick={() => {}}
        onRemove={() => {}}
      />,
    );
    const frame = screen.getByTestId("photo-positioner-frame");
    const controls = screen.getByTestId("photo-pill-controls");
    expect(frame.contains(controls)).toBe(true);
  });
});

describe("PhotoCurrentVsProposed — replace-only (no onRemove)", () => {
  test("renders no Remove control (single pane) when onRemove is not passed", () => {
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        url="/uploads/c/m/photo.jpg"
        original={null}
        cropX={0.5}
        cropY={0.5}
        cropZoom={1}
        onChange={() => {}}
        onUploadClick={() => {}}
      />,
    );
    expect(screen.queryByTestId("photo-remove-button")).toBeNull();
    expect(screen.queryByTitle("Remove")).toBeNull();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();
    expect(screen.getByTestId("photo-replace-button")).toBeInTheDocument();
    expect(screen.getByTitle("Replace")).toBeInTheDocument();
  });

  test("renders no Remove control (two-pane diff) when onRemove is not passed; Revert stays", () => {
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={{ url: "/uploads/old.jpg", cropX: 0.3, cropY: 0.4, cropZoom: 1 }}
        url="/uploads/new.jpg"
        cropX={0.5}
        cropY={0.5}
        cropZoom={1.5}
        onChange={() => {}}
        onUploadClick={() => {}}
      />,
    );
    expect(screen.queryByTestId("photo-remove-button")).toBeNull();
    expect(screen.queryByTitle("Remove")).toBeNull();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();
    expect(screen.getByRole("button", { name: /revert/i })).toBeInTheDocument();
  });
});

describe("PhotoCurrentVsProposed — explicit Replace/Remove text buttons", () => {
  // Members reported the icon-only Replace inside the pill wasn't obvious
  // enough; we now also expose a labelled text button below the pill.

  test("renders 'Upload photo' text button when url is empty", () => {
    const onUploadClick = vi.fn();
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        url=""
        original={null}
        cropX={null}
        cropY={null}
        cropZoom={null}
        onChange={() => {}}
        onUploadClick={onUploadClick}
      />,
    );
    const btn = screen.getByTestId("photo-replace-button");
    expect(btn.textContent).toMatch(/upload photo/i);
    fireEvent.click(btn);
    expect(onUploadClick).toHaveBeenCalledTimes(1);
  });

  test("renders 'Replace photo' text button when url is set", () => {
    const onUploadClick = vi.fn();
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        url="/uploads/c/m/photo.jpg"
        original={null}
        cropX={0.5}
        cropY={0.5}
        cropZoom={1}
        onChange={() => {}}
        onUploadClick={onUploadClick}
      />,
    );
    const btn = screen.getByTestId("photo-replace-button");
    expect(btn.textContent).toMatch(/replace photo/i);
    fireEvent.click(btn);
    expect(onUploadClick).toHaveBeenCalledTimes(1);
  });

  test("Remove text button is shown only when url is set", () => {
    const { rerender } = render(
      <PhotoCurrentVsProposed
        {...baseProps}
        url=""
        original={null}
        cropX={null}
        cropY={null}
        cropZoom={null}
        onChange={() => {}}
      />,
    );
    expect(screen.queryByTestId("photo-remove-button")).toBeNull();

    rerender(
      <PhotoCurrentVsProposed
        {...baseProps}
        url="/uploads/c/m/photo.jpg"
        original={null}
        cropX={0.5}
        cropY={0.5}
        cropZoom={1}
        onChange={() => {}}
        onRemove={() => {}}
      />,
    );
    expect(screen.getByTestId("photo-remove-button")).toBeInTheDocument();
  });
});

describe("PhotoCurrentVsProposed — header", () => {
  it("renders label / required asterisk / hint", () => {
    render(
      <PhotoCurrentVsProposed
        {...baseProps}
        original={null}
        url=""
        cropX={null}
        cropY={null}
        cropZoom={null}
        onChange={() => {}}
        label="Member's Photo"
        hint="Shown on your single-person slide."
        required
      />,
    );
    expect(screen.getByText(/Member's Photo/)).toBeInTheDocument();
    expect(screen.getByText(/Shown on your single-person slide/)).toBeInTheDocument();
    // Asterisk marker — small enough to just check the text element is there.
    expect(screen.getByText("*")).toBeInTheDocument();
  });
});
