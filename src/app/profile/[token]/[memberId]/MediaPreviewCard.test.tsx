/**
 * MediaPreviewCard tests.
 *
 * Covers:
 *   - Per-category preview frame classes + img object-fit (photo: cover,
 *     logo: contain, video: <video> element)
 *   - Empty state placeholder text
 *   - Product grid rendering 5 filled + 3 empty when maxItems=8
 *   - Photo/logo are replace-only (no Remove); video Remove invokes
 *     onChange(""); product Remove invokes onChangeMulti(arr w/o index)
 *   - Lightbox opens on tile click and closes on ESC
 */

import { describe, test, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import {
  MediaPreviewCard,
  getPreviewFrameClasses,
} from "./MediaPreviewCard";

// ── jsdom doesn't implement PointerEvent or layout — stub the bits the
// PhotoPositioner drag interaction touches (see PhotoPositioner.test.tsx). ──
beforeEach(() => {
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
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = vi.fn();
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = vi.fn();
  }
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

const singleBase = {
  token: "tok",
  memberId: "m1",
  onChange: () => {},
};

const productBase = {
  token: "tok",
  memberId: "m1",
};

describe("getPreviewFrameClasses (pure helper)", () => {
  test("photo → portrait 3.8/4.5 aspect", () => {
    expect(getPreviewFrameClasses("photo")).toContain("aspect-[3.8/4.5]");
  });

  test("logo → 3/2 white card", () => {
    const cls = getPreviewFrameClasses("logo");
    expect(cls).toContain("aspect-[3/2]");
    expect(cls).toContain("bg-white");
  });

  test("video → 16:9 black backdrop", () => {
    const cls = getPreviewFrameClasses("video");
    expect(cls).toContain("aspect-video");
    expect(cls).toContain("bg-black");
  });
});

describe("MediaPreviewCard — photo category", () => {
  test("renders PhotoPositioner with pill frame and the photo URL", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value="/uploads/c/m/photo-v1.jpg"
        label="Member Photo"
      />,
    );
    // Photo branch now uses PhotoPositioner instead of a static <img>.
    const frame = screen.getByTestId("photo-positioner-frame");
    expect(frame.className).toContain("aspect-[3.8/4.5]");
    expect(frame.className).toContain("rounded-full");

    const img = screen.getByTestId("photo-positioner-image") as HTMLImageElement;
    // Path conversion: /uploads/... → /api/uploads/...
    expect(img.src).toContain("/api/uploads/c/m/photo-v1.jpg");
  });

  test("does not render a zoom slider (removed 2026-07-06)", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value="/uploads/c/m/photo.jpg"
        photoCropX={0.4}
        photoCropY={0.6}
        photoCropZoom={2.2}
      />,
    );
    expect(screen.queryByRole("slider")).toBeNull();
  });

  test("PhotoPositioner drag triggers onCropChange, preserving the existing zoom", () => {
    // Zoom is no longer user-editable, but a historical photoCropZoom value
    // must still pass through unchanged so an already-approved zoomed photo
    // doesn't silently reset when the member merely repositions it.
    const onCropChange = vi.fn();
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value="/uploads/c/m/photo.jpg"
        photoCropX={0.5}
        photoCropY={0.5}
        photoCropZoom={2.2}
        onCropChange={onCropChange}
      />,
    );
    const frame = screen.getByTestId("photo-positioner-frame");
    const img = screen.getByTestId("photo-positioner-image") as HTMLImageElement;
    Object.defineProperty(img, "naturalWidth", { value: 1000, configurable: true });
    Object.defineProperty(img, "naturalHeight", { value: 1000, configurable: true });
    fireEvent.load(img);

    fireEvent.pointerDown(frame, { pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(frame, { pointerId: 1, clientX: 138, clientY: 100 });
    fireEvent.pointerUp(frame, { pointerId: 1, clientX: 138, clientY: 100 });

    expect(onCropChange).toHaveBeenCalled();
    const last = onCropChange.mock.calls.at(-1)![0];
    expect(last.zoom).toBeCloseTo(2.2, 5);
  });

  test("renders Add photo affordance when value is blank", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value=""
        label="Member Photo"
      />,
    );
    expect(
      screen.getByRole("button", { name: /add photo/i }),
    ).toBeInTheDocument();
  });

  test("photo is replace-only: no Remove control is rendered (single pane)", () => {
    const onChange = vi.fn();
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value="/uploads/c/m/photo.jpg"
        onChange={onChange}
      />,
    );
    expect(screen.queryByTestId("photo-remove-button")).toBeNull();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();
    // Replace stays available.
    expect(screen.getByTestId("photo-replace-button")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  test("photo is replace-only: no Remove control in the two-pane diff, Revert stays", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value="/uploads/c/m/new.jpg"
        photoCropX={0.5}
        photoCropY={0.5}
        photoCropZoom={1}
        originalPhoto={{
          url: "/uploads/c/m/old.jpg",
          cropX: 0.3,
          cropY: 0.4,
          cropZoom: 1,
        }}
      />,
    );
    expect(screen.queryByTestId("photo-remove-button")).toBeNull();
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();
    expect(screen.getByRole("button", { name: /revert/i })).toBeInTheDocument();
  });

  test("renders Current vs Proposed two-pane when originalPhoto differs from value", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value="/uploads/c/m/new.jpg"
        photoCropX={0.5}
        photoCropY={0.5}
        photoCropZoom={1}
        originalPhoto={{
          url: "/uploads/c/m/old.jpg",
          cropX: 0.3,
          cropY: 0.4,
          cropZoom: 1,
        }}
      />,
    );
    // Two panes → Current pill + Proposed positioner + Pending review badge
    // + Revert button.
    expect(screen.getByTestId("photo-pill-view")).toBeInTheDocument();
    expect(screen.getByTestId("photo-positioner-frame")).toBeInTheDocument();
    expect(screen.getByText(/pending review/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /revert/i })).toBeInTheDocument();
  });

  test("originalPhoto={null} (first-time member) renders single editable pane", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value=""
        originalPhoto={null}
      />,
    );
    // Empty PhotoPositioner with the Add photo affordance, no Pending /
    // Revert UI, no Current pill.
    expect(screen.getByTestId("photo-positioner-frame")).toBeInTheDocument();
    expect(screen.queryByTestId("photo-pill-view")).toBeNull();
    expect(screen.queryByText(/pending review/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /revert/i })).toBeNull();
  });
});

