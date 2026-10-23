/**
 * PPT slide catalog — typed, classified version of the meeting slide deck.
 * Each entry maps a slide ID to its metadata including type, section, and template.
 * The SLIDE_CATALOG is the source of truth for seeding SlideDefinition rows.
 *
 * Backward-compatible: PPT_SLIDES and SLIDE_LABEL_MAP are re-exported.
 */

export type SlideType = "STATIC" | "DATA_DRIVEN" | "DESIGNATION" | "RULES_BASED";

export interface SlideSpec {
  id: string;
  label: string;
  type: SlideType;
  section: string;
  /**
   * Default template for this slide. Required for DATA_DRIVEN / STATIC /
   * RULES_BASED slides. Intentionally **omitted for DESIGNATION** slides —
   * those derive their template from `RoleSlideMapping.templateKey` (set via
   * the designations UI). DESIGNATION entries therefore have no catalog
   * fallback.
   */
  templateKey?: string;
}

export const SLIDE_CATALOG: SlideSpec[] = [
  // ══════════════════════════════════════════════════════════════
  // Opening
  // ══════════════════════════════════════════════════════════════
  { id: "slide_01_welcome", label: "Welcome Slide", type: "DATA_DRIVEN", section: "Opening", templateKey: "welcome" },
  { id: "slide_02_national_anthem", label: "National Anthem", type: "DATA_DRIVEN", section: "Opening", templateKey: "video" },
  // slide_02b_phones_silent removed by migration 20260429c — was a duplicate
  // of slide_17c_phones_on_silent (which uses image_slide). The 02b variant
  // used title_only and silently dropped uploaded images. Migration moves
  // any uploaded image to slide_17c then deletes 02b.
  { id: "slide_03_success_story", label: "Success Story", type: "DESIGNATION", section: "Opening" },

  // ══════════════════════════════════════════════════════════════
  // Announcements & Sponsors
  // ══════════════════════════════════════════════════════════════
  // Announcements & Sponsors
  // ══════════════════════════════════════════════════════════════
  { id: "slide_04_president_announcement_1", label: "President Announcement", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_05_title_sponsor", label: "Title Sponsor", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_05b_title_sponsor_video", label: "Title Sponsor Video", type: "DATA_DRIVEN", section: "Announcements & Sponsors", templateKey: "video" },
  { id: "slide_06_gold_sponsor", label: "Gold Sponsor", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_07_silver_sponsors", label: "Silver Sponsor 1", type: "DESIGNATION", section: "Announcements & Sponsors" },
  // C17: Individual Silver Sponsor A-F slides (one sponsor per slide)
  { id: "slide_07a_silver_sponsor_a", label: "Silver Sponsor A", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_07b_silver_sponsor_b", label: "Silver Sponsor B", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_07c_silver_sponsor_c", label: "Silver Sponsor C", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_07d_silver_sponsor_d", label: "Silver Sponsor D", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_07e_silver_sponsor_e", label: "Silver Sponsor E", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_07f_silver_sponsor_f", label: "Silver Sponsor F", type: "DESIGNATION", section: "Announcements & Sponsors" },
  // C17: Silver Sponsor A-F video slides — STATIC, VP-uploaded, paired with each name-card above.
  // isEnabled defaults to false on sync (templateKey === "video" rule in seedDefaultSlides).
  { id: "slide_07a_silver_sponsor_a_video", label: "Silver Sponsor A Video", type: "STATIC", section: "Announcements & Sponsors", templateKey: "video" },
  { id: "slide_07b_silver_sponsor_b_video", label: "Silver Sponsor B Video", type: "STATIC", section: "Announcements & Sponsors", templateKey: "video" },
  { id: "slide_07c_silver_sponsor_c_video", label: "Silver Sponsor C Video", type: "STATIC", section: "Announcements & Sponsors", templateKey: "video" },
  { id: "slide_07d_silver_sponsor_d_video", label: "Silver Sponsor D Video", type: "STATIC", section: "Announcements & Sponsors", templateKey: "video" },
  { id: "slide_07e_silver_sponsor_e_video", label: "Silver Sponsor E Video", type: "STATIC", section: "Announcements & Sponsors", templateKey: "video" },
  { id: "slide_07f_silver_sponsor_f_video", label: "Silver Sponsor F Video", type: "STATIC", section: "Announcements & Sponsors", templateKey: "video" },
  { id: "slide_08_chapter_partners", label: "Chapter Partners", type: "DESIGNATION", section: "Announcements & Sponsors" },
  { id: "slide_09_visitor_gifting_partners", label: "Visitor Gifting Partners", type: "DESIGNATION", section: "Announcements & Sponsors" },

  // ══════════════════════════════════════════════════════════════
  // Leadership Team
  // ══════════════════════════════════════════════════════════════
  { id: "slide_10_president_announcement_2", label: "President Announcement", type: "DESIGNATION", section: "Leadership Team" },
  { id: "slide_11_leadership_team", label: "Leadership Team", type: "DESIGNATION", section: "Leadership Team" },
  { id: "slide_12_membership_committee", label: "Membership Committee", type: "DESIGNATION", section: "Leadership Team" },
  { id: "slide_13_leadership_team_2", label: "Leadership Team", type: "DESIGNATION", section: "Leadership Team" },
  { id: "slide_14_visitor_host_lead", label: "Visitor Host Team \u2014 Lead", type: "DESIGNATION", section: "Leadership Team" },
  { id: "slide_15_visitor_host_members", label: "Visitor Host Team \u2014 Members", type: "DESIGNATION", section: "Leadership Team" },

  // ══════════════════════════════════════════════════════════════
  // Extended LT & Recognition
  // ══════════════════════════════════════════════════════════════
  { id: "slide_16_president_announcement_3", label: "President Announcement", type: "DESIGNATION", section: "Extended LT" },
  { id: "slide_17_extended_lt", label: "Extended LT", type: "DESIGNATION", section: "Extended LT" },
  { id: "slide_17b_notable_networker", label: "Notable Networker", type: "DESIGNATION", section: "Extended LT" },
  { id: "slide_17c_phones_on_silent", label: "Please Keep Phones on Silent", type: "DATA_DRIVEN", section: "Leadership Team", templateKey: "image_slide" },

  // ══════════════════════════════════════════════════════════════
  // Clubs & Recognition
  // ══════════════════════════════════════════════════════════════
  { id: "slide_18_silver_club", label: "Silver Club Members (≥4 lifetime sponsors)", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_18b_gold_club", label: "Gold Club Members (≥6 lifetime sponsors)", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_19_vilfredo_club", label: "Vilfredo Club Members (≥8 lifetime sponsors)", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_20_double_diamond_club", label: "Double Diamond Club Members (≥12 lifetime sponsors)", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_20a_triple_diamond_club", label: "Triple Diamond Club Members (18-23 lifetime sponsors)", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_20b_four_diamonds_club", label: "Four Diamonds Club Members (24+ lifetime sponsors)", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_21_green_smiley", label: "Green Smiley Members", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_21b_5_consecutive_months", label: "5 Consecutive Green Months", type: "RULES_BASED", section: "Clubs & Recognition", templateKey: "multi_person" },
  { id: "slide_21c_one_plus", label: "One Plus", type: "DESIGNATION", section: "Clubs & Recognition" },

  // ══════════════════════════════════════════════════════════════
  // Mentors
  // ══════════════════════════════════════════════════════════════
  { id: "slide_22_mentor_coordinator", label: "Mentor Coordinator", type: "DESIGNATION", section: "Mentors" },
  { id: "slide_23_mentors", label: "Mentors", type: "DESIGNATION", section: "Mentors" },

  // ══════════════════════════════════════════════════════════════
  // Sponsor Break
  // ══════════════════════════════════════════════════════════════
  { id: "slide_24_president_announcement_4", label: "President Announcement", type: "DESIGNATION", section: "Sponsor Break" },
  { id: "slide_25_title_sponsor_2", label: "Title Sponsor", type: "DESIGNATION", section: "Sponsor Break" },
  { id: "slide_26_video", label: "Video Slide", type: "DATA_DRIVEN", section: "Sponsor Break", templateKey: "video" },

  // ══════════════════════════════════════════════════════════════
  // Stats & Education
  // ══════════════════════════════════════════════════════════════
  { id: "slide_27_president_announcement_5", label: "President Announcement", type: "DESIGNATION", section: "Stats & Education" },
  { id: "slide_traffic_lights_board", label: "Traffic Lights", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "traffic_lights" },
  { id: "slide_28_global_stats", label: "Global Stats \u2014 Last 12 Months", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "stats" },
  { id: "slide_29_india_stats", label: "India Stats \u2014 Last 12 Months", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "stats" },
  { id: "slide_30_avg_value_seat", label: "Average Value of a Seat", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "big_value" },
  { id: "slide_31_ahmedabad_stats", label: "Ahmedabad Region Stats", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "person_stats" },
  { id: "slide_32_purpose_overview", label: "Purpose & Overview", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "image_slide" },
  { id: "slide_33_core_values", label: "Our Core Values", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "core_values" },
  { id: "slide_34_education_slot", label: "Education Slot", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "education_slot" },
  { id: "slide_35_networking_education", label: "Networking Education", type: "DESIGNATION", section: "Stats & Education" },
  { id: "slide_35b_networking_education_slides", label: "Networking Education Slides", type: "DATA_DRIVEN", section: "Stats & Education", templateKey: "external_pptx" },

  // ══════════════════════════════════════════════════════════════
  // Champions
  // ══════════════════════════════════════════════════════════════
  { id: "slide_36_president_announcement_6", label: "President Announcement", type: "DESIGNATION", section: "Champions" },
  { id: "slide_37_champions", label: "Champions of the Month", type: "DESIGNATION", section: "Champions" },

  // ══════════════════════════════════════════════════════════════
  // Closing
  // ══════════════════════════════════════════════════════════════
  { id: "slide_38_president_announcement_7", label: "President Announcement", type: "DESIGNATION", section: "Closing" },
  { id: "slide_39_gold_sponsor_2", label: "Gold Sponsor", type: "DESIGNATION", section: "Closing" },
  { id: "slide_40_gold_sponsor_video", label: "Gold Sponsor Video", type: "DATA_DRIVEN", section: "Closing", templateKey: "video" },
  { id: "slide_41_president_announcement_8", label: "President Announcement", type: "DESIGNATION", section: "Closing" },
  { id: "slide_42_new_induction_title", label: "New Induction", type: "DATA_DRIVEN", section: "Closing", templateKey: "title_only" },
  { id: "slide_43_new_induction_member", label: "New Induction Member", type: "DATA_DRIVEN", section: "Closing", templateKey: "single_person" },
  { id: "slide_44_code_of_ethics", label: "BNI Code of Ethics", type: "DATA_DRIVEN", section: "Closing", templateKey: "ethics" },

  // ══════════════════════════════════════════════════════════════
  // Weekly Presentation
  // ══════════════════════════════════════════════════════════════
  { id: "slide_45_weekly_presentation_title", label: "Weekly Presentation", type: "DATA_DRIVEN", section: "Weekly Presentation", templateKey: "title_only" },
  { id: "slide_46_weekly_presentation", label: "Weekly Presentation Member Slides", type: "RULES_BASED", section: "Weekly Presentation", templateKey: "weekly_presentation" },
  { id: "slide_46a_power_slots", label: "Power Slot Media", type: "DATA_DRIVEN", section: "Weekly Presentation", templateKey: "power_slot" },
  { id: "slide_47_did_we_skip", label: "Did We Skip Anyone?", type: "DATA_DRIVEN", section: "Weekly Presentation", templateKey: "title_only" },

  // ══════════════════════════════════════════════════════════════
  // Post-Weekly
  // ══════════════════════════════════════════════════════════════
  { id: "slide_48_president_announcement_9", label: "President Announcement", type: "DESIGNATION", section: "Post-Weekly" },
  { id: "slide_49_silver_sponsor_announce", label: "Silver Sponsor 2", type: "DESIGNATION", section: "Post-Weekly" },
  { id: "slide_49b_silver_sponsor_video", label: "Silver Sponsor 3", type: "DESIGNATION", section: "Post-Weekly" },
  { id: "slide_50_visitor_introductions", label: "Visitor Introductions", type: "DATA_DRIVEN", section: "Post-Weekly", templateKey: "image_slide" },
  { id: "slide_51_welcome_visitors", label: "Welcome Visitors", type: "DATA_DRIVEN", section: "Leadership Team", templateKey: "visitor_welcome" },

  // ══════════════════════════════════════════════════════════════
  // VP Report
  // ══════════════════════════════════════════════════════════════
  { id: "slide_52_vp_report_title", label: "VP Report", type: "DATA_DRIVEN", section: "VP Report", templateKey: "title_only" },
  { id: "slide_53_referral_stats", label: "VP Report \u2014 Total Referrals", type: "DATA_DRIVEN", section: "VP Report", templateKey: "stats" },
  { id: "slide_54_tyfcb_stats", label: "VP Report \u2014 Total Business Done", type: "DATA_DRIVEN", section: "VP Report", templateKey: "stats" },
  { id: "slide_55_avg_value_referral", label: "VP Report \u2014 Avg Value Referral", type: "DATA_DRIVEN", section: "VP Report", templateKey: "stats" },
  { id: "slide_56_avg_3month_referrals", label: "VP Report \u2014 Avg 3 Month Referrals", type: "DATA_DRIVEN", section: "VP Report", templateKey: "stats" },
  { id: "slide_57_total_visitors", label: "VP Report \u2014 Total Visitors", type: "DATA_DRIVEN", section: "VP Report", templateKey: "stats" },
  { id: "slide_58_referral_last_month", label: "Referral Passed Last Month", type: "RULES_BASED", section: "VP Report", templateKey: "stats" },
  { id: "slide_59_top5_vacant", label: "Top 5 Vacant Categories", type: "DATA_DRIVEN", section: "VP Report", templateKey: "text_content" },

  // ══════════════════════════════════════════════════════════════
  // ST Report & Speaker Rotation
  // ══════════════════════════════════════════════════════════════
  { id: "slide_60_st_report", label: "ST Report", type: "DATA_DRIVEN", section: "ST Report", templateKey: "title_only" },
  { id: "slide_61_speaker_rotation", label: "Speaker Rotation", type: "DATA_DRIVEN", section: "Speaker Rotation", templateKey: "speaker_rotation" },
  { id: "slide_62_feature_presentor_1", label: "Feature Presentation 1", type: "DESIGNATION", section: "Speaker Rotation" },
  { id: "slide_62b_presentation_1", label: "Presentation 1", type: "DATA_DRIVEN", section: "Speaker Rotation", templateKey: "external_pptx" },
  { id: "slide_62c_feature_presentor_2", label: "Feature Presentation 2", type: "DESIGNATION", section: "Speaker Rotation" },
  { id: "slide_62d_presentation_2", label: "Presentation 2", type: "DATA_DRIVEN", section: "Speaker Rotation", templateKey: "external_pptx" },
  { id: "slide_63_launchpad", label: "Launch Pad", type: "DESIGNATION", section: "Speaker Rotation" },
  { id: "slide_63b_launchpad_presentation", label: "Launch Pad Presentation", type: "DATA_DRIVEN", section: "Speaker Rotation", templateKey: "external_pptx" },
  { id: "slide_63c_announcement", label: "Announcement", type: "DESIGNATION", section: "Announcements" },
  { id: "slide_63d_go_green_announcement", label: "Go Green Announcement", type: "DESIGNATION", section: "Announcements" },

  // ══════════════════════════════════════════════════════════════
  // Referrals & Testimonials
  // ══════════════════════════════════════════════════════════════
  { id: "slide_64_president_announcement_10", label: "President Announcement", type: "DESIGNATION", section: "Referrals & Testimonials" },
  { id: "slide_65_i_have", label: "Referrals & Testimonials \u2014 I Have", type: "DATA_DRIVEN", section: "Referrals & Testimonials", templateKey: "i_have" },
  { id: "slide_66_referrals_testimonials", label: "Referrals & Testimonials", type: "RULES_BASED", section: "Referrals & Testimonials", templateKey: "referrals_testimonials" },
  // C19: Fastest Finger First — DESIGNATION slide; interleaves between R&T cards
  { id: "slide_60a_fastest_finger_first", label: "Fastest Finger First", type: "DESIGNATION", section: "Referrals & Testimonials" },
  { id: "slide_66b_power_slot", label: "Power Slot", type: "DATA_DRIVEN", section: "Referrals & Testimonials", templateKey: "multi_person" },

  // ══════════════════════════════════════════════════════════════
  // Reports & Closing
  // ══════════════════════════════════════════════════════════════
  { id: "slide_67_vp_announcement", label: "Vice President Announcement", type: "DESIGNATION", section: "Reports & Closing" },
  { id: "slide_68_president_announcement_11", label: "President Announcement", type: "DESIGNATION", section: "Reports & Closing" },
  { id: "slide_69_welcome_visitors_2", label: "Welcome Visitors", type: "DATA_DRIVEN", section: "Reports & Closing", templateKey: "visitor_welcome" },
  { id: "slide_69b_visitor_experience", label: "Visitor\u2019s Experience Sharing", type: "DATA_DRIVEN", section: "Reports & Closing", templateKey: "title_only" },

  // ══════════════════════════════════════════════════════════════
  // ST Report Details
  // ══════════════════════════════════════════════════════════════
  { id: "slide_70_st_report_2", label: "ST Announcement — Fees & Renewals", type: "DESIGNATION", section: "ST Report Details" },
  { id: "slide_71_st_renewals", label: "Upcoming Renewals", type: "DATA_DRIVEN", section: "ST Report Details", templateKey: "renewal_columns" },
  { id: "slide_72_total_annual_investment", label: "Total Annual Investment", type: "DATA_DRIVEN", section: "ST Report Details", templateKey: "investment_card" },
  { id: "slide_73_inclusions", label: "Inclusions in Experience Fees", type: "DATA_DRIVEN", section: "ST Report Details", templateKey: "text_content" },
  { id: "slide_74_total_monthly_investment", label: "Total Monthly Investment", type: "DATA_DRIVEN", section: "ST Report Details", templateKey: "big_value" },

  // ══════════════════════════════════════════════════════════════
  // Announcements
  // ══════════════════════════════════════════════════════════════
  { id: "slide_75_president_announcement_12", label: "President Announcement", type: "DESIGNATION", section: "Announcements" },
  // C20: Birthday Announcement — RULES_BASED slide between president and training
  { id: "slide_03a_birthdays", label: "Birthday Announcement", type: "RULES_BASED", section: "Announcements", templateKey: "multi_person" },
  { id: "slide_76_training_announcement", label: "Training Announcement", type: "DESIGNATION", section: "Announcements" },
  { id: "slide_77_training_event_detail", label: "Training Event Detail", type: "DATA_DRIVEN", section: "Announcements", templateKey: "image_slide" },
  { id: "slide_78_event_announcement", label: "Event Announcement", type: "DESIGNATION", section: "Announcements" },
  { id: "slide_79_event_detail", label: "Event Detail", type: "DATA_DRIVEN", section: "Announcements", templateKey: "image_slide" },
  { id: "slide_80_symposium_announcement", label: "Symposium Announcement", type: "DESIGNATION", section: "Announcements" },
  { id: "slide_80b_symposium_announcement_slides", label: "Symposium Announcement Slides", type: "DATA_DRIVEN", section: "Announcements", templateKey: "external_pptx" },
  { id: "slide_80c_powerteam_announcement", label: "Powerteam Announcement", type: "DESIGNATION", section: "Announcements" },
  { id: "slide_81_st_announcement", label: "Secretary Treasurer Announcement", type: "DESIGNATION", section: "Announcements" },

  // ══════════════════════════════════════════════════════════════
  // Weekly Stats
  // ══════════════════════════════════════════════════════════════
  { id: "slide_82_vp_report_2", label: "VP Announcement — Weekly Stats", type: "DATA_DRIVEN", section: "Weekly Stats", templateKey: "title_only" },
  { id: "slide_83_121_this_week", label: "Total 1-2-1s This Week", type: "RULES_BASED", section: "Weekly Stats", templateKey: "stats" },
  { id: "slide_84_referrals_this_week", label: "Total Referrals This Week", type: "RULES_BASED", section: "Weekly Stats", templateKey: "stats" },
  { id: "slide_85_tyfcb_this_week", label: "Total TYFCB This Week", type: "RULES_BASED", section: "Weekly Stats", templateKey: "stats" },
  { id: "slide_86_visitors_this_week", label: "Total Visitors This Week", type: "RULES_BASED", section: "Weekly Stats", templateKey: "stats" },
  { id: "slide_87_membership_this_week", label: "Membership Added This Week", type: "DATA_DRIVEN", section: "Weekly Stats", templateKey: "stats" },

  // ══════════════════════════════════════════════════════════════
  // Final Closing
  // ══════════════════════════════════════════════════════════════
  { id: "slide_88_door_prizes", label: "Door Prizes", type: "DATA_DRIVEN", section: "Final Closing", templateKey: "image_slide" },
  { id: "slide_89_dress_to_impress", label: "Dress to Impress", type: "DATA_DRIVEN", section: "Final Closing", templateKey: "image_slide" },
  { id: "slide_90_golden_mic", label: "Golden Mic", type: "DATA_DRIVEN", section: "Final Closing", templateKey: "image_slide" },
  { id: "slide_91_president_announcement_13", label: "President Announcement", type: "DESIGNATION", section: "Final Closing" },
  { id: "slide_92_positive_quote", label: "Positive Quote", type: "DATA_DRIVEN", section: "Final Closing", templateKey: "quote" },
  { id: "slide_93_thank_you", label: "Thank You", type: "DATA_DRIVEN", section: "Final Closing", templateKey: "title_only" },

  // ══════════════════════════════════════════════════════════════
  // Templates (clone sources — not rendered in deck by default)
  // ══════════════════════════════════════════════════════════════
  { id: "slide_99_blank_template", label: "Blank Template (clone to start)", type: "DATA_DRIVEN", section: "Templates", templateKey: "blank" },
];

// ── Backward-compatible re-exports ──────────────────────────────

/** Flat list of { id, label } for existing consumers */
export const PPT_SLIDES: { id: string; label: string }[] = SLIDE_CATALOG.map((s) => ({
  id: s.id,
  label: s.label,
}));

/** Lookup: slide ID → label */
export const SLIDE_LABEL_MAP = new Map(PPT_SLIDES.map((s) => [s.id, s.label]));

/** Lookup: slide ID → templateKey */
export const CANONICAL_DESIGNATION_TEMPLATES: Record<string, string> = {
  "slide_03_success_story": "single_person",
  "slide_04_president_announcement_1": "single_person",
  "slide_05_title_sponsor": "single_person",
  "slide_06_gold_sponsor": "multi_person",
  "slide_07_silver_sponsors": "multi_person",
  "slide_07a_silver_sponsor_a": "presenter_card",
  "slide_07b_silver_sponsor_b": "presenter_card",
  "slide_07c_silver_sponsor_c": "presenter_card",
  "slide_07d_silver_sponsor_d": "presenter_card",
  "slide_07e_silver_sponsor_e": "presenter_card",
  "slide_07f_silver_sponsor_f": "presenter_card",
  "slide_08_chapter_partners": "multi_person",
  "slide_09_visitor_gifting_partners": "multi_person",
  "slide_10_president_announcement_2": "single_person",
  "slide_11_leadership_team": "multi_person",
  "slide_12_membership_committee": "multi_person",
  "slide_13_leadership_team_2": "multi_person",
  "slide_14_visitor_host_lead": "multi_person",
  "slide_15_visitor_host_members": "multi_person",
  "slide_16_president_announcement_3": "single_person",
  "slide_17_extended_lt": "multi_person",
  "slide_17b_notable_networker": "single_person",
  "slide_22_mentor_coordinator": "multi_person",
  "slide_23_mentors": "multi_person",
  "slide_24_president_announcement_4": "single_person",
  "slide_25_title_sponsor_2": "single_person",
  "slide_27_president_announcement_5": "single_person",
  "slide_35_networking_education": "single_person",
  "slide_36_president_announcement_6": "single_person",
  "slide_37_champions": "multi_person",
  "slide_38_president_announcement_7": "single_person",
  "slide_39_gold_sponsor_2": "multi_person",
  "slide_41_president_announcement_8": "single_person",
  "slide_48_president_announcement_9": "single_person",
  "slide_49_silver_sponsor_announce": "multi_person",
  "slide_49b_silver_sponsor_video": "video",
  "slide_21c_one_plus": "multi_person",
  "slide_62_feature_presentor_1": "presenter_card",
  "slide_62c_feature_presentor_2": "presenter_card",
  "slide_63_launchpad": "presenter_card",
  "slide_63c_announcement": "multi_person",
  "slide_63d_go_green_announcement": "multi_person",
  "slide_64_president_announcement_10": "single_person",
  "slide_60a_fastest_finger_first": "single_person",
  "slide_67_vp_announcement": "single_person",
  "slide_68_president_announcement_11": "single_person",
  "slide_70_st_report_2": "title_only",
  "slide_75_president_announcement_12": "single_person",
  "slide_76_training_announcement": "multi_person",
  "slide_78_event_announcement": "multi_person",
  "slide_80_symposium_announcement": "multi_person",
  "slide_80c_powerteam_announcement": "multi_person",
  "slide_81_st_announcement": "single_person",
  "slide_91_president_announcement_13": "single_person"
};

/** Lookup: slide ID → templateKey (including canonical fallback for DESIGNATION slides) */
export const SLIDE_TEMPLATE_MAP: Record<string, string> = {
  ...CANONICAL_DESIGNATION_TEMPLATES,
  ...Object.fromEntries(
  SLIDE_CATALOG.filter((s) => s.templateKey).map((s) => [s.id, s.templateKey!])
  ),
};


// ── New lookup helpers ──────────────────────────────────────────

/** Lookup: slide ID → full spec */
export const SLIDE_SPEC_MAP = new Map(SLIDE_CATALOG.map((s) => [s.id, s]));

/** Filter slides by type */
export const getSlidesByType = (type: SlideType) => SLIDE_CATALOG.filter((s) => s.type === type);

/** Filter slides by section */
export const getSlidesBySection = (section: string) => SLIDE_CATALOG.filter((s) => s.section === section);

/**
 * Curated starter set: the only slides a brand-new chapter sees enabled on
 * first login. Every other SLIDE_CATALOG entry is still seeded as a
 * SlideDefinition row (so slide-manager can toggle it on later) but starts
 * disabled — a fresh chapter has no theme/logo/sequence of its own yet, so
 * we don't dump the full ~90-slide catalog on them.
 */
/** Always in the catalog; enabled automatically when layout is TRAFFIC_LIGHT_FORMAT. */
export const TRAFFIC_LIGHT_SLIDE_KEY = "slide_traffic_lights_board";

export const DEFAULT_STARTER_SLIDE_KEYS: ReadonlySet<string> = new Set([
  "slide_01_welcome",
  "slide_02_national_anthem",
  "slide_03_success_story",
  "slide_04_president_announcement_1",
  "slide_05_title_sponsor",
  "slide_06_gold_sponsor",
  "slide_07_silver_sponsors",
  "slide_07a_silver_sponsor_a",
  "slide_07b_silver_sponsor_b",
  "slide_07c_silver_sponsor_c",
  "slide_07d_silver_sponsor_d",
  "slide_08_chapter_partners",
  "slide_36_president_announcement_6",
  "slide_37_champions",
  "slide_17c_phones_on_silent",
  "slide_51_welcome_visitors",
  "slide_10_president_announcement_2",
  "slide_11_leadership_team",
  "slide_12_membership_committee",
  "slide_14_visitor_host_lead",
  "slide_15_visitor_host_members",
  "slide_16_president_announcement_3",
  "slide_17_extended_lt",
  "slide_27_president_announcement_5",
  "slide_28_global_stats",
  "slide_29_india_stats",
  "slide_30_avg_value_seat",
  "slide_32_purpose_overview",
  "slide_34_education_slot",
  "slide_35_networking_education",
  "slide_35b_networking_education_slides",
  "slide_45_weekly_presentation_title",
  "slide_46_weekly_presentation",
  "slide_46a_power_slots",
  "slide_47_did_we_skip",
  "slide_48_president_announcement_9",
  "slide_49_silver_sponsor_announce",
  "slide_49b_silver_sponsor_video",
  "slide_50_visitor_introductions",
  "slide_52_vp_report_title",
  "slide_53_referral_stats",
  "slide_54_tyfcb_stats",
  "slide_55_avg_value_referral",
  "slide_56_avg_3month_referrals",
  "slide_57_total_visitors",
  "slide_58_referral_last_month",
  "slide_60_st_report",
  "slide_61_speaker_rotation",
  "slide_62_feature_presentor_1",
  "slide_62b_presentation_1",
  "slide_64_president_announcement_10",
  "slide_65_i_have",
  "slide_66_referrals_testimonials",
  "slide_67_vp_announcement",
  "slide_68_president_announcement_11",
  "slide_69_welcome_visitors_2",
  "slide_69b_visitor_experience",
  "slide_70_st_report_2",
  "slide_71_st_renewals",
  "slide_72_total_annual_investment",
  "slide_63c_announcement",
  "slide_75_president_announcement_12",
  "slide_76_training_announcement",
  "slide_77_training_event_detail",
  "slide_78_event_announcement",
  "slide_79_event_detail",
  "slide_82_vp_report_2",
  "slide_83_121_this_week",
  "slide_84_referrals_this_week",
  "slide_85_tyfcb_this_week",
  "slide_86_visitors_this_week",
  "slide_87_membership_this_week",
  "slide_88_door_prizes",
  "slide_89_dress_to_impress",
  "slide_90_golden_mic",
  "slide_91_president_announcement_13",
  "slide_92_positive_quote",
  "slide_93_thank_you",
]);

/**
 * Canonical, exhaustive list of all PPT slide sections in the order they
 * appear in the rendered deck. R9 / M29 made this explicit (was previously
 * derived dynamically from SLIDE_CATALOG) so:
 *   - section-block enforcement in /slide-manager can rely on a stable
 *     ordering source (canonical sections render first, orphan sections
 *     render last alphabetically),
 *   - the Move-to-section dropdown menu always offers the same 22 options
 *     regardless of which sections happen to have slides today,
 *   - TypeScript can narrow strings to CanonicalSection where useful.
 *
 * Adding a section: append to this array AND update SLIDE_CATALOG entries.
 * Removing a section: remove from here AND migrate any chapters that still
 * have rows pointing at it (they'd otherwise render as "orphan" rows).
 */
export const SLIDE_SECTIONS = [
  "Opening",
  "Announcements & Sponsors",
  "Champions",
  "Leadership Team",
  "Extended LT",
  "Stats & Education",
  "Weekly Presentation",
  "Post-Weekly",
  "VP Report",
  "ST Report",
  "Speaker Rotation",
  "Referrals & Testimonials",
  "Reports & Closing",
  "ST Report Details",
  "Announcements",
  "Weekly Stats",
  "Final Closing",
  "Clubs & Recognition",
  "Mentors",
  "Sponsor Break",
  "Closing",
  "Templates",
] as const;

export type CanonicalSection = (typeof SLIDE_SECTIONS)[number];
