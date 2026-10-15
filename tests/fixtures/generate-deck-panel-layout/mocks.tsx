import type { PptJobWarning } from "../../../src/lib/ppt/jobs/types";

const warnings: PptJobWarning[] = [
  {
    code: "SLIDE_SKIPPED_MISSING_MEDIA",
    slideKey: "visitor-hosts",
    label: "Visitor Hosts",
    reason: "The approved host image is unavailable.",
  },
  {
    code: "SLIDE_SKIPPED_MISSING_MEDIA",
    slideKey: "member-spotlight",
    label: "Member Spotlight",
    reason: "The approved member image is unavailable.",
  },
  {
    code: "SLIDE_SKIPPED_MISSING_MEDIA",
    slideKey: "featured-speaker",
    label: "Featured Speaker",
    reason: "The approved speaker image is unavailable.",
  },
];

const readyProgress = {
  phase: "done" as const,
  phaseLabel: "Ready",
  warnings,
  downloadUrl: "/fixture-deck.zip",
  filename: "synthetic-weekly-deck.zip",
  slidesCount: 4,
  error: null,
  jobId: "fixture-job",
  statusUrl: "/fixture-job",
};

export const toast = {
  success: () => undefined,
  error: () => undefined,
};

export function useChapterContext() {
  return {
    selectedChapter: null,
    selectedChapterId: "fixture-chapter",
  };
}

export function usePptAutoGenerate() {
  const state = new URLSearchParams(window.location.search).get("state");
  const progress = state === "rendering"
    ? { ...readyProgress, phase: "rendering" as const, phaseLabel: "Rendering", startedAt: new Date(Date.now() - 65_000).toISOString(), downloadUrl: null, warnings: [] }
    : state === "error"
      ? { ...readyProgress, phase: "error" as const, phaseLabel: "Error", error: "Unable to reach the PPT service. Please try again.", downloadUrl: null, warnings: [] }
      : readyProgress;
  return {
    progress,
    isGenerating: state === "rendering",
    generate: async () => ({ slidesCount: 4 }),
    resume: async () => undefined,
    clearProgress: () => undefined,
  };
}

export function usePptSequences() {
  const sequence = {
    id: "fixture-deck",
    name: "Weekly Meeting Deck",
    deckType: "DEFAULT_MEETING_SEQUENCE",
    isDefault: true,
    orderedSlideDefinitionIds: [],
  };
  return { sequences: [sequence], defaultSequence: sequence };
}

export function useThemePresets() {
  return {
    presets: [
      { id: "theme-active", name: "BNI Classic", isActive: true, updatedAt: "2026-10-01T00:00:00.000Z" },
      { id: "theme-preview", name: "BNI Contrast", isActive: false, updatedAt: "2026-10-02T00:00:00.000Z" },
    ],
    activePreset: { id: "theme-active", name: "BNI Classic", isActive: true, updatedAt: "2026-10-01T00:00:00.000Z" },
  };
}
