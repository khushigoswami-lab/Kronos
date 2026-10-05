const presentationLaneKeys = new Set([
  "slide_46_weekly_presentation",
  "slide_66_referrals_testimonials",
]);

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function isPresentationPreviewLane(slideKey: string): boolean {
  return presentationLaneKeys.has(slideKey);
}

export function selectGeneratedPreviewPage(
  slides: Record<string, unknown>,
  slideKey: string,
  page: number,
): Record<string, unknown> | null {
  if (!Number.isInteger(page) || page < 1) return null;

  if (isPresentationPreviewLane(slideKey)) {
    const cards = record(slides[slideKey])?._cards;
    return Array.isArray(cards) ? record(cards[page - 1]) : null;
  }

  return record(slides[page > 1 ? `${slideKey}__${page}` : slideKey]);
}
