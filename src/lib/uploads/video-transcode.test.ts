import { afterEach, describe, expect, it, vi } from "vitest";
import { waitForPublicVideoTranscode } from "./video-transcode";

const input = {
  token: "token",
  memberId: "member-1",
  sourceUrl: "/uploads/chapter-1/member-1/video-v1.mp4",
  jobId: "00000000-0000-4000-8000-000000000001",
};

describe("waitForPublicVideoTranscode", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries transient receipt unavailability until the verified derivative is ready", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response("restart", { status: 502 }))
      .mockResolvedValueOnce(new Response("warming", { status: 503 }))
      .mockResolvedValueOnce(Response.json({
        jobId: input.jobId,
        status: "READY",
        sourceUrl: input.sourceUrl,
        derivedUrl: "/api/public/token/upload/transcodes/job/file",
      })));

    await expect(waitForPublicVideoTranscode({ ...input, deadlineMs: 100, pollMs: 1 })).resolves.toMatchObject({
      status: "READY",
      derivedUrl: "/api/public/token/upload/transcodes/job/file",
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("aborts a stalled receipt request at the caller's bounded deadline", async () => {
    vi.stubGlobal("fetch", vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) return;
      signal.addEventListener("abort", () => {
        reject(Object.assign(new Error("deadline exceeded"), { name: "AbortError" }));
      }, { once: true });
    })));

    await expect(waitForPublicVideoTranscode({ ...input, deadlineMs: 20, pollMs: 1 })).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  }, 500);

  it("keeps the receipt deadline active after headers while JSON is stalled", async () => {
    vi.stubGlobal("fetch", vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"status":'));
          init?.signal?.addEventListener("abort", () => controller.error(
            Object.assign(new Error("body deadline exceeded"), { name: "AbortError" }),
          ), { once: true });
        },
      });
      return Promise.resolve(new Response(body));
    }));
    await expect(waitForPublicVideoTranscode({ ...input, deadlineMs: 20, pollMs: 1 })).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  }, 500);
});
