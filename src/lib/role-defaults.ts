/**
 * Default role definitions for new chapters.
 *
 * TypeScript data module for use across the application, seeding, and tests.
 */
import type { RoleFrequency } from "@prisma/client";

export interface DefaultRoleSlideMapping {
  slideId: string;
  displayOrder: number;
  templateKey?: string;
}

export interface DefaultRole {
  name: string;
  slug: string;
  allowMultiple: boolean;
  frequency: RoleFrequency;
  displayMode: "ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME" | "COMPANY_ONLY";
  maxPerSlide?: number;
  /** Hard overflow page cap; omit for template default. */
  maxSlidePages?: number;
  templateKey?: string;
  slideMappings: DefaultRoleSlideMapping[];
}

export const DEFAULT_ROLES: DefaultRole[] = [
  {
    name: "President",
    slug: "president",
    allowMultiple: false,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    slideMappings: [
      { slideId: "slide_04_president_announcement_1", displayOrder: 1, templateKey: "sponsor_card" },
      { slideId: "slide_10_president_announcement_2", displayOrder: 2, templateKey: "sponsor_card" },
      { slideId: "slide_16_president_announcement_3", displayOrder: 3, templateKey: "sponsor_card" },
      { slideId: "slide_24_president_announcement_4", displayOrder: 4, templateKey: "sponsor_card" },
      { slideId: "slide_27_president_announcement_5", displayOrder: 5, templateKey: "sponsor_card" },
      { slideId: "slide_36_president_announcement_6", displayOrder: 6, templateKey: "sponsor_card" },
      { slideId: "slide_38_president_announcement_7", displayOrder: 7, templateKey: "sponsor_card" },
      { slideId: "slide_41_president_announcement_8", displayOrder: 8, templateKey: "sponsor_card" },
      { slideId: "slide_48_president_announcement_9", displayOrder: 9, templateKey: "sponsor_card" },
      { slideId: "slide_64_president_announcement_10", displayOrder: 10, templateKey: "sponsor_card" },
      { slideId: "slide_68_president_announcement_11", displayOrder: 11, templateKey: "sponsor_card" },
      { slideId: "slide_75_president_announcement_12", displayOrder: 12, templateKey: "sponsor_card" },
      { slideId: "slide_91_president_announcement_13", displayOrder: 13, templateKey: "sponsor_card" },
    ],
  },
  {
    name: "Vice President",
    slug: "vice-president",
    allowMultiple: false,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    slideMappings: [{ slideId: "slide_11_leadership_team", displayOrder: 1, templateKey: "sponsor_card" }],
  },
  {
    name: "Secretary / Treasurer",
    slug: "secretary-treasurer",
    allowMultiple: false,
    frequency: "TENURE",
    displayMode: "MEMBER_NAME",
    slideMappings: [
      { slideId: "slide_13_leadership_team_2", displayOrder: 1 },
      { slideId: "slide_81_st_announcement", displayOrder: 2 },
    ],
  },
  {
    name: "Showrunner",
    slug: "showrunner",
    allowMultiple: false,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    slideMappings: [],
  },
  {
    name: "LVH",
    slug: "lvh",
    allowMultiple: true,
    frequency: "WEEKLY",
    displayMode: "ROLE_TITLE",
    slideMappings: [{ slideId: "slide_14_visitor_host_lead", displayOrder: 1, templateKey: "sponsor_card" }],
  },
  {
    name: "Visitor Host",
    slug: "visitor-host",
    allowMultiple: true,
    frequency: "WEEKLY",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_15_visitor_host_members", displayOrder: 1 }],
  },
  {
    name: "Education Coordinator",
    slug: "education-coordinator",
    allowMultiple: false,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    slideMappings: [],
  },
  {
    name: "Attendance Coordinator",
    slug: "attendance-coordinator",
    allowMultiple: false,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    slideMappings: [],
  },
  {
    name: "Membership Committee",
    slug: "membership-committee",
    allowMultiple: true,
    frequency: "MONTHLY",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_12_membership_committee", displayOrder: 1 }],
  },
  {
    name: "Extended LT",
    slug: "extended-lt",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_17_extended_lt", displayOrder: 1 }],
  },
  {
    name: "Mentor Coordinator",
    slug: "mentor-coordinator",
    allowMultiple: false,
    frequency: "TENURE",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_22_mentor_coordinator", displayOrder: 1, templateKey: "sponsor_card" }],
  },
  {
    name: "Mentor",
    slug: "mentor",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_23_mentors", displayOrder: 1 }],
  },
  {
    name: "Event Announcement",
    slug: "event-announcement",
    allowMultiple: true,
    frequency: "WEEKLY",
    displayMode: "MEMBER_NAME",
    maxPerSlide: 8,
    slideMappings: [
      { slideId: "slide_78_event_announcement", displayOrder: 1, templateKey: "multi_person" },
    ],
  },
  {
    name: "Announcement",
    slug: "announcement",
    allowMultiple: true,
    frequency: "WEEKLY",
    displayMode: "MEMBER_NAME",
    maxPerSlide: 8,
    slideMappings: [
      { slideId: "slide_63c_announcement", displayOrder: 1, templateKey: "multi_person" },
    ],
  },
  {
    name: "Go Green Announcement",
    slug: "go-green-announcement",
    allowMultiple: true,
    frequency: "WEEKLY",
    displayMode: "MEMBER_NAME",
    maxPerSlide: 8,
    slideMappings: [
      { slideId: "slide_63d_go_green_announcement", displayOrder: 1, templateKey: "multi_person" },
    ],
  },
  {
    name: "Silver Sponsor 1",
    slug: "silver-sponsor-1",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 2,
    slideMappings: [
      { slideId: "slide_07_silver_sponsors", displayOrder: 1, templateKey: "sponsor_video_sequence" },
    ],
  },
  {
    name: "Silver Sponsor 2",
    slug: "silver-sponsor-2",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 2,
    slideMappings: [
      { slideId: "slide_49_silver_sponsor_announce", displayOrder: 1, templateKey: "sponsor_video_sequence" },
    ],
  },
  {
    name: "Silver Sponsor 3",
    slug: "silver-sponsor-3",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 2,
    slideMappings: [
      { slideId: "slide_49b_silver_sponsor_video", displayOrder: 1, templateKey: "sponsor_video_sequence" },
    ],
  },
  {
    name: "Silver Sponsor A",
    slug: "silver-sponsor-a",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 1,
    slideMappings: [
      { slideId: "slide_07a_silver_sponsor_a", displayOrder: 1, templateKey: "presenter_card" },
    ],
  },
  {
    name: "Silver Sponsor B",
    slug: "silver-sponsor-b",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 1,
    slideMappings: [
      { slideId: "slide_07b_silver_sponsor_b", displayOrder: 1, templateKey: "presenter_card" },
    ],
  },
  {
    name: "Silver Sponsor C",
    slug: "silver-sponsor-c",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 1,
    slideMappings: [
      { slideId: "slide_07c_silver_sponsor_c", displayOrder: 1, templateKey: "presenter_card" },
    ],
  },
  {
    name: "Silver Sponsor D",
    slug: "silver-sponsor-d",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 1,
    slideMappings: [
      { slideId: "slide_07d_silver_sponsor_d", displayOrder: 1, templateKey: "presenter_card" },
    ],
  },
  {
    name: "Silver Sponsor E",
    slug: "silver-sponsor-e",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 1,
    slideMappings: [
      { slideId: "slide_07e_silver_sponsor_e", displayOrder: 1, templateKey: "presenter_card" },
    ],
  },
  {
    name: "Silver Sponsor F",
    slug: "silver-sponsor-f",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "ROLE_TITLE",
    maxPerSlide: 1,
    slideMappings: [
      { slideId: "slide_07f_silver_sponsor_f", displayOrder: 1, templateKey: "presenter_card" },
    ],
  },
  {
    name: "Fastest Finger First",
    slug: "fastest-finger-first",
    allowMultiple: true,
    frequency: "WEEKLY",
    displayMode: "MEMBER_NAME",
    maxPerSlide: 1,
    templateKey: "single_person",
    slideMappings: [{ slideId: "slide_60a_fastest_finger_first", displayOrder: 1 }],
  },
  {
    name: "Champions of the Month",
    slug: "champions-of-the-month",
    allowMultiple: true,
    frequency: "MONTHLY",
    displayMode: "COMPANY_INFO",
    // Overflow splits across at most 2 champions_auto pages (see CHAMPIONS_AUTO_MAX_PAGES).
    maxPerSlide: 6,
    maxSlidePages: 2,
    slideMappings: [
      { slideId: "slide_37_champions", displayOrder: 1, templateKey: "champions_auto" },
    ],
  },
  {
    name: "Success Story",
    slug: "success-story",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "COMPANY_INFO",
    maxPerSlide: 1,
    templateKey: "single_person",
    slideMappings: [
      { slideId: "slide_03_success_story", displayOrder: 1, templateKey: "single_person" },
    ],
  },
  {
    name: "Title Sponsor",
    slug: "title-sponsor",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_05_title_sponsor", displayOrder: 1, templateKey: "sponsor_card" }],
  },
  {
    name: "Gold Sponsor",
    slug: "gold-sponsor",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    slideMappings: [{ slideId: "slide_06_gold_sponsor", displayOrder: 1, templateKey: "multi_person" }],
  },
  {
    name: "Chapter Partners",
    slug: "chapter-partners",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "ROLE_TITLE",
    slideMappings: [{ slideId: "slide_08_chapter_partners", displayOrder: 1, templateKey: "multi_person" }],
  },
  {
    name: "Visitor Gifting Partners",
    slug: "visitor-gifting-partners",
    allowMultiple: true,
    frequency: "TENURE",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_09_visitor_gifting_partners", displayOrder: 1, templateKey: "single_person" }],
  },
  {
    name: "Networking Education",
    slug: "networking-education",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_35_networking_education", displayOrder: 1, templateKey: "multi_person" }],
  },
  {
    name: "Feature Presentation",
    slug: "feature-presentation",
    allowMultiple: false,
    frequency: "WEEKLY",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_62_feature_presentor_1", displayOrder: 1, templateKey: "presenter_card" }],
  },
  {
    name: "Training Announcement",
    slug: "training-announcement",
    allowMultiple: true,
    frequency: "WEEKLY",
    displayMode: "COMPANY_INFO",
    slideMappings: [{ slideId: "slide_76_training_announcement", displayOrder: 1, templateKey: "multi_person" }],
  },
];

export function selectDefaultRolesForSignup({
  skipLtSetup,
  ltRoleCount,
}: {
  skipLtSetup: boolean;
  ltRoleCount: number;
}): DefaultRole[] {
  if (skipLtSetup || ltRoleCount === 0) {
    return [];
  }
  const count = Math.min(ltRoleCount, DEFAULT_ROLES.length);
  return DEFAULT_ROLES.slice(0, count);
}

export function missingDefaultRoles(existingSlugs: string[]): DefaultRole[] {
  const have = new Set(existingSlugs);
  return DEFAULT_ROLES.filter((role) => !have.has(role.slug));
}
