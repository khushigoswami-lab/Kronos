import { SLIDE_CATALOG } from "@/lib/ppt-slides";

export const PPT_DECK_TYPES = [
  "WELCOME",
  "INTRO",
  "DEFAULT_MEETING_SEQUENCE",
] as const;

export type PptDeckType = (typeof PPT_DECK_TYPES)[number];

export const PPT_DECK_TYPE_LABELS: Record<PptDeckType, string> = {
  WELCOME: "Welcome PPT",
  INTRO: "Intro PPT",
  DEFAULT_MEETING_SEQUENCE: "Default Meeting Sequence PPT",
};

const INTRO_SECTIONS = new Set([
  "Opening",
  "Announcements & Sponsors",
  "Leadership Team",
  "Post-Weekly",
]);

const WELCOME_SLIDE_IDS = new Set(
  SLIDE_CATALOG
    .filter((slide) => slide.section === "Opening")
    .map((slide) => slide.id),
);

const INTRO_SLIDE_IDS = new Set(
  SLIDE_CATALOG
    .filter((slide) => INTRO_SECTIONS.has(slide.section))
    .map((slide) => slide.id),
);

export function slideIdsForDeckType(type: PptDeckType): ReadonlySet<string> | null {
  if (type === "WELCOME") return WELCOME_SLIDE_IDS;
  if (type === "INTRO") return INTRO_SLIDE_IDS;
  return null;
}
