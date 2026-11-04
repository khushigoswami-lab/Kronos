"use client";

import { useCallback, useContext, useEffect, useRef } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { refreshPptChapterReads } from "@/lib/ppt/refresh-chapter-reads";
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
  /**
   * Build a sample deck: empty role slides are filled with fake holders and nothing is saved.
   * Sent only when true. A sample keeps its own resume pointer, apart from the real deck's.
   */
  sample?: boolean;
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
    submit: submitJob,
    resume: resumeJob,
    reset: resetJob,
    retry: retryJob,
    clearProgress: clearJobProgress,
  } = usePptGenerationJob(jobOptions);

  const queryClient = useContext(QueryClientContext);
  const completionEpoch = useRef(0);
  const completionController = useRef<AbortController | null>(null);
  useEffect(() => () => {
    completionEpoch.current += 1;
    completionController.current?.abort();
  }, []);
  const complete = useCallback(async <T extends { chapterId: string; jobId: string } | null>(pending: Promise<T>, epoch: number, explicitAdmission = false): Promise<T> => {
    completionController.current?.abort();
    const controller = new AbortController();
    completionController.current = controller;
    const requireCurrent = () => {
      if (completionEpoch.current !== epoch) throw new DOMException("Operation aborted", "AbortError");
    };
    try {
      const result = await pending;
      requireCurrent();
      if (result) await refreshPptChapterReads(queryClient, result.chapterId, controller.signal, result.jobId, { explicitAdmission });
      requireCurrent();
      return result;
    } catch (error) {
      requireCurrent();
      throw error;
    }
  }, [queryClient]);
  const submit = useCallback((input: Parameters<typeof submitJob>[0]) =>
    complete(submitJob(input), ++completionEpoch.current, true), [complete, submitJob]);
  const clearProgress = useCallback(() => {
    completionEpoch.current += 1;
    completionController.current?.abort();
    clearJobProgress();
  }, [clearJobProgress]);
  const reset = useCallback(() => {
    completionEpoch.current += 1;
    completionController.current?.abort();
    resetJob();
  }, [resetJob]);
  const retry = useCallback(() => complete(retryJob(), ++completionEpoch.current, true), [complete, retryJob]);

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
          ...(input.sample ? { sample: true } : {}),
        },
        storageKey: input.sample
          ? `${storageKey(input.chapterId, input.meetingDate)}:sample`
          : storageKey(input.chapterId, input.meetingDate),
        chapterId: input.chapterId,
        meetingDate: input.meetingDate,
      }),
    [submit, url],
  );

  const resume = useCallback(
    (input: Pick<PptAutoGenerateInput, "chapterId" | "meetingDate">) =>
      complete(resumeJob(storageKey(input.chapterId, input.meetingDate), input), ++completionEpoch.current),
    [complete, resumeJob],
  );

  return { progress, isGenerating, submit, reset, clearProgress, retry, generate, resume };
}
