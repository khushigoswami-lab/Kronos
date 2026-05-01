import { describe, test, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProductMediaSection } from "./ProductMediaSection";

const baseProps = {
  token: "tok",
  memberId: "m1",
};

describe("ProductMediaSection — initial mode derivation", () => {
  test("starts in photos mode when neither is set (default)", () => {
    render(
      <ProductMediaSection
        {...baseProps}
        videoUrl=""
        productPhotos={[]}
        onVideoChange={() => {}}
        onProductPhotosChange={() => {}}
      />,
    );
    const photosBtn = screen.getByRole("tab", { name: /^photos$/i });
    expect(photosBtn.getAttribute("aria-selected")).toBe("true");
  });

  test("starts in video mode when video is already set", () => {
    render(
      <ProductMediaSection
        {...baseProps}
        videoUrl="/uploads/v.mp4"
        productPhotos={[]}
        onVideoChange={() => {}}
        onProductPhotosChange={() => {}}
      />,
    );
    const videoBtn = screen.getByRole("tab", { name: /^video$/i });
    expect(videoBtn.getAttribute("aria-selected")).toBe("true");
  });

  test("starts in photos mode when photos are set", () => {
    render(
      <ProductMediaSection
        {...baseProps}
        videoUrl=""
        productPhotos={["/uploads/a.jpg"]}
        onVideoChange={() => {}}
        onProductPhotosChange={() => {}}
      />,
    );
    const photosBtn = screen.getByRole("tab", { name: /^photos$/i });
    expect(photosBtn.getAttribute("aria-selected")).toBe("true");
  });
});

describe("ProductMediaSection — switch flow", () => {
  test("switching modes when no current data switches without confirm", () => {
    render(
      <ProductMediaSection
        {...baseProps}
        videoUrl=""
        productPhotos={[]}
        onVideoChange={() => {}}
        onProductPhotosChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /^video$/i }));
    expect(screen.getByRole("tab", { name: /^video$/i }).getAttribute("aria-selected")).toBe("true");
    // No confirm dialog rendered
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("switching modes when current mode has data opens a confirm dialog", () => {
    render(
      <ProductMediaSection
        {...baseProps}
        videoUrl=""
        productPhotos={["/uploads/a.jpg", "/uploads/b.jpg"]}
        onVideoChange={() => {}}
        onProductPhotosChange={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /^video$/i }));
    // Dialog open with Switch to Video header
    expect(screen.getByRole("heading", { name: /switch to video/i })).toBeInTheDocument();
    // Counts the items pluralized
    expect(screen.getByText(/2 product photos you've uploaded/i)).toBeInTheDocument();
  });

  test("confirming switch clears the outgoing mode's data", () => {
    const onVideoChange = vi.fn();
    const onProductPhotosChange = vi.fn();
    render(
      <ProductMediaSection
        {...baseProps}
        videoUrl=""
        productPhotos={["/uploads/a.jpg"]}
        onVideoChange={onVideoChange}
        onProductPhotosChange={onProductPhotosChange}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /^video$/i }));
    fireEvent.click(screen.getByTestId("product-media-confirm-switch"));
    // Photos cleared (outgoing mode), video onChange not invoked yet
    // (member hasn't uploaded a video).
    expect(onProductPhotosChange).toHaveBeenCalledWith([]);
    expect(onVideoChange).not.toHaveBeenCalled();
    // Active mode now video
    expect(screen.getByRole("tab", { name: /^video$/i }).getAttribute("aria-selected")).toBe("true");
  });

  test("cancelling switch keeps current mode and data", () => {
    const onVideoChange = vi.fn();
    const onProductPhotosChange = vi.fn();
    render(
      <ProductMediaSection
        {...baseProps}
        videoUrl=""
        productPhotos={["/uploads/a.jpg"]}
        onVideoChange={onVideoChange}
        onProductPhotosChange={onProductPhotosChange}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: /^video$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(onVideoChange).not.toHaveBeenCalled();
    expect(onProductPhotosChange).not.toHaveBeenCalled();
    expect(screen.getByRole("tab", { name: /^photos$/i }).getAttribute("aria-selected")).toBe("true");
  });
});