describe("MediaPreviewCard — logo category", () => {
  test("renders white-bg frame with object-contain when value present", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="logo"
        value="/uploads/c/m/logo.png"
        label="Company Logo"
      />,
    );
    const frame = screen.getByTestId("media-preview-frame");
    expect(frame.className).toContain("aspect-[3/2]");
    expect(frame.className).toContain("bg-white");

    const img = screen.getByTestId("media-preview-image") as HTMLImageElement;
    expect(img.className).toContain("object-contain");
  });

  test("logo is replace-only: no Remove control, Replace stays", () => {
    const onChange = vi.fn();
    render(
      <MediaPreviewCard
        {...singleBase}
        category="logo"
        value="/uploads/c/m/logo.png"
        label="Company Logo"
        onChange={onChange}
      />,
    );
    expect(screen.queryByRole("button", { name: /remove/i })).toBeNull();
    expect(screen.queryByTitle("Remove")).toBeNull();
    expect(screen.getByTitle("Replace")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  test("video preview is NOT wrapped in a zoom button (video has its own controls)", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="video"
        value="/uploads/c/m/promo.mp4"
        label="Promo"
      />,
    );
    expect(screen.queryByTestId("media-preview-zoom-button")).toBeNull();
  });
});

describe("MediaPreviewCard — video category", () => {
  test("renders <video> element with controls when value present", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="video"
        value="/uploads/c/m/promo.mp4"
        label="Promo Video"
      />,
    );
    const video = screen.getByTestId(
      "media-preview-video",
    ) as HTMLVideoElement;
    expect(video.tagName).toBe("VIDEO");
    expect(video.controls).toBe(true);
    expect(video.preload).toBe("metadata");
    expect(video.src).toContain("/api/uploads/c/m/promo.mp4");
  });

  test("video still has Remove, which calls onChange('')", () => {
    const onChange = vi.fn();
    render(
      <MediaPreviewCard
        {...singleBase}
        category="video"
        value="/uploads/c/m/promo.mp4"
        label="Promo Video"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByTitle("Remove"));
    expect(onChange).toHaveBeenCalledWith("");
  });

  test("empty state shows placeholder", () => {
    render(
      <MediaPreviewCard
        {...singleBase}
        category="video"
        value=""
        label="Promo Video"
      />,
    );
    expect(screen.getByText(/preview will appear here/i)).toBeInTheDocument();
  });
});

