"""
BNI Kronos Meeting — Master Slide Configuration
Defines all slides in the meeting deck with their template mapping and data fields.
Slides with "multi": True get a "+ Add Card" button — each card becomes its own slide.
"""

MEETING_SLIDES = [
    # ── Opening ──────────────────────────────────────────────────
    {
        "id": "slide_01_welcome",
        "order": 1,
        "label": "Welcome Slide",
        "section": "Opening",
        "template": "welcome",
        "fields": [
            {"key": "date", "label": "Meeting Date", "type": "text", "placeholder": "3- April - 2026"},
        ],
    },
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
    {
        "id": "slide_03_success_story",
        "order": 3,
        "label": "Success Story",
        "section": "Opening",
        "template": "single_person",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Success Story"},
            {"key": "name", "label": "Person Name", "type": "text"},
            {"key": "subtitle", "label": "Story Headline", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # ── Announcements & Sponsors ─────────────────────────────────
    {
        "id": "slide_04_president_announcement_1",
        "order": 4,
        "label": "President Announcement",
        "section": "Announcements & Sponsors",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_05_title_sponsor",
        "order": 5,
        "label": "Title Sponsor",
        "section": "Announcements & Sponsors",
        "template": "sponsor",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Title Sponsor"},
            {"key": "sponsor_name", "label": "Sponsor Name", "type": "text"},
            {"key": "company_name", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Sponsor Photo", "type": "photo"},
            {"key": "logo", "label": "Company Logo", "type": "photo"},
        ],
    },
    {
        "id": "slide_06_gold_sponsor",
        "order": 6,
        "label": "Gold Sponsor",
        "section": "Announcements & Sponsors",
        "template": "sponsor",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Gold Sponsor"},
            {"key": "sponsor_name", "label": "Sponsor Name", "type": "text"},
            {"key": "company_name", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Sponsor Photo", "type": "photo"},
            {"key": "logo", "label": "Company Logo", "type": "photo"},
        ],
    },
    {
        "id": "slide_07_silver_sponsors",
        "order": 7,
        "label": "Silver Sponsors",
        "section": "Announcements & Sponsors",
        "template": "sponsor",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor"},
            {"key": "sponsor_name", "label": "Sponsor Name", "type": "text"},
            {"key": "company_name", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Sponsor Photo", "type": "photo"},
            {"key": "logo", "label": "Company Logo", "type": "photo"},
        ],
    },
    {
        "id": "slide_08_chapter_partners",
        "order": 8,
        "label": "Chapter Partners",
        "section": "Announcements & Sponsors",
        "template": "three_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Chapter Partners"},
            {"key": "people", "label": "Partners", "type": "person_list", "count": 3,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_09_visitor_gifting_partners",
        "order": 9,
        "label": "Visitor Gifting Partners",
        "section": "Announcements & Sponsors",
        "template": "four_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor Gifting Partners"},
            {"key": "people", "label": "Partners", "type": "person_list", "count": 4,
             "person_fields": ["name", "photo"]},
        ],
    },

    # ── Leadership Team ──────────────────────────────────────────
    {
        "id": "slide_10_president_announcement_2",
        "order": 10,
        "label": "President Announcement",
        "section": "Leadership Team",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_11_welcome_visitors",
        "order": 11,
        "label": "Welcome Visitors",
        "section": "Leadership Team",
        "template": "visitor_welcome",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Welcome Visitors"},
            {"key": "visitors", "label": "Visitors", "type": "visitor_list", "count": 10,
             "visitor_fields": ["visitor_name", "invited_by"]},
        ],
    },
    {
        "id": "slide_12_president",
        "order": 12,
        "label": "President",
        "section": "Leadership Team",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_13_vice_president",
        "order": 13,
        "label": "Vice President",
        "section": "Leadership Team",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vice President"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_14_membership_committee",
        "order": 14,
        "label": "Membership Committee",
        "section": "Leadership Team",
        "template": "committee",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Membership Committee"},
            {"key": "rows", "label": "Committee Rows", "type": "committee_rows",
             "row_counts": [3, 2], "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_15_membership_committee_2",
        "order": 15,
        "label": "Membership Committee - 2",
        "section": "Leadership Team",
        "template": "committee",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Membership Committee - 2"},
            {"key": "rows", "label": "Committee Rows", "type": "committee_rows",
             "row_counts": [3, 2], "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_16_secretary_treasurer",
        "order": 16,
        "label": "Secretary Treasurer (ST)",
        "section": "Leadership Team",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Secretary Treasurer"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_17_lvh",
        "order": 17,
        "label": "LVH",
        "section": "Leadership Team",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "LVH"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_18_visitor_host_team",
        "order": 18,
        "label": "Visitor Host Team",
        "section": "Leadership Team",
        "template": "grid",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor Host Team"},
            {"key": "people", "label": "Team Members", "type": "person_list", "count": 7,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # ── Extended LT ──────────────────────────────────────────────
    {
        "id": "slide_19_president_announcement_3",
        "order": 19,
        "label": "President Announcement",
        "section": "Extended LT",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_20_extended_lt",
        "order": 20,
        "label": "Extended LT",
        "section": "Extended LT",
        "template": "grid",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Extended LT"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 10,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # ── Clubs & Recognition ──────────────────────────────────────
    {
        "id": "slide_23_silver_club",
        "order": 21,
        "label": "Silver Club Members",
        "section": "Clubs & Recognition",
        "template": "grid",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Club Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 10,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_24_vilfredo_club",
        "order": 22,
        "label": "Vilfredo Club Members",
        "section": "Clubs & Recognition",
        "template": "grid",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vilfredo Club Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 10,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_25_double_diamond_club",
        "order": 23,
        "label": "Double Diamond Club Members",
        "section": "Clubs & Recognition",
        "template": "grid",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Double Diamond Club Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 10,
             "person_fields": ["name", "role", "photo"]},
        ],
    },
    {
        "id": "slide_26_green_smiley",
        "order": 24,
        "label": "Green Smiley Members",
        "section": "Clubs & Recognition",
        "template": "grid",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Green Smiley Members"},
            {"key": "people", "label": "Members", "type": "person_list", "count": 10,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # ── Mentors ──────────────────────────────────────────────────
    {
        "id": "slide_27_mentor_coordinator",
        "order": 25,
        "label": "Mentor Coordinator",
        "section": "Mentors",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Mentor Coordinator"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_28_mentors",
        "order": 26,
        "label": "Mentors",
        "section": "Mentors",
        "template": "grid",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Mentors"},
            {"key": "people", "label": "Mentors", "type": "person_list", "count": 10,
             "person_fields": ["name", "role", "photo"]},
        ],
    },

    # ── Sponsor Break ────────────────────────────────────────────
    {
        "id": "slide_29_president_announcement_4",
        "order": 27,
        "label": "President Announcement",
        "section": "Sponsor Break",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_30_title_sponsor_2",
        "order": 28,
        "label": "Title Sponsor",
        "section": "Sponsor Break",
        "template": "sponsor",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Title Sponsor"},
            {"key": "sponsor_name", "label": "Sponsor Name", "type": "text"},
            {"key": "company_name", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Sponsor Photo", "type": "photo"},
            {"key": "logo", "label": "Company Logo", "type": "photo"},
        ],
    },
    {
        "id": "slide_31_title_sponsor_video",
        "order": 29,
        "label": "Title Sponsor's Video",
        "section": "Sponsor Break",
        "template": "video",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Title Sponsor's Video"},
            {"key": "video_path", "label": "Video File", "type": "video"},
        ],
    },

    # ── Stats & Education ────────────────────────────────────────
    {
        "id": "slide_32_president_announcement_5",
        "order": 30,
        "label": "President Announcement",
        "section": "Stats & Education",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_33_global_stats",
        "order": 31,
        "label": "Global Stats - Last 12 Months",
        "section": "Stats & Education",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Global Stats - Last 12 Months"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_34_india_stats",
        "order": 32,
        "label": "India Stats - Last 12 Months",
        "section": "Stats & Education",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "India Stats - Last 12 Months"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_35_avg_value_seat",
        "order": 33,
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
        "id": "slide_36_ahmedabad_stats",
        "order": 34,
        "label": "Ahmedabad Region Stats",
        "section": "Stats & Education",
        "template": "person_stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Ahmedabad Region Stats (Till Date)"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 4,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_37_purpose_overview",
        "order": 35,
        "label": "Purpose and Overview",
        "section": "Stats & Education",
        "template": "image_slide",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Purpose & Overview"},
            {"key": "image", "label": "Image", "type": "photo"},
        ],
    },
    {
        "id": "slide_38_core_values",
        "order": 36,
        "label": "Our Core Values",
        "section": "Stats & Education",
        "template": "core_values",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Our Core Values"},
        ],
    },
    {
        "id": "slide_39_education_slot",
        "order": 37,
        "label": "Education Slot",
        "section": "Stats & Education",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Education Slot"},
            {"key": "name", "label": "Speaker Name", "type": "text"},
            {"key": "subtitle", "label": "Topic", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_40_networking_education",
        "order": 38,
        "label": "Networking Education",
        "section": "Stats & Education",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Networking Education"},
            {"key": "content", "label": "Content (one point per line)", "type": "textarea"},
        ],
    },

    # ── Champions ────────────────────────────────────────────────
    {
        "id": "slide_41_president_announcement_6",
        "order": 39,
        "label": "President Announcement",
        "section": "Champions",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_42_champions",
        "order": 40,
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

    # ── Closing ──────────────────────────────────────────────────
    {
        "id": "slide_46_president_announcement_7",
        "order": 41,
        "label": "President Announcement",
        "section": "Closing",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_47_gold_sponsor_2",
        "order": 42,
        "label": "Gold Sponsor",
        "section": "Closing",
        "template": "sponsor",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Gold Sponsor"},
            {"key": "sponsor_name", "label": "Sponsor Name", "type": "text"},
            {"key": "company_name", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Sponsor Photo", "type": "photo"},
            {"key": "logo", "label": "Company Logo", "type": "photo"},
        ],
    },
    {
        "id": "slide_48_gold_sponsor_video",
        "order": 43,
        "label": "Gold Sponsor Video",
        "section": "Closing",
        "template": "video",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Gold Sponsor Video"},
            {"key": "video_path", "label": "Video File", "type": "video"},
        ],
    },
    {
        "id": "slide_49_president_announcement_8",
        "order": 44,
        "label": "President Announcement",
        "section": "Closing",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_50_new_induction",
        "order": 45,
        "label": "New Induction",
        "section": "Closing",
        "template": "single_person",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "New Induction"},
            {"key": "name", "label": "New Member Name", "type": "text"},
            {"key": "subtitle", "label": "Business / Company", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_51_code_of_ethics",
        "order": 46,
        "label": "BNI Code of Ethics",
        "section": "Closing",
        "template": "ethics",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "BNI Code of Ethics"},
            {"key": "items", "label": "Ethics Items (one per line)", "type": "textarea"},
            {"key": "footnote", "label": "Footnote", "type": "text"},
        ],
    },
    {
        "id": "slide_52_weekly_presentation",
        "order": 47,
        "label": "Weekly Presentation",
        "section": "Closing",
        "template": "weekly_presentation",
        "multi": True,
        "fields": [
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "business_type", "label": "Business Type", "type": "text"},
            {"key": "company", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "video_path", "label": "Video (optional)", "type": "video"},
            {"key": "timer", "label": "Timer (seconds)", "type": "number", "default": "15"},
            {"key": "next_presenter", "label": "Next Presenter Name", "type": "text"},
        ],
    },

    {
        "id": "slide_53_member_stats",
        "order": 48,
        "label": "Member Stats",
        "section": "Closing",
        "template": "member_stats",
        "multi": True,
        "fields": [
            {"key": "name", "label": "Member Name", "type": "text"},
            {"key": "company", "label": "Company", "type": "text"},
            {"key": "referrals", "label": "Referrals/Week", "type": "text"},
            {"key": "oneToOnes", "label": "1-2-1s/Week", "type": "text"},
            {"key": "tyfcb", "label": "TYFCB Ratio", "type": "text"},
            {"key": "visitors", "label": "Visitors", "type": "text"},
            {"key": "sponsors", "label": "Sponsors", "type": "text"},
            {"key": "score", "label": "Total Score", "type": "text"},
            {"key": "color", "label": "Color Status", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # ── Post-Weekly Presentation ─────────────────────────────────
    {
        "id": "slide_140_did_we_skip",
        "order": 140,
        "label": "Did We Skip Anyone?",
        "section": "Post-Weekly",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Did We Skip Anyone?"},
        ],
    },
    {
        "id": "slide_141_visitor_introduction",
        "order": 141,
        "label": "Visitor Introduction",
        "section": "Post-Weekly",
        "template": "single_person",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor Introduction"},
            {"key": "name", "label": "Visitor Name", "type": "text"},
            {"key": "subtitle", "label": "Invited By", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_142_visitors_list",
        "order": 142,
        "label": "Visitor's List",
        "section": "Post-Weekly",
        "template": "visitor_welcome",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor's List"},
            {"key": "visitors", "label": "Visitors", "type": "visitor_list", "count": 10,
             "visitor_fields": ["visitor_name", "invited_by"]},
        ],
    },
    {
        "id": "slide_143_president_announcement_9",
        "order": 143,
        "label": "President Announcement",
        "section": "Post-Weekly",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # ── Silver Sponsors Announcements ────────────────────────────
    {
        "id": "slide_144_silver_sponsors_announce",
        "order": 144,
        "label": "Silver Sponsors",
        "section": "Sponsor Announcements",
        "template": "sponsor",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor"},
            {"key": "sponsor_name", "label": "Sponsor Name", "type": "text"},
            {"key": "company_name", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Sponsor Photo", "type": "photo"},
            {"key": "logo", "label": "Company Logo", "type": "photo"},
        ],
    },
    {
        "id": "slide_145_silver_sponsor_video",
        "order": 145,
        "label": "Silver Sponsor Video",
        "section": "Sponsor Announcements",
        "template": "video",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Silver Sponsor Video"},
            {"key": "video_path", "label": "Video File", "type": "video"},
        ],
    },

    # ── Vice President's Report ──────────────────────────────────
    {
        "id": "slide_150_vp_report_title",
        "order": 150,
        "label": "Vice President's Report",
        "section": "VP Report",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vice President's Report"},
        ],
    },
    {
        "id": "slide_151_referral_stats",
        "order": 151,
        "label": "Referrals",
        "section": "VP Report",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Referrals"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_152_tyfcb_stats",
        "order": 152,
        "label": "TYFCB",
        "section": "VP Report",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "TYFCB (Thank You For Closed Business)"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_153_avg_value_1",
        "order": 153,
        "label": "Average Value",
        "section": "VP Report",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Average Value"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_154_avg_value_2",
        "order": 154,
        "label": "Average Value (cont.)",
        "section": "VP Report",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Average Value"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_155_total_visitor",
        "order": 155,
        "label": "Total Visitors",
        "section": "VP Report",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Visitors"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_156_referral_last_month",
        "order": 156,
        "label": "Referrals Passed Last Month",
        "section": "VP Report",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Referrals Passed in Last Month"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_157_top5_vacant",
        "order": 157,
        "label": "Top 5 Vacant Categories",
        "section": "VP Report",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Top 5 Vacant Categories"},
            {"key": "content", "label": "Categories (one per line)", "type": "textarea"},
        ],
    },

    # ── Secretary Treasurer's Report ─────────────────────────────
    {
        "id": "slide_158_st_report",
        "order": 158,
        "label": "Secretary Treasurer's Report",
        "section": "ST Report",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Secretary Treasurer's Report"},
        ],
    },

    # ── Speaker Rotation ─────────────────────────────────────────
    {
        "id": "slide_159_speaker_rotation",
        "order": 159,
        "label": "Speaker Rotation",
        "section": "Speaker Rotation",
        "template": "speaker_rotation",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Speaker Rotation"},
            {"key": "slots", "label": "Rotation Slots (4 weeks)", "type": "textarea",
             "placeholder": "01-04-2026: Name1 & Name2\n08-04-2026: Name3 & Name4"},
            {"key": "launchpad", "label": "Launchpad By", "type": "text"},
        ],
    },
    {
        "id": "slide_160_feature_presentor_1",
        "order": 160,
        "label": "Feature Presentor 1",
        "section": "Speaker Rotation",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Feature Presentor"},
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_160b_presentation_1",
        "order": 160.1,
        "label": "Presentation 1",
        "section": "Speaker Rotation",
        "template": "video",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Presentation"},
            {"key": "video_path", "label": "Video / Photo", "type": "video"},
        ],
    },
    {
        "id": "slide_161_feature_presentor_2",
        "order": 161,
        "label": "Feature Presentor 2",
        "section": "Speaker Rotation",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Feature Presentor"},
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_161b_presentation_2",
        "order": 161.1,
        "label": "Presentation 2",
        "section": "Speaker Rotation",
        "template": "video",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Presentation"},
            {"key": "video_path", "label": "Video / Photo", "type": "video"},
        ],
    },
    {
        "id": "slide_161c_launchpad_by",
        "order": 161.2,
        "label": "Launch Pad By",
        "section": "Speaker Rotation",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Launch Pad By"},
            {"key": "name", "label": "Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_161d_launchpad_presentation",
        "order": 161.3,
        "label": "Launch Pad Presentation",
        "section": "Speaker Rotation",
        "template": "video",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Launch Pad Presentation"},
            {"key": "video_path", "label": "Video / Photo", "type": "video"},
        ],
    },

    # ── President Announcement (mid-meeting) ─────────────────────
    {
        "id": "slide_162_president_announcement_10",
        "order": 162,
        "label": "President Announcement",
        "section": "Referrals & Testimonials",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },

    # ── Referrals & Testimonials ─────────────────────────────────
    {
        "id": "slide_163_referrals_testimonials",
        "order": 163,
        "label": "Referrals & Testimonials",
        "section": "Referrals & Testimonials",
        "template": "weekly_presentation",
        "multi": True,
        "fields": [
            {"key": "name", "label": "Presenter Name", "type": "text"},
            {"key": "business_type", "label": "Business Type", "type": "text"},
            {"key": "company", "label": "Company Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
            {"key": "video_path", "label": "Video (optional)", "type": "video"},
            {"key": "timer", "label": "Timer (seconds)", "type": "number", "default": "15"},
            {"key": "next_presenter", "label": "Next Presenter Name", "type": "text"},
        ],
    },

    # ── I Have (single static slide) ─────────────────────────────
    {
        "id": "slide_164_i_have",
        "order": 164,
        "label": "I Have",
        "section": "I Have",
        "template": "i_have",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "I have:"},
        ],
    },

    # ── Power Slot ───────────────────────────────────────────────
    {
        "id": "slide_200_power_slot",
        "order": 200,
        "label": "Power Slot",
        "section": "I Have",
        "template": "grid",
        "multi": True,
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Power Slot"},
            {"key": "people", "label": "Presenters", "type": "person_list", "count": 8,
             "person_fields": ["name", "role", "photo"]},
            {"key": "next_presenter", "label": "Next Presenter", "type": "text"},
        ],
    },

    # ── VP Announcement & Reports ────────────────────────────────
    {
        "id": "slide_250_vp_announcement",
        "order": 250,
        "label": "Vice President Announcement",
        "section": "Reports & Closing",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vice President Announcement"},
            {"key": "name", "label": "VP Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_251_president_announcement_11",
        "order": 251,
        "label": "President Announcement",
        "section": "Reports & Closing",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_252_visitor_experience",
        "order": 252,
        "label": "Visitor's Experience Sharing",
        "section": "Reports & Closing",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Visitor's Experience Sharing"},
        ],
    },

    # ── ST Report Details ────────────────────────────────────────
    {
        "id": "slide_253_st_report_renewals",
        "order": 253,
        "label": "Upcoming Renewals List",
        "section": "ST Report Details",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Upcoming Renewals List"},
            {"key": "content", "label": "Renewals (one per line)", "type": "textarea"},
        ],
    },
    {
        "id": "slide_254_total_annual_investment",
        "order": 254,
        "label": "Total Annual Investment",
        "section": "ST Report Details",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Annual Investment"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 4,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_255_inclusions",
        "order": 255,
        "label": "Inclusions in Experience Fees",
        "section": "ST Report Details",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Inclusions in Experience Fees"},
            {"key": "content", "label": "Content (one per line)", "type": "textarea"},
        ],
    },
    {
        "id": "slide_256_total_monthly_investment",
        "order": 256,
        "label": "Total Monthly Investment",
        "section": "ST Report Details",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Monthly Investment"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 4,
             "stat_fields": ["value", "label"]},
        ],
    },

    # ── Announcements ────────────────────────────────────────────
    {
        "id": "slide_258_president_announcement_12",
        "order": 258,
        "label": "President Announcement",
        "section": "Announcements",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_259_training_announcement",
        "order": 259,
        "label": "Training Announcement",
        "section": "Announcements",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Training Announcement"},
        ],
    },
    {
        "id": "slide_260_latest_training_list",
        "order": 260,
        "label": "Latest Training List",
        "section": "Announcements",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Latest Training List"},
            {"key": "content", "label": "Training Details", "type": "textarea"},
        ],
    },
    {
        "id": "slide_261_event_announcement",
        "order": 261,
        "label": "Event Announcement",
        "section": "Announcements",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Event Announcement"},
        ],
    },
    {
        "id": "slide_262_latest_event",
        "order": 262,
        "label": "Latest Event",
        "section": "Announcements",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Latest Event"},
            {"key": "content", "label": "Event Details", "type": "textarea"},
        ],
    },
    {
        "id": "slide_263_symposium_announcement",
        "order": 263,
        "label": "Symposium Announcement",
        "section": "Announcements",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Symposium Announcement"},
        ],
    },
    {
        "id": "slide_264_st_report_2",
        "order": 264,
        "label": "Secretary Treasurer's Report",
        "section": "Announcements",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Secretary Treasurer's Report"},
        ],
    },
    {
        "id": "slide_265_vp_report_2",
        "order": 265,
        "label": "Vice President's Report",
        "section": "Announcements",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Vice President's Report"},
        ],
    },

    # ── Weekly Stats ─────────────────────────────────────────────
    {
        "id": "slide_266_121_this_week",
        "order": 266,
        "label": "Total 1-2-1s This Week",
        "section": "Weekly Stats",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Number of 1-2-1 This Week"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_267_referrals_this_week",
        "order": 267,
        "label": "Total Referrals This Week",
        "section": "Weekly Stats",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Number of Referrals This Week"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_268_tyfcb_this_week",
        "order": 268,
        "label": "Total TYFCB This Week",
        "section": "Weekly Stats",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Number of TYFCB This Week"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_269_visitors_this_week",
        "order": 269,
        "label": "Total Visitors This Week",
        "section": "Weekly Stats",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Total Number of Visitors This Week"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },
    {
        "id": "slide_270_membership_this_week",
        "order": 270,
        "label": "Membership Added This Week",
        "section": "Weekly Stats",
        "template": "stats",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Membership Added This Week"},
            {"key": "stats", "label": "Statistics", "type": "stat_list", "count": 6,
             "stat_fields": ["value", "label"]},
        ],
    },

    # ── Final Closing ────────────────────────────────────────────
    {
        "id": "slide_272_door_prizes",
        "order": 272,
        "label": "Door Prizes",
        "section": "Final Closing",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Door Prizes"},
        ],
    },
    {
        "id": "slide_273_dress_to_impress",
        "order": 273,
        "label": "Dress to Impress",
        "section": "Final Closing",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Dress to Impress"},
        ],
    },
    {
        "id": "slide_274_golden_mic",
        "order": 274,
        "label": "Golden Mic",
        "section": "Final Closing",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Golden Mic"},
        ],
    },
    {
        "id": "slide_275_president_announcement_13",
        "order": 275,
        "label": "President Announcement",
        "section": "Final Closing",
        "template": "single_person",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "President Announcement"},
            {"key": "name", "label": "President Name", "type": "text"},
            {"key": "photo", "label": "Photo", "type": "photo"},
        ],
    },
    {
        "id": "slide_276_positive_quote",
        "order": 276,
        "label": "Positive Quote",
        "section": "Final Closing",
        "template": "text_content",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Positive Quote"},
            {"key": "content", "label": "Quote", "type": "textarea"},
        ],
    },
    {
        "id": "slide_277_thank_you",
        "order": 277,
        "label": "Thank You",
        "section": "Final Closing",
        "template": "title_only",
        "fields": [
            {"key": "title", "label": "Title", "type": "text", "default": "Thank You"},
        ],
    },
]
