"""
BNI Kronos Meeting — Master Slide Configuration
Defines all slides in the meeting deck with their template mapping and data fields.
Slides with "multi": True get a "+ Add Card" button — each card becomes its own slide.

Order matches PLAN.md Meeting Flow Order (1-93).
"""

MEETING_SLIDES = [
    # ══════════════════════════════════════════════════════════════
    # 1. Welcome Slide
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_01_welcome",
        "order": 1,
        "label": "Welcome Slide",
        "section": "Opening",
        "template": "welcome",
        "fields": [
            {"key": "date", "label": "Meeting Date", "type": "text", "placeholder": "3 - April - 2026"},
        ],
    },

    # 2. National Anthem
    {
        "id": "slide_02_national_anthem",
        "order": 2,
        "label": "National Anthem",
        "section": "Opening",
        "template": "video",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "National Anthem"},
            {"key": "video_path", "label": "Video File", "type": "video"},
        ],
    },

    # 3. Success Story (single person with photo left, name/category/company right)
    {
        "id": "slide_03_success_story",
        "order": 3,
        "label": "Success Story",
        "section": "Opening",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Success Story"},
            {"key": "name", "label": "Member Name", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 4. President Announcement
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_04_president_announcement_1",
        "order": 4,
        "label": "President Announcement",
        "section": "Announcements & Sponsors",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 5. Title Sponsor (single person, recurring — set once apply everywhere)
    {
        "id": "slide_05_title_sponsor",
        "order": 5,
        "label": "Title Sponsor",
        "section": "Announcements & Sponsors",
        "template": "single_person",
        "recurring_group": "title_sponsor",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Title Sponsor"},
            {"key": "name", "label": "Sponsor Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 5b. Title Sponsor Video (full-bleed video, optional)
    {
        "id": "slide_05b_title_sponsor_video",
        "order": 5.5,
        "label": "Title Sponsor Video",
        "section": "Announcements & Sponsors",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },

    # 6. Gold Sponsor (grid, max 8 per slide)
    {
        "id": "slide_06_gold_sponsor",
        "order": 6,
        "label": "Gold Sponsor",
        "section": "Announcements & Sponsors",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Gold Sponsor"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },

    # 7. Silver Sponsor 1 (DESIGNATION; renders 2 sponsors via sponsor_video_sequence)
    {
        "id": "slide_07_silver_sponsors",
        "order": 7,
        "label": "Silver Sponsor 1",
        "section": "Announcements & Sponsors",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsors"},
            # Per-sponsor video uploads keyed by memberId. The slide-manager
            # SponsorVideosField fetches the role's designations and renders
            # one upload row per assigned member. Saved as
            # config.sponsor_videos = { [memberId]: "/uploads/..." }.
            # The designation generator picks this up before falling back to
            # MemberProfile.productServiceVideo.
            {"key": "sponsor_videos", "label": "Sponsor Videos", "type": "sponsor_videos"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },

    # 7a–7f. Silver Sponsor A–F (C17: individual roles, one sponsor per slide)
    # Each renders a single sponsor name card via presenter_card.
    # DESIGNATION slides; template comes from RoleSlideMapping.templateKey.
    #
    # C28 (2026-05-04): The rendered slide title is collapsed to "Silver Sponsor"
    # (all 6 identical) so the deck reads as a series of equally-weighted sponsor
    # cards. The catalog `label` keeps the A/B/C/D/E/F suffix so the
    # /slide-manager and /designations admin UIs can still tell the slots apart.
    {
        "id": "slide_07a_silver_sponsor_a",
        "order": 7.1,
        "label": "Silver Sponsor A",
        "section": "Announcements & Sponsors",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
        ],
    },
    # 7a video. Silver Sponsor A Video (static; VP uploads directly)
    {
        "id": "slide_07a_silver_sponsor_a_video",
        "order": 7.15,
        "label": "Silver Sponsor A Video",
        "section": "Announcements & Sponsors",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },
    {
        "id": "slide_07b_silver_sponsor_b",
        "order": 7.2,
        "label": "Silver Sponsor B",
        "section": "Announcements & Sponsors",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
        ],
    },
    # 7b video. Silver Sponsor B Video (static; VP uploads directly)
    {
        "id": "slide_07b_silver_sponsor_b_video",
        "order": 7.25,
        "label": "Silver Sponsor B Video",
        "section": "Announcements & Sponsors",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },
    {
        "id": "slide_07c_silver_sponsor_c",
        "order": 7.3,
        "label": "Silver Sponsor C",
        "section": "Announcements & Sponsors",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
        ],
    },
    # 7c video. Silver Sponsor C Video (static; VP uploads directly)
    {
        "id": "slide_07c_silver_sponsor_c_video",
        "order": 7.35,
        "label": "Silver Sponsor C Video",
        "section": "Announcements & Sponsors",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },
    {
        "id": "slide_07d_silver_sponsor_d",
        "order": 7.4,
        "label": "Silver Sponsor D",
        "section": "Announcements & Sponsors",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
        ],
    },
    # 7d video. Silver Sponsor D Video (static; VP uploads directly)
    {
        "id": "slide_07d_silver_sponsor_d_video",
        "order": 7.45,
        "label": "Silver Sponsor D Video",
        "section": "Announcements & Sponsors",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },
    {
        "id": "slide_07e_silver_sponsor_e",
        "order": 7.5,
        "label": "Silver Sponsor E",
        "section": "Announcements & Sponsors",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
        ],
    },
    # 7e video. Silver Sponsor E Video (static; VP uploads directly)
    {
        "id": "slide_07e_silver_sponsor_e_video",
        "order": 7.55,
        "label": "Silver Sponsor E Video",
        "section": "Announcements & Sponsors",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },
    {
        "id": "slide_07f_silver_sponsor_f",
        "order": 7.6,
        "label": "Silver Sponsor F",
        "section": "Announcements & Sponsors",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
        ],
    },
    # 7f video. Silver Sponsor F Video (static; VP uploads directly)
    {
        "id": "slide_07f_silver_sponsor_f_video",
        "order": 7.65,
        "label": "Silver Sponsor F Video",
        "section": "Announcements & Sponsors",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },

    # 8. Chapter Partners (grid with roles, max 8 per slide)
    {
        "id": "slide_08_chapter_partners",
        "order": 8,
        "label": "Chapter Partners",
        "section": "Announcements & Sponsors",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Chapter Partners"},
            {"key": "people", "label": "Partners", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # 9. Visitor Gifting Partners (grid, max 8 per slide)
    {
        "id": "slide_09_visitor_gifting_partners",
        "order": 9,
        "label": "Visitor Gifting Partners",
        "section": "Announcements & Sponsors",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor Gifting Partners"},
            {"key": "people", "label": "Partners", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 10. President Announcement (recurring)
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_10_president_announcement_2",
        "order": 10,
        "label": "President Announcement",
        "section": "Leadership Team",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 11. Leadership Team (grid layout, italic title)
    {
        "id": "slide_11_leadership_team",
        "order": 11,
        "label": "Leadership Team",
        "section": "Leadership Team",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Leadership Team"},
            {"key": "italic_title", "label": "", "type": "hidden", "default": "true"},
            {"key": "people", "label": "Leadership Members", "type": "person_list", "count": 10,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # 12. Membership Committee
    # NOTE: field key changed from `rows`/committee_rows to `people`/person_list —
    # the `multi_person` template consumes `people`, and `committee_rows` was a
    # dead-end type (no UI or Python consumer). See Task D.
    {
        "id": "slide_12_membership_committee",
        "order": 12,
        "label": "Membership Committee",
        "section": "Leadership Team",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Membership Committee"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 5,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # 13. Leadership Team (again — recurring, same grid layout)
    {
        "id": "slide_13_leadership_team_2",
        "order": 13,
        "label": "Leadership Team",
        "section": "Leadership Team",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Leadership Team"},
            {"key": "italic_title", "label": "", "type": "hidden", "default": "true"},
            {"key": "people", "label": "Leadership Members", "type": "person_list", "count": 10,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # 14. Visitor Host Team — Lead (grid layout, italic title)
    {
        "id": "slide_14_visitor_host_lead",
        "order": 14,
        "label": "Visitor Host Team — Lead",
        "section": "Leadership Team",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor Host Team"},
            {"key": "italic_title", "label": "", "type": "hidden", "default": "true"},
            {"key": "people", "label": "Lead Members", "type": "person_list", "count": 4,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # 15. Visitor Host Team — Members (grid layout)
    {
        "id": "slide_15_visitor_host_members",
        "order": 15,
        "label": "Visitor Host Team — Members",
        "section": "Leadership Team",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor Host Team"},
            {"key": "people", "label": "Team Members", "type": "person_list", "count": 7,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 16. President Announcement (recurring)
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_16_president_announcement_3",
        "order": 16,
        "label": "President Announcement",
        "section": "Extended LT",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 17. Extended LT (title is BLACK per PLAN.md)
    {
        "id": "slide_17_extended_lt",
        "order": 17,
        "label": "Extended LT",
        "section": "Extended LT",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Extended LT"},
            {"key": "title_color", "label": "", "type": "hidden", "default": "black"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # 17b. Notable Networker (designation-driven, single or multi member)
    {
        "id": "slide_17b_notable_networker",
        "order": 17.5,
        "label": "Notable Networker",
        "section": "Extended LT",
        "template": "single_person",
        "recurring_group": "notable_networker",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Notable Networker"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "subtitle", "label": "Role", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 17c. Please Keep Phones on Silent (static image card — user-uploaded)
    {
        "id": "slide_17c_phones_on_silent",
        "order": 17.6,
        "label": "Please Keep Phones on Silent",
        "section": "Extended LT",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "hidden", "default": ""},
            {"key": "full_slide", "label": "", "type": "hidden", "default": "true"},
            {"key": "image", "label": "Image", "type": "photo"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 18-21. Clubs & Recognition
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_18_silver_club",
        "order": 18,
        "label": "Silver Club Members",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Club Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_18b_gold_club",
        "order": 18.1,
        "label": "Gold Club Members",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Gold Club Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_19_vilfredo_club",
        "order": 19,
        "label": "Vilfredo Club Members",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vilfredo Club Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_20_double_diamond_club",
        "order": 20,
        "label": "Double Diamond Club Members",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Double Diamond Club Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_20a_triple_diamond_club",
        "order": 20.1,
        "label": "Triple Diamond Club Members (18-23 lifetime sponsors)",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Triple Diamond Club"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_20b_four_diamonds_club",
        "order": 20.2,
        "label": "Four Diamonds Club Members (24+ lifetime sponsors)",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Four Diamonds Club"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_21_green_smiley",
        "order": 21,
        "label": "Green Smiley Members",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Green Smiley Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_21b_5_consecutive_months",
        "order": 64.5,
        "label": "5 Consecutive Green Months",
        "section": "Clubs & Recognition",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "5 Consecutive Months"},
            {"key": "value", "label": "Count", "type": "text", "default": "100"},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    # 21c. One Plus (designation — to be consolidated with Notable Networker as "Achievements" in Part B)
    {
        "id": "slide_21c_one_plus",
        "order": 21.7,
        "label": "One Plus",
        "section": "Clubs & Recognition",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "One Plus"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 22-23. Mentors
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_22_mentor_coordinator",
        "order": 22,
        "label": "Mentor Coordinator",
        "section": "Mentors",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Mentor Coordinator"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },
    {
        "id": "slide_23_mentors",
        "order": 23,
        "label": "Mentors",
        "section": "Mentors",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Mentors"},
            {"key": "people", "label": "Mentors", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 24-26. Sponsor Break
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_24_president_announcement_4",
        "order": 24,
        "label": "President Announcement",
        "section": "Sponsor Break",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_25_title_sponsor_2",
        "order": 8.5,
        "label": "Title Sponsor",
        "section": "Sponsor Break",
        "template": "single_person",
        "recurring_group": "title_sponsor",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Title Sponsor"},
            {"key": "name", "label": "Sponsor Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 26. Video Slide (no title — full-screen video per PLAN.md)
    {
        "id": "slide_26_video",
        "order": 26,
        "label": "Video Slide",
        "section": "Sponsor Break",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video File", "type": "video"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 27-35. Stats & Education
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_27_president_announcement_5",
        "order": 27,
        "label": "President Announcement",
        "section": "Stats & Education",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_28_global_stats",
        "order": 28,
        "label": "Global Stats - Last 12 Months",
        "section": "Stats & Education",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Global Stats \u2014 Last 12 Months"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 5,
             "stat_fields": ["value", "label", "icon"],
             "defaults": [
                 {"value": "11,718", "label": "Chapters", "icon": "chapters"},
                 {"value": "76", "label": "Countries", "icon": "countries"},
                 {"value": "3,56,436", "label": "Members", "icon": "members"},
                 {"value": "17.7 Million", "label": "Referrals", "icon": "referrals_gray"},
                 {"value": "27 Billion", "label": "Business", "icon": "business_gray"},
             ]},
        ],
    },
    {
        "id": "slide_29_india_stats",
        "order": 29,
        "label": "India Stats - Last 12 Months",
        "section": "Stats & Education",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "India Stats \u2014 Last 12 Months"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 5,
             "stat_fields": ["value", "label", "icon"],
             "defaults": [
                 {"value": "1,487", "label": "Chapters", "icon": "chapters"},
                 {"value": "142", "label": "Cities", "icon": "cities"},
                 {"value": "72,364", "label": "Indian Members", "icon": "members"},
                 {"value": "3,83,305", "label": "Referrals", "icon": "referrals"},
                 {"value": "\u20b95,371 cr.", "label": "Business", "icon": "business"},
             ]},
        ],
    },
    {
        "id": "slide_30_avg_value_seat",
        "order": 30,
        "label": "Average Value of a Seat",
        "section": "Stats & Education",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Average Value of a Seat"},
            {"key": "value", "label": "Amount", "type": "text", "default": "₹ 75,32,000/-"},
            {"key": "label", "label": "Label", "type": "text", "default": "Per Annum"},
        ],
    },
    {
        "id": "slide_31_ahmedabad_stats",
        "order": 31,
        "label": "Ahmedabad Region Stats",
        "section": "Stats & Education",
        "template": "person_stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Ahmedabad Region Stats (Till Date)"},
            {"key": "photo", "label": "Photo", "type": "photo", "default": "static/assets/ahmedabad_ed.jpg"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 4,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_32_purpose_overview",
        "order": 32,
        "label": "Purpose & Overview",
        "section": "Stats & Education",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Purpose & Overview"},
            {"key": "title_color", "label": "", "type": "hidden", "default": "black"},
            {"key": "image", "label": "Image", "type": "photo"},
        ],
    },
    {
        "id": "slide_33_core_values",
        "order": 33,
        "label": "Our Core Values",
        "section": "Stats & Education",
        "template": "core_values",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Our Core Values"},
        ],
    },

    # 34. Education Slot — multi-asset slide; dispatches to video/image/pptx renderers.
    # Render rules: video → full-bleed (National Anthem); image → constrained
    # (NOT full-bleed); pptx → external pptx merge. Skips if no asset uploaded.
    {
        "id": "slide_34_education_slot",
        "order": 34,
        "label": "Education Slot",
        "section": "Stats & Education",
        "template": "education_slot",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Education Slot"},
            {"key": "video_path", "label": "Video File (optional)", "type": "video"},
            {"key": "image", "label": "Image (optional)", "type": "photo"},
            {"key": "pptx_path", "label": "PowerPoint File (optional)", "type": "pptx"},
        ],
    },

    # 35. Networking Education (italic title per PLAN.md)
    {
        "id": "slide_35_networking_education",
        "order": 35,
        "label": "Networking Education",
        "section": "Stats & Education",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Networking Education"},
            {"key": "italic_title", "label": "", "type": "hidden", "default": "true"},
            {"key": "name", "label": "Speaker Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 35b. Networking Education Slides (external .pptx merge)
    {
        "id": "slide_35b_networking_education_slides",
        "order": 35.05,
        "label": "Networking Education Slides",
        "section": "Stats & Education",
        "template": "external_pptx",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Networking Education Slides"},
            {"key": "pptx_path", "label": "PowerPoint File", "type": "pptx"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 36-37. Champions
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_36_president_announcement_6",
        "order": 36,
        "label": "President Announcement",
        "section": "Champions",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_37_champions",
        "order": 44.5,
        "label": "Champions of the Month",
        "section": "Champions",
        "template": "champion",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Champion of the Month"},
            {"key": "name", "label": "Champion Name", "type": "text"},
            {"key": "achievement", "label": "Achievement (e.g. Most Referrals)", "type": "text"},
            {"key": "value", "label": "Value / Number", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 38-44. Gold Sponsor, Induction, Ethics
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_38_president_announcement_7",
        "order": 38,
        "label": "President Announcement",
        "section": "Closing",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_39_gold_sponsor_2",
        "order": 35.5,
        "label": "Gold Sponsor",
        "section": "Closing",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Gold Sponsor"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },
    {
        "id": "slide_40_gold_sponsor_video",
        "order": 35.6,
        "label": "Gold Sponsor Video",
        "section": "Closing",
        "template": "video",
        "fields": [
            {"key": "video_path", "label": "Video", "type": "video"},
        ],
    },
    {
        "id": "slide_41_president_announcement_8",
        "order": 41,
        "label": "President Announcement",
        "section": "Closing",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 42. New Induction (title slide)
    {
        "id": "slide_42_new_induction_title",
        "order": 42,
        "label": "New Induction",
        "section": "Closing",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "New Induction"},
        ],
    },

    # 43. New Induction Member (no title per PLAN.md)
    {
        "id": "slide_43_new_induction_member",
        "order": 43,
        "label": "New Induction Member",
        "section": "Closing",
        "template": "single_person",
        "multi": True,
        "fields": [
            {"key": "no_title", "label": "", "type": "hidden", "default": "true"},
            {"key": "name", "label": "New Member Name", "type": "text"},
            {"key": "subtitle", "label": "Category / Company", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 44. BNI Code of Ethics
    {
        "id": "slide_44_code_of_ethics",
        "order": 44,
        "label": "BNI Code of Ethics",
        "section": "Closing",
        "template": "ethics",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "BNI Code of Ethics"},
            {"key": "items", "label": "Ethics Items (one per line)", "type": "textarea"},
            {"key": "footnote", "label": "Footnote", "type": "text"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 45-47. Weekly Presentation
    # ══════════════════════════════════════════════════════════════

    # 45. Weekly Presentation (title slide)
    {
        "id": "slide_45_weekly_presentation_title",
        "order": 45,
        "label": "Weekly Presentation",
        "section": "Weekly Presentation",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "WEEKLY PRESENTATION"},
        ],
    },

    # 46. Weekly Presentation Member Slides (ordered by seating arrangement, 30s countdown)
    {
        "id": "slide_46_weekly_presentation",
        "order": 46,
        "label": "Weekly Presentation Member Slides",
        "section": "Weekly Presentation",
        "template": "weekly_presentation",
        "multi": True,
        "fields": [
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "business_type", "label": "Business Type", "type": "text"},
            {"key": "company", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "company_logo", "label": "Company Logo", "type": "photo"},
            {"key": "video_path", "label": "Video (optional)", "type": "video"},
            {"key": "timer", "label": "Timer (seconds)", "type": "number", "default": "30"},
            {"key": "next_presenter", "label": "Next Presenter Name", "type": "text"},
        ],
    },

    # 46a. Power Slot Media — interleaved between weekly_presentation slides.
    # Config holds the media list: { "power_slots": [{ "order", "title", "media_path", "media_type" }] }
    # multi=True because the generator splices N power_slot cards into the weekly _cards array.
    {
        "id": "slide_46a_power_slots",
        "order": 46.5,
        "label": "Power Slot Media",
        "section": "Weekly Presentation",
        "template": "power_slot",
        "multi": True,
        "fields": [
            {"key": "power_slots", "label": "Power Slots", "type": "power_slots"},
        ],
    },

    # 47. Did We Skip Anyone (two-part: black title + red subtitle per PLAN.md)
    {
        "id": "slide_47_did_we_skip",
        "order": 47,
        "label": "Did We Skip Anyone?",
        "section": "Weekly Presentation",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Members Weekly Presentation"},
            {"key": "title_color", "label": "", "type": "hidden", "default": "black"},
            {"key": "subtitle", "label": "Subtitle", "type": "text", "default": "Did We Skip Anyone"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 48-51. Post-Weekly (Visitors)
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_48_president_announcement_9",
        "order": 48,
        "label": "President Announcement",
        "section": "Post-Weekly",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 49. Silver Sponsor 2 (DESIGNATION; renders 2 sponsors via sponsor_video_sequence)
    {
        "id": "slide_49_silver_sponsor_announce",
        "order": 49,
        "label": "Silver Sponsor 2",
        "section": "Post-Weekly",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsors"},
            {"key": "sponsor_videos", "label": "Sponsor Videos", "type": "sponsor_videos"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },
    # 49b. Silver Sponsor 3 (DESIGNATION; sponsor_video_sequence). Template
    # is intentionally omitted: DESIGNATION slides derive template from
    # RoleSlideMapping.templateKey, not the meeting_config catalog.
    {
        "id": "slide_49b_silver_sponsor_video",
        "order": 49.1,
        "label": "Silver Sponsor 3",
        "section": "Post-Weekly",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsors"},
            {"key": "sponsor_videos", "label": "Sponsor Videos", "type": "sponsor_videos"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },

    # 50. Visitor Introductions (title BLACK per PLAN.md)
    {
        "id": "slide_50_visitor_introductions",
        "order": 50,
        "label": "Visitor Introductions",
        "section": "Post-Weekly",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor Introductions"},
            {"key": "title_color", "label": "", "type": "hidden", "default": "black"},
            {"key": "image", "label": "Image", "type": "photo"},
        ],
    },

    # 51. Welcome Visitors
    {
        "id": "slide_51_welcome_visitors",
        "order": 51,
        "label": "Welcome Visitors",
        "section": "Post-Weekly",
        "template": "visitor_welcome",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Welcome Visitors"},
            {"key": "visitors", "label": "Visitors", "type": "visitor_list", "count": 10,
             "visitor_fields": ["visitor_name", "invited_by"]},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 52-59. Vice President's Report
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_52_vp_report_title",
        "order": 52,
        "label": "Vice President's Report",
        "section": "VP Report",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vice President's Report"},
        ],
    },
    {
        "id": "slide_53_referral_stats",
        "order": 53,
        "label": "VP Report — Total Referral Passed Till Date",
        "section": "VP Report",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Referral Passed Till Date"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_54_tyfcb_stats",
        "order": 54,
        "label": "VP Report — Total Business Done",
        "section": "VP Report",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Business Done (TYFCB)"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_55_avg_value_referral",
        "order": 55,
        "label": "VP Report — Average Value of one Referral",
        "section": "VP Report",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Average Value of one Referral"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_56_avg_3month_referrals",
        "order": 56,
        "label": "VP Report — Average 3 Months Referrals",
        "section": "VP Report",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Average 3 Months Referrals"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_57_total_visitors",
        "order": 57,
        "label": "VP Report — Total Visitors Till Date",
        "section": "VP Report",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Visitors Till Date"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_58_referral_last_month",
        "order": 58,
        "label": "VP Report — Referral Passed Last Month",
        "section": "VP Report",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Referral Passed Last Month"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_59_top5_vacant",
        "order": 59,
        "label": "Top 5 Vacant Categories",
        "section": "VP Report",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Top 5 Vacant Categories"},
            {"key": "content", "label": "Categories (one per line)", "type": "textarea"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 60-63. Secretary Treasurer’s Report, Speaker Rotation, Feature Presentation, Launch Pad
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_60_st_report",
        "order": 60,
        "label": "Secretary Treasurer’s Report",
        "section": "ST Report",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Secretary Treasurer’s Report"},
        ],
    },
    {
        "id": "slide_61_speaker_rotation",
        "order": 61,
        "label": "Speaker Rotation",
        "section": "Speaker Rotation",
        "template": "speaker_rotation",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Speaker Rotation"},
            {"key": "slot_list", "label": "Rotation Slots (4 weeks)", "type": "slot_list", "count": 4,
             "slot_fields": ["date", "names"],
             "slot_field_types": {"date": "date", "names": "text"}},
            {"key": "launchpad", "label": "Launchpad By", "type": "text"},
        ],
    },

    # 62. Feature Presentation (title + image per PLAN.md)
    {
        "id": "slide_62_feature_presentor_1",
        "order": 62,
        "label": "Feature Presentation 1",
        "section": "Speaker Rotation",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Feature Presentation"},
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_62b_presentation_1",
        "order": 62.1,
        "label": "Presentation 1",
        "section": "Speaker Rotation",
        "template": "external_pptx",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Presentation"},
            {"key": "pptx_path", "label": "Presentation File (.pptx)", "type": "pptx"},
        ],
    },
    {
        "id": "slide_62c_feature_presentor_2",
        "order": 62.2,
        "label": "Feature Presentation 2",
        "section": "Speaker Rotation",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Feature Presentation"},
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_62d_presentation_2",
        "order": 62.3,
        "label": "Presentation 2",
        "section": "Speaker Rotation",
        "template": "external_pptx",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Presentation"},
            {"key": "pptx_path", "label": "Presentation File (.pptx)", "type": "pptx"},
        ],
    },

    # 63. Launch Pad (BLACK title, image per PLAN.md)
    {
        "id": "slide_63_launchpad",
        "order": 63,
        "label": "Launch Pad",
        "section": "Speaker Rotation",
        "template": "presenter_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Launch Pad"},
            {"key": "title_color", "label": "", "type": "hidden", "default": "black"},
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "category", "label": "Category", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_63b_launchpad_presentation",
        "order": 63.1,
        "label": "Launch Pad Presentation",
        "section": "Speaker Rotation",
        "template": "external_pptx",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Launch Pad Presentation"},
            {"key": "pptx_path", "label": "Presentation File (.pptx)", "type": "pptx"},
        ],
    },

    # 63.5 / 63.6 — DESIGNATION announcement slides (added 2026-04-27, C9).
    # Section is "Announcements" so they group with the other announcement
    # slides in the manager UI even though they sit at 63.5/63.6 in the deck.
    {
        "id": "slide_63c_announcement",
        "order": 63.5,
        "label": "Announcement",
        "section": "Announcements",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Announcement"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },
    {
        "id": "slide_63d_go_green_announcement",
        "order": 63.6,
        "label": "Go Green Announcement",
        "section": "Announcements",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Go Green Announcement"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 64-66. Referrals & Testimonials
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_64_president_announcement_10",
        "order": 64,
        "label": "President Announcement",
        "section": "Referrals & Testimonials",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 65. Referrals & Testimonials — "I Have" (static)
    {
        "id": "slide_65_i_have",
        "order": 65,
        "label": "Referrals & Testimonials — I Have",
        "section": "Referrals & Testimonials",
        "template": "i_have",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "I have:"},
        ],
    },

    # 66. Referrals & Testimonials Member Slides (seating arrangement, 15s countdown)
    {
        "id": "slide_66_referrals_testimonials",
        "order": 66,
        "label": "Referrals & Testimonials",
        "section": "Referrals & Testimonials",
        "template": "referrals_testimonials",
        "multi": True,
        "fields": [
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "business_type", "label": "Business Type", "type": "text"},
            {"key": "company", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "video_path", "label": "Video (optional)", "type": "video"},
            {"key": "timer", "label": "Timer (seconds)", "type": "number", "default": "15"},
            {"key": "next_presenter", "label": "Next Presenter Name", "type": "text"},
            {"key": "referrals", "label": "Referrals (this week)", "type": "text"},
            {"key": "one_to_ones", "label": "1-2-1s (this week)", "type": "text"},
            {"key": "ceus", "label": "CEUs (this week)", "type": "text"},
        ],
    },

    # 60a. Fastest Finger First (C19) — DESIGNATION slide; single_person per member.
    # Interleaved between R&T cards by the generator, not a standalone slide.
    {
        "id": "slide_60a_fastest_finger_first",
        "order": 60.5,
        "label": "Fastest Finger First",
        "section": "Referrals & Testimonials",
        "template": "single_person",
        "multi": False,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Fastest Finger First"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 66.1. Power Slots (evenly distributed among R&T slides)
    {
        "id": "slide_66b_power_slot",
        "order": 66.1,
        "label": "Power Slot",
        "section": "Referrals & Testimonials",
        "template": "multi_person",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Power Slot"},
            {"key": "people", "label": "Presenters", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
            {"key": "next_presenter", "label": "Next Presenter", "type": "text"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 67-69. VP/President Announcements, Visitors
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_67_vp_announcement",
        "order": 67,
        "label": "VP Announcement",
        "section": "Reports & Closing",
        "template": "single_person",
        "recurring_group": "vp",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vice President Announcement"},
            {"key": "name", "label": "VP Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_68_president_announcement_11",
        "order": 68,
        "label": "President Announcement",
        "section": "Reports & Closing",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # 69. Welcome Visitors (reused)
    {
        "id": "slide_69_welcome_visitors_2",
        "order": 69,
        "label": "Welcome Visitors",
        "section": "Reports & Closing",
        "template": "visitor_welcome",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Welcome Visitors"},
            {"key": "visitors", "label": "Visitors", "type": "visitor_list", "count": 10,
             "visitor_fields": ["visitor_name", "invited_by"]},
        ],
    },

    # 69.1. Visitor's Experience Sharing
    {
        "id": "slide_69b_visitor_experience",
        "order": 69.1,
        "label": "Visitor's Experience Sharing",
        "section": "Reports & Closing",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor's Experience Sharing"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 70-74. Secretary Treasurer’s Report Details
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_70_st_report_2",
        "order": 70,
        "label": "Secretary Treasurer’s Report",
        "section": "ST Report Details",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Secretary Treasurer’s Report"},
        ],
    },
    {
        "id": "slide_71_st_renewals",
        "order": 71,
        "label": "Upcoming Renewals",
        "section": "ST Report Details",
        "template": "renewal_columns",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Secretary Treasurer’s Report"},
            {"key": "subtitle", "label": "Subtitle", "type": "text", "default": "Upcoming Renewals:"},
            {"key": "col1_header", "label": "Column 1 Header", "type": "text", "default": "Members who Renewed"},
            {"key": "col1_names", "label": "Column 1 Names (one per line)", "type": "textarea"},
            {"key": "col2_header", "label": "Column 2 Header", "type": "text", "placeholder": "Renewal for April"},
            {"key": "col2_names", "label": "Column 2 Names (one per line)", "type": "textarea"},
            {"key": "col3_header", "label": "Column 3 Header", "type": "text", "placeholder": "Renewal for May"},
            {"key": "col3_names", "label": "Column 3 Names (one per line)", "type": "textarea"},
        ],
    },
    {
        "id": "slide_72_total_annual_investment",
        "order": 72,
        "label": "Total Annual Investment",
        "section": "ST Report Details",
        "template": "investment_card",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "TOTAL ANNUAL INVESTMENT"},
            {"key": "left_header", "label": "Left Card Header", "type": "text", "default": "For New Members"},
            {"key": "left_items", "label": "Left Card Items (one per line)", "type": "textarea",
             "placeholder": "Annual Membership Fees: INR 25,000\nAnnual Experience Fees: INR 35,000\nTotal: INR 60,000 + GST"},
            {"key": "right_header", "label": "Right Card Header", "type": "text", "default": "For Renewing Members"},
            {"key": "right_items", "label": "Right Card Items (one per line)", "type": "textarea",
             "placeholder": "Annual Membership Fees: INR 20,000\nAnnual Experience Fees: INR 30,000\nTotal: INR 50,000 + GST"},
        ],
    },
    {
        "id": "slide_73_inclusions",
        "order": 73,
        "label": "Inclusions in Experience Fees",
        "section": "ST Report Details",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Inclusions in Experience Fees"},
            {"key": "content", "label": "Content (one per line)", "type": "textarea"},
        ],
    },
    {
        "id": "slide_74_total_monthly_investment",
        "order": 74,
        "label": "Total Monthly Investment",
        "section": "ST Report Details",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Monthly Investment"},
            {"key": "value", "label": "Amount (INR)", "type": "text", "placeholder": "INR 5,000"},
            {"key": "label", "label": "Label", "type": "text", "default": "+GST per Month"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 75-81. Announcements (Training, Events, Symposium)
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_75_president_announcement_12",
        "order": 75,
        "label": "President Announcement",
        "section": "Announcements",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    # 3a. Birthday Announcement (C20) — RULES_BASED, multi_person grid.
    # Positioned between president_announcement (75) and training_announcement (76).
    # Generator builds birthday cards for the upcoming meeting window; slide
    # is omitted entirely when no birthdays fall in the window.
    {
        "id": "slide_03a_birthdays",
        "order": 75.5,
        "label": "Birthday Announcement",
        "section": "Announcements",
        "template": "multi_person",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Birthday Announcement"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    {
        "id": "slide_76_training_announcement",
        "order": 76,
        "label": "Training Announcement",
        "section": "Announcements",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Training Announcement"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },
    {
        "id": "slide_77_training_event_detail",
        "order": 77,
        "label": "Training Event Detail",
        "section": "Announcements",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Training Event Detail"},
            {"key": "image", "label": "Event Image", "type": "photo"},
            {"key": "full_slide", "label": "", "type": "hidden", "default": "true"},
        ],
    },
    {
        "id": "slide_78_event_announcement",
        "order": 78,
        "label": "Event Announcement",
        "section": "Announcements",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Event Announcement"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },
    {
        "id": "slide_79_event_detail",
        "order": 79,
        "label": "Event Detail",
        "section": "Announcements",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Event Detail"},
            {"key": "image", "label": "Event Image", "type": "photo"},
        ],
    },
    {
        "id": "slide_80_symposium_announcement",
        "order": 80,
        "label": "Symposium Announcement",
        "section": "Announcements",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Symposium Announcement"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },

    # 80b. Symposium Announcement Slides (external .pptx merge)
    {
        "id": "slide_80b_symposium_announcement_slides",
        "order": 80.5,
        "label": "Symposium Announcement Slides",
        "section": "Announcements",
        "template": "external_pptx",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Symposium Announcement"},
            {"key": "pptx_path", "label": "PowerPoint File", "type": "pptx"},
        ],
    },
    # 80c. Powerteam Announcement (DESIGNATION-driven, mirrors slide_80 shape)
    {
        "id": "slide_80c_powerteam_announcement",
        "order": 80.7,
        "label": "Powerteam Announcement",
        "section": "Announcements",
        "template": "multi_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Powerteam Announcement"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 8,
             "person_fields": ["name", "photo"]},
        ],
    },
    {
        "id": "slide_81_st_announcement",
        "order": 81,
        "label": "Secretary Treasurer Announcement",
        "section": "Announcements",
        "template": "single_person",
        "recurring_group": "st",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Secretary Treasurer Announcement"},
            {"key": "name", "label": "Secretary Treasurer Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 82-87. VP Report (Weekly Stats)
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_82_vp_report_2",
        "order": 82,
        "label": "Vice President's Report",
        "section": "Weekly Stats",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vice President's Report"},
        ],
    },
    {
        "id": "slide_83_121_this_week",
        "order": 83,
        "label": "Total 1-2-1s This Week",
        "section": "Weekly Stats",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Number of 1-2-1 This Week"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_84_referrals_this_week",
        "order": 84,
        "label": "Total Referrals This Week",
        "section": "Weekly Stats",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Number of Referrals This Week"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_85_tyfcb_this_week",
        "order": 85,
        "label": "Total TYFCB This Week",
        "section": "Weekly Stats",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Number of TYFCB This Week"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_86_visitors_this_week",
        "order": 86,
        "label": "Total Visitors This Week",
        "section": "Weekly Stats",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Number of Visitors This Week"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },
    {
        "id": "slide_87_membership_this_week",
        "order": 87,
        "label": "Membership Added This Week",
        "section": "Weekly Stats",
        "template": "big_value",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Membership Added This Week"},
            {"key": "value", "label": "Value", "type": "text", "default": ""},
            {"key": "label", "label": "Label", "type": "text", "default": ""},
        ],
    },

    # ══════════════════════════════════════════════════════════════
    # 88-93. Final Closing
    # ══════════════════════════════════════════════════════════════
    {
        "id": "slide_88_door_prizes",
        "order": 88,
        "label": "Door Prizes",
        "section": "Final Closing",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Door Prizes"},
            {"key": "title_color", "label": "", "type": "hidden", "default": "black"},
            {"key": "image", "label": "Image", "type": "photo"},
        ],
    },
    {
        "id": "slide_89_dress_to_impress",
        "order": 89,
        "label": "Dress to Impress",
        "section": "Final Closing",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Dress to Impress"},
            {"key": "image", "label": "Image", "type": "photo"},
        ],
    },
    {
        "id": "slide_90_golden_mic",
        "order": 90,
        "label": "Golden Mic",
        "section": "Final Closing",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Golden Mic"},
            {"key": "image", "label": "Image", "type": "photo"},
        ],
    },
    {
        "id": "slide_91_president_announcement_13",
        "order": 91,
        "label": "President Announcement",
        "section": "Final Closing",
        "template": "single_person",
        "recurring_group": "president",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_92_positive_quote",
        "order": 92,
        "label": "Positive Quote",
        "section": "Final Closing",
        "template": "quote",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Positive Quote"},
            {"key": "content", "label": "Quote", "type": "textarea"},
        ],
    },
    {
        "id": "slide_93_thank_you",
        "order": 93,
        "label": "Thank You",
        "section": "Final Closing",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Thank You"},
        ],
    },
    # 99. Blank Template — clone source. Empty canvas with theme bg + Layout 11
    # chrome. Disabled by default (it's not meant to render in the deck);
    # admins clone it and customize the copy.
    {
        "id": "slide_99_blank_template",
        "order": 99,
        "label": "Blank Template (clone to start)",
        "section": "Templates",
        "template": "blank",
        "fields": [],
    },
]
