import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePptAutoGenerate } from "./usePptAutoGenerate";

const JOB_ID = "11111111-1111-4111-8111-111111111111";

function readyAdmission() {
  return {
    jobId: JOB_ID,
    chapterId: "chapter-7",
    status: "READY",
    phase: "ready",
    queuePosition: null,
    slidesCount: 4,
    slideKeys: ["one", "two", "three", "four"],
    filename: "meeting.zip",
    artifactSize: 1024,
    etag: '"ready"',
    createdAt: "2026-08-26T10:00:00Z",
    startedAt: "2026-08-26T10:00:01Z",
    completedAt: "2026-08-26T10:00:02Z",
    expiresAt: "2026-08-27T10:00:02Z",
    error: null,
    deduplicated: false,
    statusUrl: `/api/ppt/jobs/${JOB_ID}?chapterId=chapter-7`,
    downloadUrl: `/api/ppt/jobs/${JOB_ID}/download?chapterId=chapter-7`,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe("usePptAutoGenerate", () => {
  it("preserves the chapter-aware generate API, date format, and storage key", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    let generated!: Awaited<ReturnType<typeof result.current.generate>>;
    await act(async () => {
      generated = await result.current.generate({
        meetingDate: "2026-05-13",
        weeklyMembers: ["Alice", "Bob"],
        chapterId: "chapter-7",
      });
    });

    const [, init] = fetchSpy.mock.calls[0];
    expect(JSON.parse(String(init?.body))).toEqual({
      meetingDate: "13 May 2026",
      weeklyMembers: ["Alice", "Bob"],
      chapterId: "chapter-7",
    });
    expect(generated).toMatchObject({ slidesCount: 4, filename: "meeting.zip" });
    expect(localStorage.getItem("ppt-generation:chapter-7:2026-05-13")).not.toBeNull();
    expect(result.current.progress).not.toHaveProperty("blobUrl");
  });

  it("defaults weeklyMembers to an empty list", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    await act(() =>
      result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7" }),
    );

    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).weeklyMembers).toEqual([]);
  });

  it("omits sequenceId from the request body when the caller does not choose a deck", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    await act(() =>
      result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7" }),
    );

    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("sequenceId");
  });

  it.each([
    ["a saved deck id", "44444444-4444-4444-8444-444444444444"],
    ["null (current slide order)", null],
  ])("forwards sequenceId for %s", async (_label, sequenceId) => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    await act(() =>
      result.current.generate({
        meetingDate: "2026-05-13",
        chapterId: "chapter-7",
        sequenceId,
      }),
    );

    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).sequenceId).toBe(sequenceId);
  });

  it("omits themePresetId from the request body unless a theme is chosen", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    await act(() =>
      result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7" }),
    );

    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("themePresetId");
  });

  it("forwards themePresetId when a theme is chosen", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    await act(() =>
      result.current.generate({
        meetingDate: "2026-05-13",
        chapterId: "chapter-7",
        themePresetId: "55555555-5555-4555-8555-555555555555",
      }),
    );

    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).themePresetId).toBe(
      "55555555-5555-4555-8555-555555555555",
    );
  });
  it("sends the chosen Presentation Type as deckType and omits it when none is given", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    await act(() =>
      result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7", deckType: "WELCOME" }),
    );
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body)).deckType).toBe("WELCOME");

    await act(() =>
      result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7" }),
    );
    expect(JSON.parse(String(fetchSpy.mock.calls[1][1]?.body))).not.toHaveProperty("deckType");
  });
});

describe("HSAMPLE usePptAutoGenerate sample deck", () => {
  it("HSAMPLE sends sample only when true and keeps the sample pointer apart from the real pointer", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => new Response(JSON.stringify(readyAdmission()), {
        status: 202,
        headers: { "Content-Type": "application/json" },
      }));
    const { result } = renderHook(() => usePptAutoGenerate());

    await act(() => result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7" }));
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).not.toHaveProperty("sample");

    await act(() => result.current.generate({ meetingDate: "2026-05-13", chapterId: "chapter-7", sample: true }));
    expect(JSON.parse(String(fetchSpy.mock.calls[1][1]?.body)).sample).toBe(true);

    const keys = setItem.mock.calls.map(([key]) => key);
    expect(keys.filter((key) => key === "ppt-generation:chapter-7:2026-05-13")).toHaveLength(1);
    expect(keys.filter((key) => key === "ppt-generation:chapter-7:2026-05-13:sample")).toHaveLength(1);
  });
});
