/**
 * MediaPreviewCard tests.
 *
 * Covers:
 *   - Per-category preview frame classes + img object-fit (photo: cover,
 *     logo: contain, video: <video> element)
 *   - Empty state placeholder text
 *   - Product grid rendering 5 filled + 3 empty when maxItems=8
 *   - Remove invokes onChange("") (single) / onChangeMulti(arr w/o index)
 *   - Lightbox opens on tile click and closes on ESC
 */

import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import {
  MediaPreviewCard,
  getPreviewFrameClasses,
} from "./MediaPreviewCard";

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

  test("forwards crop coords to PhotoPositioner via slider value", () => {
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
    const slider = screen.getByRole("slider", { name: /zoom/i }) as HTMLInputElement;
    expect(parseFloat(slider.value)).toBeCloseTo(2.2, 5);
  });

  test("PhotoPositioner onChange triggers onCropChange", () => {
    const onCropChange = vi.fn();
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value="/uploads/c/m/photo.jpg"
        photoCropX={0.5}
        photoCropY={0.5}
        photoCropZoom={1}
        onCropChange={onCropChange}
      />,
    );
    const slider = screen.getByRole("slider", { name: /zoom/i }) as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "2" } });
    expect(onCropChange).toHaveBeenCalled();
    const last = onCropChange.mock.calls.at(-1)![0];
    expect(last.zoom).toBeCloseTo(2, 5);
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

  test("Remove button calls onChange('')", () => {
    const onChange = vi.fn();
    render(
      <MediaPreviewCard
        {...singleBase}
        category="photo"
        value="/uploads/c/m/photo.jpg"
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /remove/i }));
    expect(onChange).toHaveBeenCalledWith("");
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
});
