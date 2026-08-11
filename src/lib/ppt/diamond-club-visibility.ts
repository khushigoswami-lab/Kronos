import {
  DIAMOND_CLUB_SLIDE_KEYS as _DIAMOND_CLUB_SLIDE_KEYS,
  applyDiamondClubPayloadVisibility as _applyDiamondClubPayloadVisibility,
  shouldSuppressEmptyDiamondClubSlide as _shouldSuppressEmptyDiamondClubSlide,
} from "./diamond-club-visibility.mjs";

export const DIAMOND_CLUB_SLIDE_KEYS: ReadonlySet<string> =
  _DIAMOND_CLUB_SLIDE_KEYS;

export const shouldSuppressEmptyDiamondClubSlide: (
  slideKey: string,
  finalSlideData: unknown,
) => boolean = _shouldSuppressEmptyDiamondClubSlide;

export const applyDiamondClubPayloadVisibility: (
  slideKey: string,
  isEnabled: boolean,
  finalSlideData: unknown,
) => boolean = _applyDiamondClubPayloadVisibility;
