import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePptGenerationJob } from "./usePptGenerationJob";

const FRIENDLY = "PPT service is temporarily unavailable. Please try again.";

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("usePptGenerationJob gateway and proxy errors on submit", () => {
  // 522/523/524 are Cloudflare origin timeout/unreachable codes (prod 524 on 13 Oct 2026).
  it.each([502, 503, 504, 522, 523, 524])(
    "shows the friendly retry message for HTTP %i instead of an unexpected-response error",
    async (status) => {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        jsonResponse({ error: "private upstream detail" }, status),
      );
      const { result } = renderHook(() => usePptGenerationJob());

      await act(async () => {
        await expect(
          result.current.submit({
            url: "/api/ppt/auto-generate",
            body: {},
            storageKey: "ppt:key",
          }),
        ).rejects.toThrow(FRIENDLY);
      });

      expect(result.current.progress.error).toBe(FRIENDLY);
      expect(result.current.progress.error).not.toContain("HTTP");
      expect(result.current.progress.error).not.toContain("private");
      expect(localStorage.getItem("ppt:key")).toBeNull();
    },
  );

  it("keeps the unexpected-response message for statuses that are not gateway failures", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(jsonResponse({}, 521));
    const { result } = renderHook(() => usePptGenerationJob());

    await act(async () => {
      await expect(
        result.current.submit({
          url: "/api/ppt/auto-generate",
          body: {},
          storageKey: "ppt:key",
        }),
      ).rejects.toThrow("unexpected response (HTTP 521)");
    });
  });
});
