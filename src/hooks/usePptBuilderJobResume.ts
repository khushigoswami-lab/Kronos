"use client";

import { useEffect, useRef } from "react";
import { isPptMeetingDate } from "@/lib/ppt/generation-progress";

export type PptBuilderMode = "auto" | "manual";

interface PptBuilderJobPointer {
  chapterId: string;
  meetingDate: string;
  mode: PptBuilderMode;
  storageKey: string;
}

function pointerKey(chapterId: string): string {
  return `ppt-builder-current-job:${chapterId}`;
}

export function createPptBuilderJobPointer(
  chapterId: string,
  meetingDate: string,
  mode: PptBuilderMode,
): PptBuilderJobPointer {
  return {
    chapterId,
    meetingDate,
    mode,
    storageKey: `ppt-builder-generation:${chapterId}:${meetingDate}:${mode}`,
  };
}

function parsePointer(raw: string, chapterId: string): PptBuilderJobPointer | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const record = value as Record<string, unknown>;
    if (
      record.chapterId !== chapterId ||
      typeof record.meetingDate !== "string" ||
      !isPptMeetingDate(record.meetingDate) ||
      (record.mode !== "auto" && record.mode !== "manual") ||
      typeof record.storageKey !== "string"
    ) {
      return null;
    }
    const expected = createPptBuilderJobPointer(
      chapterId,
      record.meetingDate,
      record.mode,
    );
    return record.storageKey === expected.storageKey ? expected : null;
  } catch {
    return null;
  }
}

function readPointer(chapterId: string): PptBuilderJobPointer | null {
  try {
    const raw = localStorage.getItem(pointerKey(chapterId));
    if (raw === null) return null;
    const parsed = parsePointer(raw, chapterId);
    if (!parsed) localStorage.removeItem(pointerKey(chapterId));
    return parsed;
  } catch {
    return null;
  }
}

export function persistPptBuilderJobPointer(pointer: PptBuilderJobPointer): void {
  try {
    localStorage.setItem(pointerKey(pointer.chapterId), JSON.stringify(pointer));
  } catch {
    // Job submission remains usable when browser storage is unavailable.
  }
}

export function clearPptBuilderJobPointer(
  chapterId: string,
  storageKey: string,
): void {
  try {
    const current = readPointer(chapterId);
    if (
      current?.storageKey === storageKey &&
      localStorage.getItem(storageKey) === null
    ) {
      localStorage.removeItem(pointerKey(chapterId));
    }
  } catch {
    // Storage availability must not affect the server-side job lifecycle.
  }
}

export function usePptBuilderJobResume({
  selectedChapterId,
  meetingDate,
  mode,
  clearProgress,
  resume,
  setMode,
  setMeetingDate,
}: {
  selectedChapterId: string | null | undefined;
  meetingDate: string;
  mode: PptBuilderMode;
  clearProgress: () => void;
  resume: (storageKey: string, scope: { chapterId: string; meetingDate: string }) => Promise<unknown>;
  setMode: (mode: PptBuilderMode) => void;
  setMeetingDate: (date: string) => void;
}): void {
  const resumedPointerRef = useRef<string | null>(null);
  const chapterRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const chapterChanged = chapterRef.current !== selectedChapterId;
    chapterRef.current = selectedChapterId;
    if (chapterChanged) resumedPointerRef.current = null;
    // Restore the last flow when entering a chapter. Subsequent selections bind
    // their own key rather than forcing the user back to that chapter's pointer.
    const saved = chapterChanged && selectedChapterId ? readPointer(selectedChapterId) : null;
    const pointer = saved ?? (selectedChapterId && isPptMeetingDate(meetingDate)
      ? createPptBuilderJobPointer(selectedChapterId, meetingDate, mode) : null);
    if (!pointer) {
      resumedPointerRef.current = null;
      clearProgress();
      return;
    }
    const identity = pointer.storageKey;
    if (resumedPointerRef.current === identity) return;
    resumedPointerRef.current = identity;
    if (saved) {
      setMode(saved.mode);
      setMeetingDate(saved.meetingDate);
    }
    clearProgress();
    void resume(pointer.storageKey, { chapterId: pointer.chapterId, meetingDate: pointer.meetingDate })
      .then((job) => {
        if (job === null) {
          clearPptBuilderJobPointer(pointer.chapterId, pointer.storageKey);
        }
      })
      .catch(() => {
        clearPptBuilderJobPointer(pointer.chapterId, pointer.storageKey);
      });
  }, [clearProgress, meetingDate, mode, resume, selectedChapterId, setMeetingDate, setMode]);
}
