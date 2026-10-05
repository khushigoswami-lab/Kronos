export const DESIGNATION_DISPLAY_MODES = ["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "COMPANY_ONLY", "BLANK"] as const;
export type DesignationDisplayMode = typeof DESIGNATION_DISPLAY_MODES[number];
// One subtitle setting per role, labelled the same on every surface.
export const DESIGNATION_DISPLAY_MODE_OPTIONS: readonly { value: DesignationDisplayMode; label: string }[] = [
  { value: "ROLE_TITLE", label: "Assignment title" },
  { value: "COMPANY_INFO", label: "Company (+ category on single cards)" },
  { value: "MEMBER_NAME", label: "Name only" },
  { value: "COMPANY_ONLY", label: "Company only" },
  { value: "BLANK", label: "Blank" },
];
export const designationDisplayModeLabel = (mode: string): string =>
  DESIGNATION_DISPLAY_MODE_OPTIONS.find((option) => option.value === mode)?.label ?? mode;
export const DESIGNATION_TEMPLATE_KEYS = ["single_person", "multi_person", "sponsor_card", "presenter_card", "sponsor_video_sequence", "champions_auto"] as const;
export type DesignationTemplateKey = typeof DESIGNATION_TEMPLATE_KEYS[number];
// Existing configured entry, reviewed against the April 17 table and runtime.
// This is not a seventh general-purpose template choice.
export const LEGACY_TITLE_ONLY_SLIDE_KEY = "slide_70_st_report_2";
export const DESIGNATION_TEMPLATES = [
  { key: "single_person", label: "Single member card", description: "One member per slide" },
  { key: "multi_person", label: "Group grid", description: "Multiple members in a grid" },
  { key: "sponsor_card", label: "Sponsor card", description: "Sponsor and company details" },
  { key: "presenter_card", label: "Presenter card", description: "Featured presenter details" },
  { key: "sponsor_video_sequence", label: "Sponsor sequence", description: "Sponsor card and video sequence" },
  { key: "champions_auto", label: "Champions", description: "Automatic champion layout" },
] as const;

export function isCompatibleDesignationTemplate(key: string, slideType: string, displayMode: string, slideKey?: string): boolean {
  const supported = DESIGNATION_TEMPLATE_KEYS.includes(key as DesignationTemplateKey) ||
    (key === "title_only" && slideKey === LEGACY_TITLE_ONLY_SLIDE_KEY);
  return supported && slideType === "DESIGNATION" && DESIGNATION_DISPLAY_MODES.includes(displayMode as typeof DESIGNATION_DISPLAY_MODES[number]);
}
