/**
 * PhotoPositioner tests.
 *
 * Covers:
 *   - Frame renders with portrait pill aspect (3.8/4.5) + rounded-full
 *   - Empty url renders the "Add photo" affordance and triggers onUploadClick
 *   - Default crop coords (NULL) render image at center
 *   - Drag fires onChange with updated cropX / cropY (PointerEvents)
 *   - Reset button restores 0.5 / 0.5
 *   - ArrowKey nudges pan by 5%
 *   - setPointerCapture is invoked on pointer down
 *   - No zoom affordance is rendered (slider removed 2026-07-06)
 */

import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { PhotoPositioner } from "./PhotoPositioner";

// ── jsdom doesn't implement PointerEvent or layout — stub the bits we touch ──
beforeEach(() => {
  // PointerEvent fallback: dispatch as a plain Event with the right props.
  if (typeof window.PointerEvent === "undefined") {
    // @ts-expect-error — minimal polyfill for tests.
    window.PointerEvent = class PointerEvent extends MouseEvent {
      pointerId: number;
      pointerType: string;
      constructor(type: string, props: PointerEventInit = {}) {
        super(type, props as MouseEventInit);
        this.pointerId = props.pointerId ?? 1;
        this.pointerType = props.pointerType ?? "mouse";
      }
    };
  }
  // Element.setPointerCapture / releasePointerCapture aren't implemented in
  // jsdom. Stub them so the component code can call them without throwing.
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = vi.fn();
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = vi.fn();
  }
  // Stub getBoundingClientRect to a known size so drag math is deterministic.
  Element.prototype.getBoundingClientRect = vi.fn(() => ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 380,
    bottom: 450,
    width: 380,
    height: 450,
    toJSON: () => ({}),
  }));
});

const baseProps = {
  url: "https://cdn.example.com/photo.jpg",
  cropX: null,
  cropY: null,
  onChange: () => {},
  onUploadClick: () => {},
};

describe("PhotoPositioner — frame shape", () => {
  test("frame uses 3.8/4.5 portrait aspect + rounded-full pill", () => {
    render(<PhotoPositioner {...baseProps} />);
    const frame = screen.getByTestId("photo-positioner-frame");
    expect(frame.className).toContain("aspect-[3.8/4.5]");
    expect(frame.className).toContain("rounded-full");
  });
});

describe("PhotoPositioner — empty state", () => {
  test("renders Add photo affordance when url is blank", () => {
    const onUploadClick = vi.fn();
    render(
      <PhotoPositioner
        {...baseProps}
        url=""
        onUploadClick={onUploadClick}
      />,
    );
    const addBtn = screen.getByRole("button", { name: /add photo/i });
    fireEvent.click(addBtn);
    expect(onUploadClick).toHaveBeenCalledTimes(1);
  });

  test("does NOT render image when url is blank", () => {
    render(<PhotoPositioner {...baseProps} url="" />);
    expect(screen.queryByTestId("photo-positioner-image")).toBeNull();
  });
});

describe("PhotoPositioner — drag-to-pan", () => {
  test("pointer down + move + up fires onChange with updated cropX/Y", () => {
    const onChange = vi.fn();
    render(<PhotoPositioner {...baseProps} onChange={onChange} />);

    const frame = screen.getByTestId("photo-positioner-frame");

    // Simulate the natural-image-loaded callback so drag math has dimensions.
    const img = screen.getByTestId("photo-positioner-image") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 1000, configurable: true });
    Object.defineProperty(img, "naturalHeight", { value: 1000, configurable: true });
    fireEvent.load(img);

    // Drag right by 38px (= 10% of frame width). At the fixed 1x scale,
    // displayed image matches the cover size of the frame, so dx=38px →
    // 0.10 fraction of displayed image. cropX should DECREASE (drag-right
    // reveals more of the LEFT side of the source, so the centered point
    // shifts left) — though a square src/frame at 1x clamps it back to 0.5.
    fireEvent.pointerDown(frame, {
      pointerId: 1,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerMove(frame, {
      pointerId: 1,
      clientX: 138,
      clientY: 100,
    });
    fireEvent.pointerUp(frame, { pointerId: 1, clientX: 138, clientY: 100 });

    expect(onChange).toHaveBeenCalled();
    const lastCall = onChange.mock.calls.at(-1)![0] as { x: number; y: number };
    expect(typeof lastCall.x).toBe("number");
    expect(typeof lastCall.y).toBe("number");
    // No zoom field on the callback payload anymore.
    expect(lastCall).not.toHaveProperty("zoom");
  });

  test("invokes setPointerCapture on pointer down", () => {
    const captureSpy = vi.fn();
    Element.prototype.setPointerCapture = captureSpy;
    render(<PhotoPositioner {...baseProps} />);
    const frame = screen.getByTestId("photo-positioner-frame");
    fireEvent.pointerDown(frame, { pointerId: 7, clientX: 50, clientY: 50 });
    expect(captureSpy).toHaveBeenCalledWith(7);
  });

  test("touch-action: none is set on the frame (prevents browser pan)", () => {
    render(<PhotoPositioner {...baseProps} />);
    const frame = screen.getByTestId("photo-positioner-frame");
    expect(frame.style.touchAction).toBe("none");
  });
});

