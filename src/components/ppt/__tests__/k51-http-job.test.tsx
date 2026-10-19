import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePptGenerationJob } from "@/hooks/usePptGenerationJob";
import { PptGenerationProgress } from "../PptGenerationProgress";
import { now } from "./k51-matrix/fixtures";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); localStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

// These tests fail if HTTP admission discards its status before the real card
// receives it. The screen matrix also covers the independent polling path.
it.each([
  [429, "HTTP_429", "Three decks are already waiting. Try again in 7 seconds (button enables itself)."],
  [502, "HTTP_502", "The deck service is temporarily unavailable. Try Again in a minute."],
  [503, "HTTP_503", "The deck service is temporarily unavailable. Try Again in a minute."],
  [504, "HTTP_504", "The deck service is temporarily unavailable. Try Again in a minute."],
  [507, "STORAGE_PRESSURE", "The server is short of storage space. Try again in a few minutes."],
  [500, "HTTP_500", "Something went wrong while building your deck. Try Again."],
] as const)("admission HTTP %i reaches the shared loader with exact spec 3.2 copy", async (status, errorCode, detail) => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response('{"error":"private HTTP body"}', { status, headers: { "Retry-After": "7" } }));
  const { result } = renderHook(() => usePptGenerationJob());
  await act(async () => {
    await result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "admission-test" }).catch(() => {});
  });
  expect(result.current.progress.phase).toBe("error");
  expect(result.current.progress.errorCode).toBe(errorCode);
  render(<PptGenerationProgress progress={result.current.progress} onRetry={() => {}} />);
  expect(screen.getByText(detail)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Try Again" })).toHaveProperty("disabled", status === 429);
  expect(document.body.textContent).not.toContain("private HTTP body");
});

it.each([
  ["7", 7],
  [new Date(now + 9_000).toUTCString(), 9],
  ["invalid", 60],
  [null, 60],
  ["0", 0],
] as const)("honors Retry-After %s without a guessed deadline or invalid timer", async (retryAfter, seconds) => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 429, headers: retryAfter === null ? {} : { "Retry-After": retryAfter } }));
  const { result } = renderHook(() => usePptGenerationJob());
  await act(async () => {
    await result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "retry-after" }).catch(() => {});
  });
  expect(result.current.progress.retryAfterSeconds).toBe(seconds);
  expect(result.current.progress.retryAvailableAtMs).toBe(now + seconds * 1000);
});
