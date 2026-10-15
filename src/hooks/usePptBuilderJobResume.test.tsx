import { render, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearPptBuilderJobPointer,
  createPptBuilderJobPointer,
  persistPptBuilderJobPointer,
  usePptBuilderJobResume,
} from "./usePptBuilderJobResume";

const CHAPTER_ID = "chapter-1";
const MEETING_DATE = "2026-08-28";

function Harness({
  resume,
  setMode,
  setMeetingDate,
}: {
  resume: (storageKey: string) => Promise<unknown>;
  setMode: (mode: "auto" | "manual") => void;
  setMeetingDate: (date: string) => void;
}) {
  usePptBuilderJobResume({
    selectedChapterId: CHAPTER_ID,
    meetingDate: MEETING_DATE,
    mode: "auto",
    clearProgress: vi.fn(),
    resume,
    setMode,
    setMeetingDate,
  });
  return null;
}

describe("PPT builder persisted current-job pointer", () => {
  beforeEach(() => localStorage.clear());

  it("rebinds on chapter round-trip and date/mode changes with validated scope", () => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "auto");
    persistPptBuilderJobPointer(pointer);
    const resume = vi.fn().mockResolvedValue({ status: "READY" });
    const clearProgress = vi.fn();
    const options = { selectedChapterId: CHAPTER_ID, meetingDate: MEETING_DATE, mode: "auto" as "auto" | "manual", resume, clearProgress, setMode: vi.fn(), setMeetingDate: vi.fn() };
    const { rerender } = renderHook((props) => usePptBuilderJobResume(props), { initialProps: options });
    rerender({ ...options, selectedChapterId: "chapter-2" });
    rerender(options);
    expect(resume.mock.calls.filter(([key]) => key === pointer.storageKey)).toHaveLength(2);
    expect(resume).toHaveBeenLastCalledWith(pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE });
    rerender({ ...options, meetingDate: "2026-09-04", mode: "manual" });
    expect(resume).toHaveBeenLastCalledWith(`ppt-builder-generation:${CHAPTER_ID}:2026-09-04:manual`, { chapterId: CHAPTER_ID, meetingDate: "2026-09-04" });
    const count = resume.mock.calls.length;
    rerender({ ...options, meetingDate: "" });
    rerender({ ...options, meetingDate: "2026-02-30" });
    expect(resume).toHaveBeenCalledTimes(count);
    expect(clearProgress).toHaveBeenCalled();
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).not.toBeNull();
  });

  it.each(["auto", "manual"] as const)(
    "resumes the current %s flow after reload with its chapter/date/mode key",
    async (mode) => {
      const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, mode);
      persistPptBuilderJobPointer(pointer);
      const resume = vi.fn().mockResolvedValue({ status: "READY" });
      const setMode = vi.fn();
      const setMeetingDate = vi.fn();

      render(
        <Harness
          resume={resume}
          setMode={setMode}
          setMeetingDate={setMeetingDate}
        />,
      );

      await waitFor(() => expect(resume).toHaveBeenCalledWith(pointer.storageKey, { chapterId: CHAPTER_ID, meetingDate: MEETING_DATE }));
      expect(setMode).toHaveBeenCalledWith(mode);
      expect(setMeetingDate).toHaveBeenCalledWith(MEETING_DATE);
      expect(pointer.storageKey).toBe(
        `ppt-builder-generation:${CHAPTER_ID}:${MEETING_DATE}:${mode}`,
      );
    },
  );

  it("clears a failed submission pointer only while it still names that job key", () => {
    const older = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "auto");
    const newer = createPptBuilderJobPointer(CHAPTER_ID, "2026-09-04", "manual");
    persistPptBuilderJobPointer(newer);

    clearPptBuilderJobPointer(CHAPTER_ID, older.storageKey);
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).not.toBeNull();

    clearPptBuilderJobPointer(CHAPTER_ID, newer.storageKey);
    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).toBeNull();
  });

  it("retains the pointer when an admitted job record is still resumable", () => {
    const pointer = createPptBuilderJobPointer(CHAPTER_ID, MEETING_DATE, "auto");
    persistPptBuilderJobPointer(pointer);
    localStorage.setItem(pointer.storageKey, JSON.stringify({ jobId: "job-1" }));

    clearPptBuilderJobPointer(CHAPTER_ID, pointer.storageKey);

    expect(localStorage.getItem(`ppt-builder-current-job:${CHAPTER_ID}`)).not.toBeNull();
  });
});
