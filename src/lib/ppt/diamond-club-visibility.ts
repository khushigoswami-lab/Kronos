import {
  DIAMOND_CLUB_SLIDE_KEYS as _DIAMOND_CLUB_SLIDE_KEYS,
  EMPTY_PEOPLE_HIDDEN_SLIDE_KEYS as _EMPTY_PEOPLE_HIDDEN_SLIDE_KEYS,
  applyDiamondClubPayloadVisibility as _applyDiamondClubPayloadVisibility,
  applyEmptyPeoplePayloadVisibility as _applyEmptyPeoplePayloadVisibility,
  shouldSuppressEmptyDiamondClubSlide as _shouldSuppressEmptyDiamondClubSlide,
  shouldSuppressEmptyPeopleSlide as _shouldSuppressEmptyPeopleSlide,
} from "./diamond-club-visibility.mjs";

export const DIAMOND_CLUB_SLIDE_KEYS: ReadonlySet<string> =
  _DIAMOND_CLUB_SLIDE_KEYS;

export const EMPTY_PEOPLE_HIDDEN_SLIDE_KEYS: ReadonlySet<string> =
  _EMPTY_PEOPLE_HIDDEN_SLIDE_KEYS;

export const shouldSuppressEmptyPeopleSlide: (
  slideKey: string,
  finalSlideData: unknown,
) => boolean = _shouldSuppressEmptyPeopleSlide;

export const applyEmptyPeoplePayloadVisibility: (
  slideKey: string,
  isEnabled: boolean,
  finalSlideData: unknown,
) => boolean = _applyEmptyPeoplePayloadVisibility;

export const shouldSuppressEmptyDiamondClubSlide: (
  slideKey: string,
  finalSlideData: unknown,
) => boolean = _shouldSuppressEmptyDiamondClubSlide;

export const applyDiamondClubPayloadVisibility: (
  slideKey: string,
  isEnabled: boolean,
  finalSlideData: unknown,
) => boolean = _applyDiamondClubPayloadVisibility;
