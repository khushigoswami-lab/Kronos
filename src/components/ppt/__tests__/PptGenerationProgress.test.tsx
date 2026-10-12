import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { PptGenerationProgress } from "../PptGenerationProgress";
import { describeGeneration, type GenerationView } from "@/lib/ppt/generation-progress";

const start = Date.parse("2026-10-12T10:00:00Z");
const running: GenerationView = { phase: "rendering", phaseLabel: "Rendering", startedAt: new Date(start).toISOString() };

describe("PptGenerationProgress", () => {
  it("renders visible estimated percent with matching progress semantics", () => {
    render(<PptGenerationProgress progress={{ ...running, generation: describeGeneration(running, start + 90000) }} />);
    const bar = screen.getByRole("progressbar");
    const value = Number(bar.getAttribute("aria-valuenow"));
    expect(screen.getByText(`About ${value}%`)).toBeInTheDocument();
    expect(bar).toHaveAttribute("aria-valuetext", expect.stringContaining(`about ${value} percent`));
    expect(screen.getByText("Estimate based on recent decks.")).toBeInTheDocument();
  });
  it("tolerates minimal mocks and omits unknown aria values", () => {
    render(<PptGenerationProgress progress={{ phase: "rendering", phaseLabel: "Rendering" }} />);
    expect(screen.getByText("Building Your Slides")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  });
  it("keeps the live announcement stable across clock ticks and changes it on stages", () => {
    const { rerender } = render(<PptGenerationProgress progress={{ ...running, generation: describeGeneration(running, start) }} />);
    const initial = screen.getByRole("status").textContent;
    for (let tick = 1; tick <= 10; tick++) {
      rerender(<PptGenerationProgress progress={{ ...running, generation: describeGeneration(running, start + tick * 1000) }} />);
      expect(screen.getByRole("status").textContent).toBe(initial);
    }
    rerender(<PptGenerationProgress progress={{ phase: "packaging", phaseLabel: "Packaging" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Saving Your File");
  });
  it("shows warnings before one explicit native ready link without clicking it", () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const { container } = render(<PptGenerationProgress progress={{ phase: "done", phaseLabel: "Ready", slidesCount: 273,
      artifactSize: 162815051, downloadUrl: "/api/ppt/jobs/test/download", filename: "test.zip" }} warnings={<p>Test warning</p>} />);
    const link = screen.getByRole("link", { name: "Download Deck (ZIP)" });
    expect(container.querySelectorAll("a[download]")).toHaveLength(1);
    expect(link).toHaveAttribute("download", "test.zip");
    expect(screen.getByText("Test warning").compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(click).not.toHaveBeenCalled();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
    click.mockRestore();
  });
  it("shows a safe failure, a short reference, and a working retry", () => {
    const retry = vi.fn();
    render(<PptGenerationProgress progress={{ phase: "error", phaseLabel: "Error", errorCode: "RENDER_FAILED",
      diagnosticId: "abcd1234-more", error: "Traceback /private/file" }} onRetry={retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("A slide could not be built.");
    expect(screen.getByText(/Reference: abcd1234/)).toBeInTheDocument();
    expect(screen.queryByText(/Traceback/)).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(retry).toHaveBeenCalledOnce();
  });
  it("disables retries until the server's Retry-After deadline", () => {
    const progress: GenerationView = { phase: "error", phaseLabel: "Error", errorCode: "HTTP_429", retryAtMs: start + 7000 };
    const { rerender } = render(<PptGenerationProgress progress={{ ...progress, generation: describeGeneration(progress, start) }} onRetry={vi.fn()} />);
    expect(screen.getByRole("button", { name: /Try Again in 7 seconds/ })).toBeDisabled();
    rerender(<PptGenerationProgress progress={{ ...progress, generation: describeGeneration(progress, start + 7000) }} onRetry={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Try Again" })).toBeEnabled();
  });
  it("uses semantic tokens and guarded motion only", () => {
    const source = readFileSync("src/components/ppt/PptGenerationProgress.tsx", "utf8");
    expect(source).not.toMatch(/(?:text|bg|border)-(?:red|green|emerald|amber|blue|gray)-\d|#[0-9a-fA-F]{3,8}\b/);
    expect(source).not.toMatch(/(?<!motion-safe:)animate-(?:spin|pulse)/);
    expect(source).toContain("motion-reduce:transition-none");
    expect(source).toContain("min-h-[44px]");
  });
  it("tells the truth about the header's lack of resume", () => {
    render(<PptGenerationProgress progress={running} canResume={false} />);
    expect(screen.getByText("Keep this window open until the deck is ready.")).toBeInTheDocument();
    expect(screen.queryByText(/You can leave/)).not.toBeInTheDocument();
  });
});
