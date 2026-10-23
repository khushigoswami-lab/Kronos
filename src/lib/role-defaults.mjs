/**
 * Default role definitions for new chapters.
 *
 * Pure data module (no Prisma types) so it can be unit-tested via
 * `node --test` without bringing in @prisma/client. The TypeScript
 * seeding helper at [seedRoleDefaults.ts](./seedRoleDefaults.ts)
 * imports this list and casts the string `frequency` / `displayMode`
 * values to their Prisma enum types at the boundary.
 *
 * Each entry's `slideMappings[].templateKey` is optional. When set,
 * it overrides the SLIDE_CATALOG default (used for DESIGNATION slides
 * which intentionally have no catalog templateKey — see [ppt-slides.ts](./ppt-slides.ts)).
 *
 * @typedef {Object} DefaultRoleSlideMapping
 * @property {string} slideId
 * @property {number} displayOrder
 * @property {string} [templateKey]
 *
 * @typedef {Object} DefaultRole
 * @property {string} name
 * @property {string} slug                    Lower-kebab-case, unique per chapter
 * @property {boolean} allowMultiple
 * @property {"WEEKLY" | "MONTHLY" | "TENURE"} frequency
 * @property {"ROLE_TITLE" | "COMPANY_INFO" | "MEMBER_NAME" | "COMPANY_ONLY"} displayMode
 * @property {number} [maxPerSlide]           Defaults to 8 in the schema
 * @property {number} [maxSlidePages]         Hard overflow page cap (Champions: 2)
 * @property {DefaultRoleSlideMapping[]} slideMappings
 */

/** @type {DefaultRole[]} */
export const DEFAULT_ROLES = [
  {
    // C22 (2026-05-05): switch to sponsor_card template (bottom-weighted
    // layout: photo left, "President" subtitle in BLACK top-right, red dash,
    // name in RED bottom-right). displayMode=ROLE_TITLE so the subtitle
    // renders the role label ("President") under the configurable text slot.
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
    // C23 (2026-05-05): switch to sponsor_card template. displayMode=ROLE_TITLE
    // so the subtitle renders "Vice President" in BLACK top-right.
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
    // C30 (2026-05-05): switch to sponsor_card template (photo left,
    // subtitle in BLACK top-right, red dash, member name in RED bottom-right).
    // Aligns LVH's solo-host slide with Title Sponsor's visual style.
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
    // C31 (2026-05-05): switch to sponsor_card template — same bottom-weighted
    // layout as President / Vice President. Subtitle renders the role title
    // ("Mentor Coordinator") in BLACK top-right; member name in RED bottom-right.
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
  // ── DESIGNATION slides for Announcements section ────────────────
  // C8: Event Announcement was DATA_DRIVEN; converted to DESIGNATION
  // 2026-04-27 so members can be assigned via /designations.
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
  // C9: new DESIGNATION slides between launchpad and President Announcement.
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
  // ── C13: Silver Sponsor video-sequence split ──────────────────────
  // Three slot positions (slide_07, slide_49, slide_49b) each render a
  // pair of silver sponsors interleaved with their videos via the
  // sponsor_video_sequence template. Auto-split-by-order via
  // ChapterDesignation.order (2 sponsors per slide, 3 slides total).
  // maxPerSlide=2 enforces the "two per slot" invariant.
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
  // ── C17: Individual Silver Sponsor roles A-F ──────────────────────
  // Replaces the slot-based Silver Sponsor 2 and 3 pattern with 6 independent
  // roles, one per sponsor. Each maps to its own presenter_card name-card slide.
  // maxPerSlide=1 enforces one sponsor per slide.
  // Silver Sponsor 2 and 3 are deprecated (isActive=false) in migration
  // 20260504_silver_sponsor_six_roles; admin reassigns via /designations.
  // The paired video slides (slide_07a_silver_sponsor_a_video through
  // slide_07f_silver_sponsor_f_video) are STATIC and VP-uploaded — they do
  // NOT have role slide mappings here.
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
  // ── C19: Fastest Finger First — interleaves between R&T slides ────────────
  // Each assigned member gets their own single_person slide inserted between
  // referrals_testimonials cards using the same evenly-spaced interleave
  // formula as C18 power slots. MEMBER_NAME displayMode: name + photo only,
  // no role subtitle under the name.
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
  // ── R11 M35 (2026-05-07): Champions of the Month → DESIGNATION ────────
  // Replaces the legacy STATIC `champion` template (chevron banner +
  // single hard-coded member) with auto-switching `champions_auto`
  // template that branches by member count: 1 → sponsor_card-style;
  // 2-6 → grid (2x1, 3x1, 2x2, 3x2). VP self-services assignment via
  // /designations. maxPerSlide=6 caps the visible grid; overflow splits
  // into at most 2 champions_auto pages (never a 3rd+).
  {
    name: "Champions of the Month",
    slug: "champions-of-the-month",
    allowMultiple: true,
    frequency: "MONTHLY",
    displayMode: "COMPANY_INFO",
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

/**
 * Select the DEFAULT_ROLES prefix to seed during self-serve signup.
 * @param {{ skipLtSetup: boolean, ltRoleCount: number }} options
 * @returns {DefaultRole[]}
 */
export function selectDefaultRolesForSignup({ skipLtSetup, ltRoleCount }) {
  if (skipLtSetup || ltRoleCount === 0) {
    return [];
  }
  const count = Math.min(ltRoleCount, DEFAULT_ROLES.length);
  return DEFAULT_ROLES.slice(0, count);
}

/**
 * Catalog entries the chapter does not already have (by slug). Used to
 * backfill missing defaults without overwriting existing RoleDefinitions.
 * @param {string[]} existingSlugs
 * @returns {DefaultRole[]}
 */
export function missingDefaultRoles(existingSlugs) {
  const have = new Set(existingSlugs);
  return DEFAULT_ROLES.filter((role) => !have.has(role.slug));
}
