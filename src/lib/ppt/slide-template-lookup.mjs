// Source of truth for slide templates. Mirrors SLIDE_CATALOG for DESIGNATION slides.
// Hand-curated as a .mjs so node:test can import without a TS build step.
// Keep in sync with src/lib/ppt-slides.ts.
const TEMPLATES_BY_SLIDE_ID = new Map([
  ["slide_03_success_story", "grid"],
  ["slide_04_president_announcement_1", "single_person"],
  ["slide_05_title_sponsor", "single_person"],
  ["slide_06_gold_sponsor", "grid"],
  ["slide_07_silver_sponsors", "grid"],
  ["slide_08_chapter_partners", "grid"],
  ["slide_09_visitor_gifting_partners", "grid"],
  ["slide_10_president_announcement_2", "single_person"],
  ["slide_11_leadership_team", "side_by_side"],
  ["slide_12_membership_committee", "committee"],
  ["slide_13_leadership_team_2", "side_by_side"],
  ["slide_14_visitor_host_lead", "side_by_side"],
  ["slide_15_visitor_host_members", "grid"],
  ["slide_16_president_announcement_3", "single_person"],
  ["slide_17_extended_lt", "grid"],
  ["slide_17b_notable_networker", "single_person"],
  ["slide_22_mentor_coordinator", "grid"],
  ["slide_23_mentors", "grid"],
  ["slide_24_president_announcement_4", "single_person"],
  ["slide_25_title_sponsor_2", "single_person"],
  ["slide_27_president_announcement_5", "single_person"],
  ["slide_35_networking_education", "single_person"],
  ["slide_36_president_announcement_6", "single_person"],
  ["slide_38_president_announcement_7", "single_person"],
  ["slide_39_gold_sponsor_2", "grid"],
  ["slide_41_president_announcement_8", "single_person"],
  ["slide_48_president_announcement_9", "single_person"],
  ["slide_49_silver_sponsor_announce", "grid"],
  ["slide_62_feature_presentor_1", "image_slide"],
  ["slide_62c_feature_presentor_2", "image_slide"],
  ["slide_63_launchpad", "image_slide"],
  ["slide_64_president_announcement_10", "single_person"],
  ["slide_68_president_announcement_11", "single_person"],
  ["slide_70_st_report_2", "title_only"],
  ["slide_75_president_announcement_12", "single_person"],
  ["slide_76_training_announcement", "grid"],
  ["slide_80_symposium_announcement", "grid"],
  ["slide_81_st_announcement", "single_person"],
  ["slide_91_president_announcement_13", "single_person"],
]);

export function resolveTemplateKey(slideId) {
  return TEMPLATES_BY_SLIDE_ID.get(slideId);
}
