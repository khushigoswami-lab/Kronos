import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { BniConnectBanner } from "./BniConnectBanner";

describe("BniConnectBanner", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders nothing while the status fetch is in flight", () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockReturnValue(new Promise(() => {}));
    const { container } = render(<BniConnectBanner chapterId="chapter-1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when chapterId is null", () => {
    const { container } = render(<BniConnectBanner chapterId={null} />);
    expect(container).toBeEmptyDOMElement();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("renders nothing once credentials are validated", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: true }),
    });
    const { container } = render(<BniConnectBanner chapterId="chapter-1" />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("shows the connect notice when no credential row exists (404)", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ error: "No credentials found for this chapter" }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(
      await screen.findByText("Connect your BNI account to start pulling your chapter's data"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect Now" })).toHaveAttribute("href", "/settings");
  });

  it("shows the connect notice when credentials exist but are not validated", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: false }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(
      await screen.findByText("Connect your BNI account to start pulling your chapter's data"),
    ).toBeInTheDocument();
  });

  it("fetches the status endpoint for the given chapter", () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: true }),
    });
    render(<BniConnectBanner chapterId="chapter-42" />);
    expect(global.fetch).toHaveBeenCalledWith("/api/chapters/chapter-42/bni-credentials/status");
  });

  it("shows progress cards for PALMS, Sponsor, and Slips Audit in the banner", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: false }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(await screen.findByText("PALMS Report")).toBeInTheDocument();
    expect(screen.getByText("Sponsor Report")).toBeInTheDocument();
    expect(screen.getByText("Slips Audit")).toBeInTheDocument();
  });
});

