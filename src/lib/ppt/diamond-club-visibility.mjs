export const DIAMOND_CLUB_SLIDE_KEYS = new Set([
  "slide_20a_triple_diamond_club",
  "slide_20b_four_diamonds_club",
]);

// Slides that must not be emitted as a title-only page when their final
// payload carries no people: the Diamond clubs, and the weekly birthday slide
// (omitted entirely when no birthdays fall in the meeting window).
export const EMPTY_PEOPLE_HIDDEN_SLIDE_KEYS = new Set([
  ...DIAMOND_CLUB_SLIDE_KEYS,
  "slide_03a_birthdays",
]);

export function shouldSuppressEmptyPeopleSlide(slideKey, finalSlideData) {
  if (!EMPTY_PEOPLE_HIDDEN_SLIDE_KEYS.has(slideKey)) return false;

  const data =
    finalSlideData &&
    typeof finalSlideData === "object" &&
    !Array.isArray(finalSlideData)
      ? finalSlideData
      : {};

  return !Array.isArray(data.people) || data.people.length === 0;
}

export function applyEmptyPeoplePayloadVisibility(slideKey, isEnabled, finalSlideData) {
  return (
    Boolean(isEnabled) &&
    !shouldSuppressEmptyPeopleSlide(slideKey, finalSlideData)
  );
}

// Historical names, kept so existing callers (auto-generate / generate-bundle
// routes) pick up the generalised rule without being edited.
export const shouldSuppressEmptyDiamondClubSlide = shouldSuppressEmptyPeopleSlide;
export const applyDiamondClubPayloadVisibility = applyEmptyPeoplePayloadVisibility;
