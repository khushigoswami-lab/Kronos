"use client";

import { useEffect, useRef } from "react";
import type { SlideDefinition } from "@/hooks/useSlideDefinitions";
import { isEditableContent } from "./isEditableContent";

/** Copies are read-only: resolve an exact key to its original, or fail closed. */
export function resolveSlideForEdit(
  slides: readonly SlideDefinition[] | null | undefined,
  editKey: string | null,
): SlideDefinition | null {
  if (!slides || !editKey) return null;
  let target = slides.find((slide) => slide.slideKey === editKey);
  const visited = new Set<string>();
  while (target?.copyOfSlideId) {
    if (visited.has(target.id) || (target.copyOf && target.copyOf.id !== target.copyOfSlideId)) return null;
    visited.add(target.id);
    const originalId = target.copyOfSlideId;
    const original = slides.find((slide) => slide.id === originalId);
    if (!original || original.chapterId !== target.chapterId) return null;
    target = original;
  }
  return target && isEditableContent(target) ? target : null;
}

/** Consume the initial bookmark once, after async definitions arrive. */
export function useSlideEditLink(
  slides: readonly SlideDefinition[] | undefined,
  chapterId: string | null,
  currentSlide: SlideDefinition | null,
  onEdit: (slide: SlideDefinition) => void,
) {
  const consumed = useRef(false);
  useEffect(() => {
    if (consumed.current || !chapterId) return;
    // Opening an editor manually also consumes a bookmark that is still loading.
    if (currentSlide) {
      consumed.current = true;
      return;
    }
    const target = resolveSlideForEdit(slides, new URLSearchParams(window.location.search).get("edit"));
    if (!target || target.chapterId !== chapterId) return;
    consumed.current = true;
    onEdit(target);
  }, [slides, chapterId, currentSlide, onEdit]);
}
