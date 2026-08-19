/**
 * Streaming state-machine tests for usePptAutoGenerate.
 *
 * Covers the four documented transitions:
 *   idle → preparing → rendering → downloading → starting_download → done
 *   idle → preparing → rendering → error
 *
 * Uses a mock Response with a real ReadableStream so the streamBinaryToBlob
 * helper exercises the same chunk-handling path used in production.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

import { usePptAutoGenerate } from "./usePptAutoGenerate";

// ── Mocks shared across tests ────────────────────────────────────

// jsdom does not implement URL.createObjectURL — stub it.
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:mock-url");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
  vi.restoreAllMocks();
});

function makeResponse({
  body,
  status = 200,
  headers = {},
}: {
  body?: Uint8Array[];
  status?: number;
  headers?: Record<string, string>;
}): Response {
  // Build a real ReadableStream so the hook's streamBinaryToBlob path is
  // exercised end-to-end (reader.read() / done flag).
  const stream = body
    ? new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of body) controller.enqueue(chunk);
          controller.close();
        },
      })
    : null;
  return new Response(stream, {
    status,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      ...headers,
    },
  });
}

// ── Tests ────────────────────────────────────────────────────────

describe("usePptAutoGenerate", () => {
  it("starts in idle phase with empty progress", () => {
    const { result } = renderHook(() => usePptAutoGenerate());
    expect(result.current.progress.phase).toBe("idle");
    expect(result.current.isGenerating).toBe(false);
    expect(result.current.progress.receivedBytes).toBe(0);
    expect(result.current.progress.error).toBeNull();
    expect(result.current.progress.blobUrl).toBeNull();
  });

  it("transitions idle → preparing → rendering → downloading → done on a successful stream", async () => {
    const chunk1 = new Uint8Array([1, 2, 3, 4]);
    const chunk2 = new Uint8Array([5, 6, 7, 8]);
    const totalLength = chunk1.byteLength + chunk2.byteLength;

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeResponse({
        body: [chunk1, chunk2],
        headers: {
          "Content-Length": String(totalLength),
          "Content-Disposition": 'attachment; filename="meeting.pptx"',
          "X-Slides-Generated": "42",
          "X-Has-Bundle": "0",
        },
      }),
    );

    // Capture the .click() call on the synthetic anchor so we can assert
    // the auto-download was triggered.
    const clickSpy = vi.fn();
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      const el = origCreateElement(tag);
      if (tag === "a") {
        // Override .click on the anchor only.
        Object.defineProperty(el, "click", { value: clickSpy });
      }
      return el;
    });

    const { result } = renderHook(() => usePptAutoGenerate());

    await act(async () => {
      await result.current.generate({ meetingDate: "2026-05-13" });
    });

    expect(result.current.progress.phase).toBe("done");
    expect(result.current.progress.slidesGenerated).toBe(42);
    expect(result.current.progress.hasBundle).toBe(false);
    expect(result.current.progress.filename).toBe("meeting.pptx");
    expect(result.current.progress.receivedBytes).toBe(totalLength);
    expect(result.current.progress.expectedBytes).toBe(totalLength);
    expect(result.current.progress.blobUrl).toBe("blob:mock-url");
    expect(result.current.progress.error).toBeNull();
    expect(result.current.isGenerating).toBe(false);
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it("formats meetingDate to 'DD Month YYYY' for the request body", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        makeResponse({
          body: [new Uint8Array([1])],
          headers: { "Content-Length": "1" },
        }),
      );

    const { result } = renderHook(() => usePptAutoGenerate());
    await act(async () => {
      await result.current.generate({
        meetingDate: "2026-05-13",
        weeklyMembers: ["Alice", "Bob"],
      });
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(
      (fetchSpy.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body.meetingDate).toMatch(/^13 May 2026$/);
    expect(body.weeklyMembers).toEqual(["Alice", "Bob"]);
  });

  it("defaults weeklyMembers to [] when not provided", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeResponse({
        body: [new Uint8Array([1])],
        headers: { "Content-Length": "1" },
      }),
    );

    const { result } = renderHook(() => usePptAutoGenerate());
    await act(async () => {
      await result.current.generate({ meetingDate: "2026-05-13" });
    });

    const body = JSON.parse(
      (fetchSpy.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body.weeklyMembers).toEqual([]);
  });

  it("sends deckType in the request body when provided", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeResponse({
        body: [new Uint8Array([1])],
        headers: { "Content-Length": "1" },
      }),
    );

    const { result } = renderHook(() => usePptAutoGenerate());
    await act(async () => {
      await result.current.generate({
        meetingDate: "2026-05-13",
        weeklyMembers: ["Alice"],
        deckType: "WELCOME",
      });
    });

    const body = JSON.parse(
      (fetchSpy.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(body).toMatchObject({
      meetingDate: "13 May 2026",
      weeklyMembers: ["Alice"],
      deckType: "WELCOME",
    });
  });

  it("transitions to error phase when fetch returns non-OK status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "boom" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const { result } = renderHook(() => usePptAutoGenerate());

    await act(async () => {
      await expect(
        result.current.generate({ meetingDate: "2026-05-13" }),
      ).rejects.toThrow("boom");
    });

    expect(result.current.progress.phase).toBe("error");
    expect(result.current.progress.error).toBe("boom");
    expect(result.current.isGenerating).toBe(false);
  });

  it("transitions to error phase when fetch itself throws", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    const { result } = renderHook(() => usePptAutoGenerate());

    await act(async () => {
      await expect(
        result.current.generate({ meetingDate: "2026-05-13" }),
      ).rejects.toThrow("network down");
    });

    expect(result.current.progress.phase).toBe("error");
    expect(result.current.progress.error).toBe("network down");
  });

  it("falls back to the configured fallback filename when Content-Disposition is missing", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeResponse({
        body: [new Uint8Array([1])],
        headers: { "Content-Length": "1" },
      }),
    );

    const { result } = renderHook(() =>
      usePptAutoGenerate({ fallbackFilename: "custom.pptx" }),
    );
    await act(async () => {
      await result.current.generate({ meetingDate: "2026-05-13" });
    });

    expect(result.current.progress.filename).toBe("custom.pptx");
  });

  it("recognises X-Has-Bundle: 1 and labels the phase as 'Downloading bundle'", async () => {
    // We need the download phase to be observable mid-stream. To do that we
    // build a stream that pauses between chunks; we then sample
    // result.current during the pause.
    let resolveSecondChunk: () => void = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2]));
        new Promise<void>((r) => (resolveSecondChunk = r)).then(() => {
          controller.enqueue(new Uint8Array([3, 4]));
          controller.close();
        });
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: {
          "Content-Length": "4",
          "X-Has-Bundle": "1",
        },
      }),
    );

    const { result } = renderHook(() => usePptAutoGenerate());

    let generatePromise: Promise<unknown> = Promise.resolve();
    act(() => {
      generatePromise = result.current.generate({ meetingDate: "2026-05-13" });
    });

    await waitFor(() => {
      expect(result.current.progress.phase).toBe("downloading");
    });
    expect(result.current.progress.phaseLabel).toBe("Downloading bundle");
    expect(result.current.progress.hasBundle).toBe(true);

    // Let the second chunk through and finish the generate.
    await act(async () => {
      resolveSecondChunk();
      await generatePromise;
    });

    expect(result.current.progress.phase).toBe("done");
  });

  it("reset() clears progress and revokes any existing blob URL", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      makeResponse({
        body: [new Uint8Array([1])],
        headers: { "Content-Length": "1" },
      }),
    );

    const { result } = renderHook(() => usePptAutoGenerate());
    await act(async () => {
      await result.current.generate({ meetingDate: "2026-05-13" });
    });
    expect(result.current.progress.phase).toBe("done");
    expect(result.current.progress.blobUrl).toBe("blob:mock-url");

    act(() => {
      result.current.reset();
    });
    expect(result.current.progress.phase).toBe("idle");
    expect(result.current.progress.blobUrl).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:mock-url");
  });
});
