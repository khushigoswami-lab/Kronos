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

  it("renders nothing once credentials are validated and reports are fetched", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      if (typeof url === "string" && url.includes("/bni-fetch/status")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            lastFetchByType: {
              PALMS: { success: true },
              SPONSOR: { success: true },
              SLIPS_AUDIT: { success: true },
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ isValidated: true }),
      };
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

  it("shows pulling data notice when credentials exist but validation or fetch is in progress", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: false }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(
      await screen.findByText(/BNI account connected/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(screen.queryByText("In Progress")).not.toBeInTheDocument();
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
    expect(screen.queryByText("In Progress")).not.toBeInTheDocument();
  });

  it("shows Connected for reports with successful fetch history", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      if (typeof url === "string" && url.includes("/bni-fetch/status")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            activeJob: { id: "job-1", status: "PROCESSING", reportTypes: ["PALMS"] },
            lastFetchByType: {
              PALMS: null,
              SPONSOR: { success: true, completedAt: "2026-09-22T01:00:00.000Z" },
              SLIPS_AUDIT: { success: true, completedAt: "2026-09-22T01:00:00.000Z" },
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ isValidated: true }),
      };
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(await screen.findByText("BNI account connected — pulling your chapter's data...")).toBeInTheDocument();
    expect(screen.getAllByText("Connected")).toHaveLength(2);
    expect(screen.getByText("In Progress")).toBeInTheDocument();
  });

  it("shows Failed when last fetch failed and no active job", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      if (typeof url === "string" && url.includes("/bni-fetch/status")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            activeJob: null,
            lastFetchByType: {
              PALMS: { success: false, errorMessage: "timeout" },
              SPONSOR: { success: true },
              SLIPS_AUDIT: { success: true },
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ isValidated: true }),
      };
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(await screen.findByText("Failed")).toBeInTheDocument();
    expect(screen.getAllByText("Connected")).toHaveLength(2);
  });

  it("shows Waiting when there is no active job and no fetch history yet", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockImplementation(async (url: string) => {
      if (typeof url === "string" && url.includes("/bni-fetch/status")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            activeJob: null,
            lastFetchByType: {
              PALMS: null,
              SPONSOR: null,
              SLIPS_AUDIT: null,
            },
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ isValidated: true }),
      };
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(await screen.findAllByText("Waiting")).toHaveLength(3);
    expect(screen.queryByText("In Progress")).not.toBeInTheDocument();
  });
});
