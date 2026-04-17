import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveTemplateKey } from "../../src/lib/ppt/slide-template-lookup.mjs";

test("every prod slide_id present in the audit resolves to a catalog template", () => {
  // These are the slideIds currently stored in prod RoleSlideMapping rows
  // (excluding the 3 invalid DATA_DRIVEN ones that will be deleted by migration).
  const prodSlideIds = [
    "slide_03_success_story", "slide_04_president_announcement_1",
    "slide_05_title_sponsor", "slide_06_gold_sponsor", "slide_07_silver_sponsors",
    "slide_08_chapter_partners", "slide_09_visitor_gifting_partners",
    "slide_10_president_announcement_2", "slide_11_leadership_team",
    "slide_12_membership_committee", "slide_14_visitor_host_lead",
    "slide_15_visitor_host_members", "slide_16_president_announcement_3",
    "slide_17_extended_lt", "slide_17b_notable_networker",
    "slide_22_mentor_coordinator", "slide_23_mentors",
    "slide_24_president_announcement_4", "slide_25_title_sponsor_2",
    "slide_27_president_announcement_5", "slide_36_president_announcement_6",
    "slide_38_president_announcement_7", "slide_39_gold_sponsor_2",
    "slide_41_president_announcement_8", "slide_48_president_announcement_9",
    "slide_49_silver_sponsor_announce", "slide_62_feature_presentor_1",
    "slide_64_president_announcement_10", "slide_68_president_announcement_11",
    "slide_75_president_announcement_12", "slide_76_training_announcement",
    "slide_81_st_announcement", "slide_91_president_announcement_13",
  ];
  for (const id of prodSlideIds) {
    assert.ok(resolveTemplateKey(id), `${id} must resolve to a template`);
  }
});
