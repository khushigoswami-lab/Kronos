import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ process: vi.fn(), send: vi.fn() }));
vi.mock("@/lib/roles/chapter-provisioning-notification-processor", () => ({
  processPendingChapterProvisioningNotifications: m.process,
}));
vi.mock("@/lib/email", () => ({ sendChapterProvisionedSetupEmail: m.send }));
vi.mock("@/lib/prisma", () => ({ prisma: { fixture: true } }));

import { POST } from "../route";

function request(apiKey?: string) {
  return new NextRequest("https://app.test/api/internal/chapter-provisioning/notifications", {
    method: "POST",
    headers: apiKey ? { "x-api-key": apiKey } : {},
  });
}

describe("POST /api/internal/chapter-provisioning/notifications", () => {
  beforeEach(() => {
    vi.stubEnv("WORKER_API_KEY", "fixture-worker-key");
    m.process.mockResolvedValue({ claimed: 1, sent: 1, movedToReview: 0 });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("rejects absent and wrong machine credentials before processing", async () => {
    expect((await POST(request())).status).toBe(401);
    expect((await POST(request("wrong-key"))).status).toBe(401);
    expect(m.process).not.toHaveBeenCalled();
  });

  it("uses a POST-only bounded processor and passes only safe delivery metadata to email", async () => {
    const response = await POST(request("fixture-worker-key"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { claimed: 1, sent: 1, movedToReview: 0 } });
    const dependencies = m.process.mock.calls[0][0];
    expect(dependencies).toEqual(expect.objectContaining({ prisma: { fixture: true } }));
    await dependencies.deliver({
      deliveryKey: "opaque-delivery-key",
      recipientEmail: "admin@example.test",
      recipientName: "Admin User",
      chapterName: "Chapter One",
    });
    expect(m.send).toHaveBeenCalledWith({
      to: "admin@example.test", recipientName: "Admin User", chapterName: "Chapter One",
    });
  });
});
