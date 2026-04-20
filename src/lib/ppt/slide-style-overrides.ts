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

export function applySlideStyleOverrides(
  slides: Record<string, SlideData>,
): void {
  for (const [slideKey, override] of Object.entries(OVERRIDE_MAP)) {
    const existing = slides[slideKey];
    if (!existing) continue;
    slides[slideKey] = { ...existing, ...override };
  }
}

export const __SLIDE_STYLE_OVERRIDES_FOR_TEST = OVERRIDE_MAP;
