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

function readPointer(chapterId: string): { pointer: PptBuilderJobPointer; raw: string } | null {
  try {
    const raw = localStorage.getItem(pointerKey(chapterId));
    if (raw === null) return null;
    const parsed = parsePointer(raw, chapterId);
    if (!parsed) localStorage.removeItem(pointerKey(chapterId));
    return parsed ? { pointer: parsed, raw } : null;
  } catch {
    return null;
  }
}

/** Every explicit build is a new durable intent, even for the same scope. */
export function persistPptBuilderJobPointer(pointer: PptBuilderJobPointer): string | null {
  try {
    const raw = JSON.stringify({ ...pointer, intentId: crypto.randomUUID() });
    localStorage.setItem(pointerKey(pointer.chapterId), raw);
    return raw;
  } catch {
    // Job submission remains usable when browser storage is unavailable.
    return null;
  }
}

export function clearPptBuilderJobPointer(
  chapterId: string,
  storageKey: string,
  expectedRaw: string | null,
): void {
  if (expectedRaw === null) return;
  try {
    const current = parsePointer(expectedRaw, chapterId);
    if (
      current?.storageKey === storageKey &&
      localStorage.getItem(pointerKey(chapterId)) === expectedRaw &&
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
  const resumeTokenRef = useRef(0);

  useEffect(() => () => {
    resumeTokenRef.current += 1;
    resumedPointerRef.current = null;
    // StrictMode replays effects before restored state necessarily commits.
    // Re-enter the chapter so that replay also restores the saved scope.
    chapterRef.current = undefined;
  }, []);

  useEffect(() => {
    const chapterChanged = chapterRef.current !== selectedChapterId;
    chapterRef.current = selectedChapterId;
    if (chapterChanged) {
      resumeTokenRef.current += 1;
      resumedPointerRef.current = null;
    }
    // Restore the last flow when entering a chapter. Subsequent selections bind
    // their own key rather than forcing the user back to that chapter's pointer.
    const observed = selectedChapterId ? readPointer(selectedChapterId) : null;
    const saved = chapterChanged ? observed?.pointer : null;
    const pointer = saved ?? (selectedChapterId && isPptMeetingDate(meetingDate)
      ? createPptBuilderJobPointer(selectedChapterId, meetingDate, mode) : null);
    if (!pointer) {
      resumeTokenRef.current += 1;
      resumedPointerRef.current = null;
      clearProgress();
      return;
    }
    const identity = pointer.storageKey;
    if (resumedPointerRef.current === identity) return;
    // Own the logical resume, not an effect run: restoring the saved controls
    // reruns this effect without superseding the still-active operation.
    const token = ++resumeTokenRef.current;
    resumedPointerRef.current = identity;
    if (saved) {
      setMode(saved.mode);
      setMeetingDate(saved.meetingDate);
    }
    clearProgress();
    // Scope equality alone cannot distinguish a new build before 202 admission.
    // A missing initial pointer never grants permission to delete a later one.
    const expectedRaw = observed?.pointer.storageKey === pointer.storageKey ? observed.raw : null;
    const clearObservedPointer = () => {
      if (resumeTokenRef.current === token) clearPptBuilderJobPointer(pointer.chapterId, pointer.storageKey, expectedRaw);
    };
    void resume(pointer.storageKey, { chapterId: pointer.chapterId, meetingDate: pointer.meetingDate })
      .then((job) => {
        if (job === null) clearObservedPointer();
      })
      .catch(clearObservedPointer);
  }, [clearProgress, meetingDate, mode, resume, selectedChapterId, setMeetingDate, setMode]);
}