describe("MediaPreviewCard — product category (multi)", () => {
  test("renders 5 filled tiles + 3 empty tiles when maxItems=8", () => {
    render(
      <MediaPreviewCard
        {...productBase}
        category="product"
        values={[
          "/uploads/c/m/p1.jpg",
          "/uploads/c/m/p2.jpg",
          "/uploads/c/m/p3.jpg",
          "/uploads/c/m/p4.jpg",
          "/uploads/c/m/p5.jpg",
        ]}
        onChangeMulti={() => {}}
        maxItems={8}
        label="Product Photos"
      />,
    );

    expect(screen.getAllByTestId("product-tile-filled")).toHaveLength(5);
    expect(screen.getAllByTestId("product-tile-empty")).toHaveLength(3);
  });

  test("Remove on a filled tile calls onChangeMulti with that tile dropped", () => {
    const onChangeMulti = vi.fn();
    render(
      <MediaPreviewCard
        {...productBase}
        category="product"
        values={["/uploads/c/m/a.jpg", "/uploads/c/m/b.jpg", "/uploads/c/m/c.jpg"]}
        onChangeMulti={onChangeMulti}
      />,
    );
    const filled = screen.getAllByTestId("product-tile-filled");
    // Click the second tile's Remove button.
    const removeBtn = within(filled[1]).getByRole("button", {
      name: /remove/i,
    });
    fireEvent.click(removeBtn);
    expect(onChangeMulti).toHaveBeenCalledWith([
      "/uploads/c/m/a.jpg",
      "/uploads/c/m/c.jpg",
    ]);
  });

  test("clicking a filled tile opens the lightbox; ESC closes it", () => {
    render(
      <MediaPreviewCard
        {...productBase}
        category="product"
        values={["/uploads/c/m/a.jpg", "/uploads/c/m/b.jpg"]}
        onChangeMulti={() => {}}
      />,
    );
    // Open
    const filled = screen.getAllByTestId("product-tile-filled");
    const openBtn = within(filled[0]).getByRole("button", {
      name: /open product image 1/i,
    });
    fireEvent.click(openBtn);

    // The Radix Dialog renders the title (sr-only) when open.
    expect(screen.getByText(/^Product image 1$/)).toBeInTheDocument();

    // Close via ESC on the document.
    fireEvent.keyDown(document.body, { key: "Escape", code: "Escape" });
    // After close, the lightbox title should no longer be in the DOM.
    expect(screen.queryByText(/^Product image 1$/)).toBeNull();
  });

  test("Bulk-upload button is shown when there are empty slots, count matches", () => {
    render(
      <MediaPreviewCard
        {...productBase}
        category="product"
        values={["/uploads/c/m/a.jpg", "/uploads/c/m/b.jpg"]}
        onChangeMulti={() => {}}
        maxItems={8}
      />,
    );
    const bulk = screen.getByTestId("product-bulk-upload") as HTMLButtonElement;
    expect(bulk).toBeInTheDocument();
    // 8 - 2 = 6 remaining
    expect(bulk.textContent).toMatch(/up to 6 photos/i);
  });

  test("Bulk-upload button uses singular 'photo' when only 1 slot remains", () => {
    render(
      <MediaPreviewCard
        {...productBase}
        category="product"
        values={[
          "/uploads/c/m/a.jpg",
          "/uploads/c/m/b.jpg",
          "/uploads/c/m/c.jpg",
          "/uploads/c/m/d.jpg",
          "/uploads/c/m/e.jpg",
          "/uploads/c/m/f.jpg",
          "/uploads/c/m/g.jpg",
        ]}
        onChangeMulti={() => {}}
        maxItems={8}
      />,
    );
    const bulk = screen.getByTestId("product-bulk-upload");
    expect(bulk.textContent).toMatch(/up to 1 photo[^s]/i);
  });

  test("Bulk-upload button is hidden when grid is full", () => {
    render(
      <MediaPreviewCard
        {...productBase}
        category="product"
        values={Array.from({ length: 8 }, (_, i) => `/uploads/c/m/p${i}.jpg`)}
        onChangeMulti={() => {}}
        maxItems={8}
      />,
    );
    expect(screen.queryByTestId("product-bulk-upload")).toBeNull();
  });

  test("Bulk-upload picker has multiple attribute and image accept filter", () => {
    const { container } = render(
      <MediaPreviewCard
        {...productBase}
        category="product"
        values={[]}
        onChangeMulti={() => {}}
        maxItems={8}
      />,
    );
    // The hidden bulk input is a sibling of the visible button. We can't
    // easily query it by role (it's hidden), so reach in via the test-id'd
    // wrapper element's containing card.
    const bulkBtn = screen.getByTestId("product-bulk-upload");
    const wrapper = bulkBtn.closest("div");
    expect(wrapper).not.toBeNull();
    const input = wrapper!.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.multiple).toBe(true);
    expect(input.accept).toMatch(/image\/jpeg/);
    expect(input.accept).toMatch(/image\/png/);
    // container is unused but ensures no rendering errors
    expect(container).toBeInTheDocument();
  });
});
