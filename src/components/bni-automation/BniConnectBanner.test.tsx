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
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("asks for explicit validation when credentials exist but no validation was requested", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: false }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(await screen.findByText("Validate BNI credentials in Settings before enabling report fetches.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("href", "/settings");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows the validation error returned by the credentials status endpoint", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: false, validationError: "Invalid BNI password" }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);

    expect(await screen.findByText(/Invalid BNI password/)).toBeInTheDocument();
  });

  it("shows the error banner when /bni-credentials/status reports hasValidationError", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        hasCredentials: true,
        isValidated: false,
        validationStatus: "FAILED",
        hasValidationError: true,
      }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);

    expect(
      await screen.findByText(/BNI connection error: Credential validation failed/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Update Credentials" })).toHaveAttribute(
      "href",
      "/settings",
    );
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

  it("shows a progress bar instead of per-report cards", async () => {
    (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ isValidated: true }),
    });
    render(<BniConnectBanner chapterId="chapter-1" />);
    expect(await screen.findByText("0 of 3 reports ready")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
    expect(screen.queryByText("PALMS Report")).not.toBeInTheDocument();
    expect(screen.queryByText("Sponsor Report")).not.toBeInTheDocument();
    expect(screen.queryByText("Slips Audit")).not.toBeInTheDocument();
  });

  it("counts successful reports on the progress bar while fetching", async () => {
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
    expect(screen.getByText("2 of 3 reports ready")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByText(/Fetching/)).toBeInTheDocument();
  });

  it("notes failed reports under the progress bar", async () => {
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
    expect(await screen.findByText("2 of 3 reports ready")).toBeInTheDocument();
    expect(
      screen.getByText(/One or more reports failed/),
    ).toBeInTheDocument();
  });

  it("shows 0 of 3 when there is no active job and no fetch history yet", async () => {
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
    expect(await screen.findByText("0 of 3 reports ready")).toBeInTheDocument();
    expect(screen.queryByText(/Fetching/)).not.toBeInTheDocument();
  });
});
