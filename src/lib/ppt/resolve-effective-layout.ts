import type { MasterLayoutDocument } from "./master-layout";

export type EffectiveLayoutSource = "slide-override" | "chapter-active" | "blank";

export interface EffectiveLayoutResult {
  document: MasterLayoutDocument | null;
  source: EffectiveLayoutSource;
}

/**
 * Resolution cascade: a slide's own masterLayout document wins over the
 * chapter's published snapshot; if neither exists, the slide is truly
 * blank (no chrome). Pure function — no I/O, no Prisma — so it's testable
 * without a DB and reusable identically on both the "what does this ONE
 * slide look like" path and the bulk per-deck resolution path.
 */
export function resolveEffectiveLayout(params: {
  slideOverrideDocument: MasterLayoutDocument | null | undefined;
  chapterActiveSnapshot: MasterLayoutDocument | null | undefined;
}): EffectiveLayoutResult {
  if (params.slideOverrideDocument) {
    return { document: params.slideOverrideDocument, source: "slide-override" };
  }
  if (params.chapterActiveSnapshot) {
    return { document: params.chapterActiveSnapshot, source: "chapter-active" };
  }
  return { document: null, source: "blank" };
}
