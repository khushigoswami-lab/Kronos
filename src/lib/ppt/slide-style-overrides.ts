import { SlideData } from "./types";

type SlideStyleOverride = Record<string, unknown>;

const MEMBERSHIP_COMMITTEE_OVERRIDE: SlideStyleOverride = {
  name_pt: 14,
  role_pt: 14,
  role_color: "black",
  role_bold: true,
  t_reserve: 0.55,
  ph_override: 1.70,
};

const EXTENDED_LT_OVERRIDE: SlideStyleOverride = {
  name_pt: 14,
  role_pt: 14,
  role_color: "black",
  role_bold: true,
  t_reserve: 0.55,
  ph_override: 1.45,
};

const OVERRIDE_MAP: Record<string, SlideStyleOverride> = {
  slide_12_membership_committee: MEMBERSHIP_COMMITTEE_OVERRIDE,
  slide_17_extended_lt: EXTENDED_LT_OVERRIDE,
};

/**
 * Multi_person overflow chunks use the suffix pattern `${baseId}__2`,
 * `${baseId}__3`, ... Pre-fix, the override map only matched the base
 * slideId, so slides past the first chunk inherited meeting_config defaults
 * (name_pt=13 / role_pt=11 / DARK_GRAY) instead of the override target. This
 * helper walks the slides dict and applies each override entry to the base
 * key AND every numeric-suffixed chunk that starts with it.
 */
export function applySlideStyleOverrides(
  slides: Record<string, SlideData>,
): void {
  for (const [baseKey, override] of Object.entries(OVERRIDE_MAP)) {
    const suffixRegex = new RegExp(`^${escapeForRegex(baseKey)}(__\\d+)?$`);
    for (const slideKey of Object.keys(slides)) {
      if (!suffixRegex.test(slideKey)) continue;
      const existing = slides[slideKey];
      if (!existing) continue;
      slides[slideKey] = { ...existing, ...override };
    }
  }
}

function escapeForRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const __SLIDE_STYLE_OVERRIDES_FOR_TEST = OVERRIDE_MAP;
