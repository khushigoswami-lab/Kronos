import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const { toast } = vi.hoisted(() => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("sonner", () => ({ toast }));

import { FetchButton } from "./FetchButton";

function respond(status: number, body: Record<string, unknown>) {
  (global.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body });
}

async function pressFetch() {
  fireEvent.click(screen.getByRole("button", { name: /fetch reports/i }));
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
}

describe("FetchButton — R&T lock messages (T3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("an ordinary fetch keeps the usual toast and reports the job", async () => {
    respond(200, { success: true, jobId: "job-1", message: "Fetch job created successfully" });
    const onFetchStarted = vi.fn();
    render(<FetchButton chapterId="chapter-1" onFetchStarted={onFetchStarted} />);

    await pressFetch();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Fetch started for PALMS, SPONSOR, SLIPS_AUDIT, VISITOR"));
    expect(onFetchStarted).toHaveBeenCalledWith("job-1");
  });

  it("a reduced fetch shows the server's R&T message (what was skipped and what was queued), not the generic toast", async () => {
    const message = "R&T locked at Tue 6 Oct, 21:35 IST. Slips Audit and PALMS were skipped for the Wed 7 Oct meeting. Sponsor and Visitor were queued.";
    respond(200, { success: true, jobId: "job-2", message, droppedReportTypes: ["PALMS", "SLIPS_AUDIT"], rtLock: { state: "LOCKED", meetingDate: "2026-10-07" } });
    const onFetchStarted = vi.fn();
    render(<FetchButton chapterId="chapter-1" onFetchStarted={onFetchStarted} />);

    await pressFetch();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(message));
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(onFetchStarted).toHaveBeenCalledWith("job-2");
  });

  it("a fetch queued behind the lock shows the 'queued behind' message", async () => {
    const message = "Queued behind the R&T lock for Wed 7 Oct (21:30 IST). If the lock succeeds, Slips Audit and PALMS will be skipped.";
    respond(200, { success: true, jobId: "job-3", message, rtLock: { state: "PENDING", meetingDate: "2026-10-07" } });
    render(<FetchButton chapterId="chapter-1" />);

    await pressFetch();

    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(message));
  });

  it("a refused fetch (everything frozen) shows the error and does not report a job", async () => {
    const error = "R&T locked at Tue 6 Oct, 21:35 IST. Slips Audit and PALMS cannot be re-fetched for the Wed 7 Oct meeting until the meeting day ends.";
    respond(409, { error, code: "RT_LOCKED" });
    const onFetchStarted = vi.fn();
    render(<FetchButton chapterId="chapter-1" onFetchStarted={onFetchStarted} />);

    await pressFetch();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(error));
    expect(toast.success).not.toHaveBeenCalled();
    expect(onFetchStarted).not.toHaveBeenCalled();
  });

  it("onFetchStarted is only called when the server returned a job id", async () => {
    respond(200, { success: true });
    const onFetchStarted = vi.fn();
    render(<FetchButton chapterId="chapter-1" onFetchStarted={onFetchStarted} />);

    await pressFetch();

    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(onFetchStarted).not.toHaveBeenCalled();
  });
});
