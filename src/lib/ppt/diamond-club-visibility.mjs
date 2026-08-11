export const DIAMOND_CLUB_SLIDE_KEYS = new Set([
  "slide_20a_triple_diamond_club",
  "slide_20b_four_diamonds_club",
]);

export function shouldSuppressEmptyDiamondClubSlide(slideKey, finalSlideData) {
  if (!DIAMOND_CLUB_SLIDE_KEYS.has(slideKey)) return false;

  const data =
    finalSlideData &&
    typeof finalSlideData === "object" &&
    !Array.isArray(finalSlideData)
      ? finalSlideData
      : {};

  return !Array.isArray(data.people) || data.people.length === 0;
}

export function applyDiamondClubPayloadVisibility(slideKey, isEnabled, finalSlideData) {
  return (
    Boolean(isEnabled) &&
    !shouldSuppressEmptyDiamondClubSlide(slideKey, finalSlideData)
  );
}