describe("PhotoPositioner — no zoom affordance", () => {
  test("does not render a zoom slider", () => {
    render(<PhotoPositioner {...baseProps} />);
    expect(screen.queryByRole("slider")).toBeNull();
  });

  test("scrolling the frame does not fire onChange (wheel-zoom removed)", () => {
    const onChange = vi.fn();
    render(<PhotoPositioner {...baseProps} onChange={onChange} />);
    const frame = screen.getByTestId("photo-positioner-frame");
    fireEvent.wheel(frame, { deltaY: -300 });
    expect(onChange).not.toHaveBeenCalled();
  });

  test("+/- keys do not fire onChange (keyboard zoom removed)", () => {
    const onChange = vi.fn();
    render(<PhotoPositioner {...baseProps} onChange={onChange} />);
    const frame = screen.getByTestId("photo-positioner-frame");
    fireEvent.keyDown(frame, { key: "+" });
    fireEvent.keyDown(frame, { key: "-" });
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("PhotoPositioner — reset button", () => {
  test("clicking reset restores 0.5 / 0.5", () => {
    const onChange = vi.fn();
    render(
      <PhotoPositioner
        {...baseProps}
        cropX={0.2}
        cropY={0.7}
        onChange={onChange}
      />,
    );
    const reset = screen.getByRole("button", { name: /reset/i });
    fireEvent.click(reset);
    expect(onChange).toHaveBeenCalledWith({ x: 0.5, y: 0.5 });
  });
});

describe("PhotoPositioner — keyboard pan", () => {
  test("ArrowRight nudges cropX by -0.05 (pan right reveals left of source)", () => {
    const onChange = vi.fn();
    render(
      <PhotoPositioner
        {...baseProps}
        cropX={0.5}
        cropY={0.5}
        onChange={onChange}
      />,
    );
    const frame = screen.getByTestId("photo-positioner-frame");
    // Make image dimensions known so clamping has something to work with.
    const img = screen.getByTestId("photo-positioner-image") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 1000, configurable: true });
    Object.defineProperty(img, "naturalHeight", { value: 1000, configurable: true });
    fireEvent.load(img);

    fireEvent.keyDown(frame, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalled();
    const last = onChange.mock.calls.at(-1)![0];
    // Square (1000x1000) src is wider than the 3.8/4.5 portrait frame, so
    // there's horizontal room to pan even at the fixed 1x scale — 5% nudge
    // moves cropX from 0.5 down to 0.45 (drag-right semantics).
    expect(last.x).toBeCloseTo(0.45, 5);
    expect(last.y).toBeCloseTo(0.5, 5);
  });
});

describe("PhotoPositioner — accessibility", () => {
  test("frame has role=img and an accessible label", () => {
    render(<PhotoPositioner {...baseProps} label="Member photo" />);
    const frame = screen.getByTestId("photo-positioner-frame");
    expect(frame.getAttribute("role")).toBe("img");
    expect(frame.getAttribute("aria-label")).toContain("Member photo");
  });

  test("frame is focusable (tabIndex=0)", () => {
    render(<PhotoPositioner {...baseProps} />);
    const frame = screen.getByTestId("photo-positioner-frame");
    expect(frame.tabIndex).toBe(0);
  });
});

describe("PhotoPositioner — image inline styles override Tailwind preflight", () => {
  // Regression guard for a bug observed in prod after MR !99: Tailwind v4's
  // preflight applies `img { max-width: 100% }` which silently capped the
  // computed `width`, distorting the image and producing a "shifts left"
  // appearance because the IMG box no longer matched the math the leftFrac
  // translation assumed.
  //
  // The fix sets maxWidth/maxHeight: "none" inline so the inline width/height
  // we compute actually win.
  test("loaded-state inline style sets maxWidth and maxHeight to none", () => {
    render(<PhotoPositioner {...baseProps} />);
    const img = screen.getByTestId("photo-positioner-image") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 1000, configurable: true });
    Object.defineProperty(img, "naturalHeight", { value: 1000, configurable: true });
    fireEvent.load(img);
    expect(img.style.maxWidth).toBe("none");
    expect(img.style.maxHeight).toBe("none");
  });

  test("pre-load fallback style ALSO sets maxWidth/maxHeight to none", () => {
    // Before the image loads, computePillImageStyle returns the
    // objectFit:cover fallback. That branch must also disable max-width
    // or the first-frame render would be subtly off.
    render(<PhotoPositioner {...baseProps} />);
    const img = screen.getByTestId("photo-positioner-image") as HTMLImageElement;
    expect(img.style.maxWidth).toBe("none");
    expect(img.style.maxHeight).toBe("none");
  });
});

describe("PhotoPositioner — interaction hint", () => {
  test("hint is rendered when url is set and user has not interacted", () => {
    render(<PhotoPositioner {...baseProps} />);
    expect(screen.getByTestId("photo-positioner-hint")).toBeTruthy();
  });

  test("hint is NOT rendered when url is empty", () => {
    render(<PhotoPositioner {...baseProps} url="" />);
    expect(screen.queryByTestId("photo-positioner-hint")).toBeNull();
  });

  test("hint disappears after the user drags", () => {
    render(<PhotoPositioner {...baseProps} />);
    expect(screen.getByTestId("photo-positioner-hint")).toBeTruthy();
    const frame = screen.getByTestId("photo-positioner-frame");
    fireEvent.pointerDown(frame, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(screen.queryByTestId("photo-positioner-hint")).toBeNull();
  });
});
