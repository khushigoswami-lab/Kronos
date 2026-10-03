// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createChapterProvisioningNotificationPoller } from "../queue/chapter-provisioning-notifications";

describe("chapter provisioning notification worker poller", () => {
  it("uses the worker API key for a bounded POST and does not run again before its interval", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { claimed: 1, sent: 1, movedToReview: 0 } }) });
    const info = vi.fn();
    const warn = vi.fn();
    const poll = createChapterProvisioningNotificationPoller({
      baseUrl: "https://app.fixture", workerApiKey: "worker-secret", fetchImpl, info, warn, intervalMs: 60_000,
    });

    expect(await poll(1_000)).toEqual({ state: "PROCESSED", claimed: 1, sent: 1, movedToReview: 0 });
    expect(await poll(1_001)).toEqual({ state: "SKIPPED" });
    expect(fetchImpl).toHaveBeenCalledWith("https://app.fixture/api/internal/chapter-provisioning/notifications", {
      method: "POST", headers: { "x-api-key": "worker-secret" },
    });
    expect(info).toHaveBeenCalledWith("Processed chapter provisioning notifications", { claimed: 1, sent: 1, movedToReview: 0 });
    expect(warn).not.toHaveBeenCalled();
  });

  it("fails closed when machine credentials are absent and does not log a credential", async () => {
    const fetchImpl = vi.fn();
    const warn = vi.fn();
    const poll = createChapterProvisioningNotificationPoller({
      baseUrl: "https://app.fixture", workerApiKey: "", fetchImpl, info: vi.fn(), warn,
    });

    expect(await poll(1_000)).toEqual({ state: "SKIPPED" });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("Chapter provisioning notification polling skipped: worker API key is unavailable");
  });

  it("keeps a failed handoff rate-bounded and logs only its HTTP status", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    const warn = vi.fn();
    const poll = createChapterProvisioningNotificationPoller({
      baseUrl: "https://app.fixture/", workerApiKey: "worker-secret", fetchImpl, info: vi.fn(), warn, intervalMs: 60_000,
    });

    expect(await poll(1_000)).toEqual({ state: "FAILED" });
    expect(await poll(2_000)).toEqual({ state: "SKIPPED" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("Chapter provisioning notification polling failed", { status: 503 });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("worker-secret");
  });
});
