import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PptGenerationProgress } from "../PptGenerationProgress";
import type { GenerateProgress } from "@/hooks/usePptGenerationJob";

const base: GenerateProgress = {
  phase: "queued", phaseLabel: "Queued", jobId: "job", statusUrl: null,
  downloadUrl: null, filename: null, slidesCount: 0, warnings: [], error: null,
};
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it.each(["default", "compact"] as const)("matches the exact Ready detail punctuation in %s", (variant) => {
  const expiresAt = "2026-10-19T04:00:42Z";
  render(<PptGenerationProgress variant={variant} progress={{
    ...base, phase: "done", phaseLabel: "Ready", slidesCount: 8,
    artifactSize: 163_000_000, startedAt: "2026-10-18T04:00:00Z",
    completedAt: "2026-10-18T04:00:42Z", expiresAt,
  }} />);
  // loader-spec.md 3.2 Ready: "{N} slides . {size} . built in {mm:ss}. Available until {expiry}."
  expect(screen.getByText(`8 slides . 163 MB . built in 0:42. Available until ${new Date(expiresAt).toLocaleString()}.`)).toBeInTheDocument();
});

it.each(["default", "compact"] as const)("explains the browser download step on the %s Ready card", (variant) => {
  render(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "done", phaseLabel: "Ready", downloadUrl: "/deck.zip", filename: "deck.zip" }} />);
  // loader-spec.md 3.2 Ready card: "Your browser downloads the file next. Large files can take a minute."
  expect(screen.getByText("Your browser downloads the file next. Large files can take a minute.")).toBeInTheDocument();
});

it("keeps compact Ready guidance when Meeting Build supplies the download control outside the card", () => {
  render(<PptGenerationProgress variant="compact" showDownload={false} progress={{ ...base, phase: "done", phaseLabel: "Ready", downloadUrl: "/deck.zip" }} />);
  expect(screen.queryByRole("link")).not.toBeInTheDocument();
  expect(screen.getByText("Your browser downloads the file next. Large files can take a minute.")).toBeInTheDocument();
  expect(screen.getByText("Unzip the file, then open main.pptx. Keep the presentations folder next to it.")).toBeInTheDocument();
});

