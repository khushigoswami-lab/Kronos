"use client";

import { useCallback } from "react";
import type { PptDeckType } from "@/lib/ppt/deck-type";
import {
  usePptGenerationJob,
  type UsePptGenerationJobOptions,
} from "./usePptGenerationJob";

export type { GeneratePhase, GenerateProgress } from "./usePptGenerationJob";

export interface UsePptAutoGenerateOptions extends UsePptGenerationJobOptions {
  url?: string;
}

export interface PptAutoGenerateInput {
  meetingDate: string;
  weeklyMembers?: string[];
  chapterId: string;
  /**
   * Saved deck to generate from. A string picks that deck, `null` means "current
   * slide order" (no saved deck), and omitting it lets the server apply the
   * chapter's default deck.
   */
  sequenceId?: string | null;
  /**
   * Named theme to render this deck with, as a preview that does not switch the chapter's
   * active theme. Omit it to use the active theme.
   */
  themePresetId?: string;
  /**
   * Presentation Type picked in the header dialog (Welcome, Intro or the full
   * meeting deck). Omit it to let the server build the default meeting deck.
   */
  deckType?: PptDeckType;
}

const DEFAULT_URL = "/api/ppt/auto-generate";

function formatMeetingDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(isoDate) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new Error("Invalid meeting date");
  }
  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function storageKey(chapterId: string, meetingDate: string): string {
  return `ppt-generation:${chapterId}:${meetingDate}`;
}

export function usePptAutoGenerate(options: UsePptAutoGenerateOptions = {}) {
  const { url = DEFAULT_URL, ...jobOptions } = options;
  const {
    progress,
    isGenerating,
    submit,
    resume: resumeJob,
    reset,
    retry,
    clearProgress,
  } = usePptGenerationJob(jobOptions);

  const generate = useCallback(
    (input: PptAutoGenerateInput) =>
      submit({
        url,
        body: {
          meetingDate: formatMeetingDate(input.meetingDate),
          weeklyMembers: input.weeklyMembers ?? [],
          chapterId: input.chapterId,
          ...(input.sequenceId !== undefined ? { sequenceId: input.sequenceId } : {}),
          ...(input.themePresetId ? { themePresetId: input.themePresetId } : {}),
          ...(input.deckType ? { deckType: input.deckType } : {}),
        },
        storageKey: storageKey(input.chapterId, input.meetingDate),
        chapterId: input.chapterId,
        meetingDate: input.meetingDate,
      }),
    [submit, url],
  );

  const resume = useCallback(
    (input: Pick<PptAutoGenerateInput, "chapterId" | "meetingDate">) =>
      resumeJob(storageKey(input.chapterId, input.meetingDate), input),
    [resumeJob],
  );

  return { progress, isGenerating, submit, reset, clearProgress, retry, generate, resume };
}