describe.each(["default", "compact"] as const)("shared loader %s", (variant) => {
  it("uses the spec 3.2 16px headline size", () => {
    render(<PptGenerationProgress variant={variant} progress={base} />);
    expect(screen.getByTestId("generate-status-line")).toHaveClass("text-base");
  });
  it("waits for authoritative resume metadata without showing a fresh zero or stale elapsed", () => {
    render(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "rendering", isResuming: true }} />);
    expect(screen.getByTestId("generate-status-line")).toHaveTextContent("Checking Your Deck");
    expect(screen.queryByText(/Elapsed/)).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d+\s*%/);
  });
  it.each(["done", "error"] as const)("starts a fresh fallback clock after %s, preserving it across working stages", (phase) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-15T04:00:00Z"));
    const { rerender } = render(<PptGenerationProgress variant={variant} progress={{ ...base, phase }} />);
    act(() => { vi.advanceTimersByTime(120_000); });
    rerender(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "rendering" }} />);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText("Elapsed 0:01")).toBeInTheDocument();
    rerender(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "packaging" }} />);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByText("Elapsed 0:02")).toBeInTheDocument();
    rerender(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "rendering", jobId: "other", startedAt: "2026-10-15T04:01:00Z" }} />);
    expect(screen.getByText("Elapsed 1:02")).toBeInTheDocument();
  });
  it.each([
    ["queued", { isPreparing: true }, "Collecting Your Meeting Data", "Reading members, roles and slide settings. This takes a few seconds."],
    ["queued", { queuePosition: 1 }, "You're Next in Line", "Another deck is being built. Yours starts as soon as it finishes."],
    ["queued", { queuePosition: 3 }, "2 Decks Ahead of Yours", "Decks are built one at a time."],
    ["queued", {}, "Queued", "Decks are built one at a time."],
    ["rendering", {}, "Building Your Slides", "This is the longest step. Photos, logos and videos are added as each slide is built."],
    ["packaging", { slidesCount: 8 }, "Saving Your File", "Checking the file and adding linked PowerPoint files. 8 slides."],
    ["rendering", { phaseLabel: "Reconnecting" }, "Reconnecting...", "We lost contact with the server. Your deck is still being built here."],
    ["rendering", { startedAt: new Date(Date.now() - 400_000).toISOString() }, "Taking Longer Than Usual", "Your deck is still being built. You can keep waiting or leave this page."],
    ["error", { error: "Please sign in again." }, "We Couldn't Finish Your Deck", "Please sign in again."],
    ["error", { errorCode: "EXPIRED" }, "This Deck Is No Longer Stored", "Build it again to get a new file."],
  ] as const)("describes %s truthfully: %s", (phase, extra, headline, detail) => {
    render(<PptGenerationProgress variant={variant} progress={{ ...base, phase, ...extra }} />);
    expect(screen.getByTestId("generate-status-line")).toHaveTextContent(headline);
    expect(screen.getByText(detail, { exact: false })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\d+\s*%|minutes? left|seconds? left/);
  });

  it("keeps the accepted timing guidance visible without inventing a completion estimate", () => {
    render(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "rendering" }} />);
    expect(screen.getByText("Usually takes about 3 to 4 minutes.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/minutes? left|seconds? left|\d+\s*%/i);
  });

  it("turns a server failure into a safe reason, action, and short reference", () => {
    render(<PptGenerationProgress
      variant={variant}
      progress={{
        ...base,
        phase: "error",
        error: "private backend detail /srv/render secret=do-not-show",
        errorCode: "RENDER_FAILED",
        diagnosticId: "22222222-2222-4222-8222-222222222222",
      }}
    />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("A slide could not be built.");
    expect(alert).toHaveTextContent("Try Again. If it fails again, send the reference to support.");
    expect(alert).toHaveTextContent("Reference: 22222222. Quote this if you ask for help.");
    expect(alert).not.toHaveTextContent("private backend detail");
  });

  it("uses server elapsed time on resume, freezes at completion, and resets for a new job", () => {
    const startedAt = new Date(Date.now() - 65_100).toISOString();
    const { rerender } = render(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "rendering", startedAt }} />);
    expect(screen.getByText(/Elapsed 1:05/)).toBeInTheDocument();
    expect(screen.getByRole("status")).not.toHaveTextContent("Elapsed");
    rerender(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "done", startedAt, completedAt: new Date(Date.parse(startedAt) + 42_000).toISOString() }} />);
    expect(screen.getByText(/built in 0:42/)).toBeInTheDocument();
    rerender(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "queued", jobId: "new", submittedAtMs: Date.now() }} />);
    expect(screen.getByText(/Elapsed 0:00/)).toBeInTheDocument();
  });

  it("keeps every warning above one native download without clicking it", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "done", downloadUrl: "/deck.zip", filename: "deck.zip", warnings: [
      { code: "SLIDE_OMITTED", slideKey: "one", label: "Missing Slide", reason: "Layout missing." },
      { code: "CHAMPION_PAGE_CAP_EXCEEDED", slideKey: "champions", configuredCap: 1, requiredPages: 3 },
    ] }} />);
    const link = screen.getByRole("link", { name: "Download Deck (ZIP)" });
    expect(document.querySelectorAll("a[download]")).toHaveLength(1);
    expect(link).toHaveAttribute("download", "deck.zip");
    const warnings = screen.getByText("Missing Slide");
    expect(warnings.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/all 3 required pages/)).toBeInTheDocument();
    expect(click).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(link).toHaveFocus();
  });

  it("announces failure and retries once with the keyboard", async () => {
    const retry = vi.fn();
    render(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "error", error: "Service unavailable." }} onRetry={retry} />);
    expect(within(screen.getByRole("alert")).getByText("Service unavailable.")).toBeInTheDocument();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(retry).toHaveBeenCalledOnce();
  });

  it("does not promise resume when browser storage is unavailable", () => {
    render(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "rendering", canResume: false }} />);
    expect(screen.getByText(/this browser couldn't save a link/i)).toBeInTheDocument();
    expect(screen.queryByText(/Come back to this page/)).not.toBeInTheDocument();
  });
  it("uses the exact resume note and a supplied retention timestamp", () => {
    const expiry = "2026-10-19T10:00:00Z";
    render(<PptGenerationProgress variant={variant} progress={{ ...base, phase: "rendering", expiresAt: expiry }} />);
    // loader-spec 3.2 line 171 (Header also resumes, L1+ b).
    expect(screen.getByText(`You can leave this page. Your deck keeps building on the server. Come back to this page on this computer and pick the same meeting date; the Download button will be here until ${new Date(expiry).toLocaleString()}.`)).toBeInTheDocument();
  });
});

it("renders minimal legacy progress, no idle card, unique announcements and guarded motion", () => {
  const { rerender, container } = render(<PptGenerationProgress progress={{ phase: "queued", phaseLabel: "Queued" }} />);
  expect(container.querySelector('[class*="animate-spin"]')?.getAttribute("class")).toContain("motion-safe:animate-spin");
  expect(screen.getByRole("status")).toHaveAttribute("aria-atomic", "true");
  rerender(<><PptGenerationProgress progress={base} /><PptGenerationProgress progress={{ ...base, phase: "rendering" }} /></>);
  const headlines = screen.getAllByTestId("generate-status-line");
  expect(headlines[0].id).not.toBe(headlines[1].id);
  rerender(<PptGenerationProgress progress={{ ...base, phase: "idle" }} />);
  expect(container).toBeEmptyDOMElement();
});
