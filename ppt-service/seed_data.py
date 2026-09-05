"""Seed meeting_data.json with sample data for every slide."""
import json
import os

# Sample member lists
members_3 = [
    {"name": "Gaurang Shah", "photo": ""},
    {"name": "Stavan Pandya", "photo": ""},
    {"name": "Kinnari Soni", "photo": ""},
]
members_5 = members_3 + [
    {"name": "Anuj Anjaria", "photo": ""},
    {"name": "Abhishek Mandhania", "photo": ""},
]
members_roles_5 = [
    {"name": "Gaurang Shah", "role": "One Plus Coordinator", "photo": ""},
    {"name": "Stavan Pandya", "role": "Power Team Coordinator", "photo": ""},
    {"name": "Kinnari Soni", "role": "Events Coordinator", "photo": ""},
    {"name": "Anuj Anjaria", "role": "Social Media", "photo": ""},
    {"name": "Abhishek Mandhania", "role": "Training", "photo": ""},
]
partners_3 = [
    {"name": "Chirag Shah", "role": "Event Partner", "photo": ""},
    {"name": "Viral Shah", "role": "Printing Partner", "photo": ""},
    {"name": "Bhaumik Patel", "role": "Gift Partner", "photo": ""},
]

data = {
    "slides": {
        # ── OPENING ──
        "slide_01_welcome": {"date": "10 - April - 2026"},
        "slide_02_national_anthem": {"title": "National Anthem"},
        "slide_03_success_story": {"_cards": [{"title": "Success Story", "name": "Vishakha Kataria", "category": "Foreign Education Consultant", "company": "Aoem (apogee - Overseas Education Mentoring)", "photo": ""}]},

        # ── PRESIDENT (recurring — fill one, all 13 get same via Flask) ──
        "slide_04_president_announcement_1": {"_cards": [{"title": "President Announcement", "name": "Gaurang Shah", "photo": ""}]},

        # ── SPONSORS ──
        "slide_05_title_sponsor": {"_cards": [{"title": "Title Sponsor", "name": "Chirag Shah", "photo": ""}]},
        "slide_06_gold_sponsor": {"_cards": [{"title": "Gold Sponsor", "people": json.dumps(members_3)}]},
        "slide_07_silver_sponsors": {"_cards": [{"title": "Silver Sponsors", "people": json.dumps(members_5)}]},
        "slide_08_chapter_partners": {"_cards": [{"title": "Chapter Partners", "people": json.dumps(partners_3)}]},
        "slide_09_visitor_gifting_partners": {"_cards": [{"title": "Visitor Gifting Partners", "people": json.dumps(members_3)}]},

        # ── LEADERSHIP TEAM ──
        "slide_11_leadership_team": {"_cards": [
            {"title": "Leadership Team", "name": "Gaurang Shah", "subtitle": "President", "photo": "", "italic_title": "true"},
            {"title": "Leadership Team", "name": "Stavan Pandya", "subtitle": "Vice President", "photo": "", "italic_title": "true"},
            {"title": "Leadership Team", "name": "Kinnari Soni", "subtitle": "Secretary Treasurer", "photo": "", "italic_title": "true"},
        ]},
        "slide_12_membership_committee": {
            "rows": [
                [{"name": "Dhruv Shah", "role": "MGC", "photo": ""}, {"name": "Chirag Parekh", "role": "Attendance", "photo": ""}, {"name": "Deep Patel", "role": "Referral", "photo": ""}],
                [{"name": "Swapnil Shah", "role": "Application Review", "photo": ""}, {"name": "Mehul Dhameliya", "role": "Policy & Procedure", "photo": ""}],
            ]
        },
        "slide_13_leadership_team_2": {"_cards": [
            {"title": "Leadership Team", "name": "Anuj Anjaria", "subtitle": "LVH", "photo": "", "italic_title": "true"},
        ]},
        "slide_14_visitor_host_lead": {"_cards": [
            {"title": "Visitor Host Team", "name": "Abhishek Mandhania", "subtitle": "Lead", "photo": "", "italic_title": "true"},
        ]},
        "slide_15_visitor_host_members": {"_cards": [{"title": "Visitor Host Team", "people": json.dumps(members_5)}]},

        # ── EXTENDED LT ──
        "slide_17_extended_lt": {"_cards": [{"title": "Extended LT", "title_color": "black", "people": json.dumps(members_roles_5)}]},

        # ── CLUBS ──
        "slide_18_silver_club": {"_cards": [{"title": "Silver Club Members", "people": json.dumps(members_5)}]},
        "slide_19_vilfredo_club": {"_cards": [{"title": "Vilfredo Club Members", "people": json.dumps(members_3)}]},
        "slide_20_double_diamond_club": {"_cards": [{"title": "Double Diamond Club Members", "people": json.dumps(members_3)}]},
        "slide_21_green_smiley": {"_cards": [{"title": "Green Smiley Members", "people": json.dumps(members_5)}]},

        # ── MENTORS ──
        "slide_22_mentor_coordinator": {"_cards": [{"title": "Mentor Coordinator", "people": json.dumps(members_3)}]},
        "slide_23_mentors": {"_cards": [{"title": "Mentors", "people": json.dumps(members_5)}]},

        # ── STATS ──
        "slide_28_global_stats": {"title": "Global Stats - Last 12 Months", "stats": json.dumps([
            {"value": "11,247", "label": "Chapters"}, {"value": "77", "label": "Countries"},
            {"value": "2,98,000+", "label": "Members"}, {"value": "14.5M", "label": "Referrals"},
            {"value": "$23.4B", "label": "Business Generated"},
        ])},
        "slide_29_india_stats": {"title": "India Stats - Last 12 Months", "stats": json.dumps([
            {"value": "3,200+", "label": "Chapters"}, {"value": "1,05,000+", "label": "Indian Members"},
            {"value": "290+", "label": "Cities"}, {"value": "45 Lakh+", "label": "Referrals"},
            {"value": "\u20b9 48,000 Cr+", "label": "Business Generated"},
        ])},
        "slide_30_avg_value_seat": {"title": "Average Value of a Seat", "value": "\u20b9 75,32,000/-", "label": "Per Annum"},
        "slide_31_ahmedabad_stats": {"title": "Ahmedabad Region Stats (Till Date)", "stats": json.dumps([
            {"value": "3,090+", "label": "Members"}, {"value": "60", "label": "Chapters"},
            {"value": "200+", "label": "International Awards"},
        ])},

        # ── EDUCATION ──
        "slide_35_networking_education": {"_cards": [{"title": "Networking Education", "italic_title": "true", "name": "Vipul Prajapati", "photo": ""}]},

        # ── CHAMPIONS ──
        "slide_37_champions": {"_cards": [
            {"title": "Champion of the Month", "name": "Gaurang Shah", "achievement": "Referral Champion", "value": "15", "photo": ""},
            {"title": "Champion of the Month", "name": "Stavan Pandya", "achievement": "TYFCB Champion", "value": "\u20b98L", "photo": ""},
            {"title": "Champion of the Month", "name": "Kinnari Soni", "achievement": "Visitor Champion", "value": "6", "photo": ""},
            {"title": "Champion of the Month", "name": "Anuj Anjaria", "achievement": "1-2-1 Champion", "value": "12", "photo": ""},
        ]},

        # ── GOLD SPONSOR 2 ──
        "slide_39_gold_sponsor_2": {"_cards": [{"title": "Gold Sponsor", "people": json.dumps(members_3)}]},

        # ── INDUCTION ──
        "slide_43_new_induction_member": {"_cards": [
            {"name": "Harsh Agarwal", "subtitle": "IT Consultancy / TechnoDoc Solutions", "photo": "", "no_title": "true"},
        ]},

        # ── CODE OF ETHICS ──
        "slide_44_code_of_ethics": {
            "title": "BNI Code of Ethics",
            "items": "I will provide the quality of services at the prices that I have quoted.\nI will be truthful with the members and their referrals.\nI will build goodwill and trust among members and their referrals.\nI will take responsibility for following up on the referrals I receive.\nI will display a positive and supportive attitude with BNI members.\nI will live up to the ethical standards of my profession.*",
            "footnote": "*(Professional standards as defined by the respective governing body)",
        },

        # ── WEEKLY PRESENTATION ──
        "slide_46_weekly_presentation": {"_cards": [
            {"name": "Gaurang Shah", "business_type": "Diamond Jeweller", "company": "Beyond Karat", "photo": "", "timer": "30", "next_presenter": "Stavan Pandya"},
            {"name": "Stavan Pandya", "business_type": "Retail Loan", "company": "Moneymine Professional Services", "photo": "", "timer": "30", "next_presenter": "Kinnari Soni"},
            {"name": "Kinnari Soni", "business_type": "Interior Designer", "company": "Kinnari Interiors", "photo": "", "timer": "30", "next_presenter": "Gaurang Shah"},
        ]},

        # ── SILVER SPONSOR + VIDEO (post-weekly) ──
        "slide_49_silver_sponsor_announce": {"_cards": [{"title": "Silver Sponsors", "people": json.dumps(members_5)}]},

        # ── VISITORS ──
        "slide_51_welcome_visitors": {
            "title": "Welcome Visitors",
            "visitors": [
                {"visitor_name": "Rahul Mehta", "category": "Real Estate", "invited_by": "Gaurang Shah"},
                {"visitor_name": "Priya Desai", "category": "Fashion Design", "invited_by": "Stavan Pandya"},
                {"visitor_name": "Amit Patel", "category": "Pharma", "invited_by": "Kinnari Soni"},
            ],
        },

        # ── VP REPORT STATS ──
        "slide_53_referral_stats": {"title": "Total Referral Passed Till Date", "stats": json.dumps([{"value": "2,450", "label": "Total Referrals"}, {"value": "28", "label": "Per Member Avg"}])},
        "slide_54_tyfcb_stats": {"title": "Total Business Done (TYFCB)", "stats": json.dumps([{"value": "\u20b9 3.5 Cr", "label": "Total Business"}, {"value": "\u20b9 4.1 Lakh", "label": "Per Member"}])},
        "slide_55_avg_value_referral": {"title": "Average Value of one Referral", "stats": json.dumps([{"value": "\u20b9 1,42,857", "label": "Average Value"}])},
        "slide_56_avg_3month_referrals": {"title": "Average 3 Months Referrals", "stats": json.dumps([{"value": "8.5", "label": "Per Member (3 Months)"}])},
        "slide_57_total_visitors": {"title": "Total Visitors Till Date", "stats": json.dumps([{"value": "1,250", "label": "Total Visitors"}])},
        "slide_58_referral_last_month": {"title": "Referral Passed Last Month", "stats": json.dumps([{"value": "185", "label": "Referrals"}, {"value": "2.2", "label": "Per Member"}])},

        # ── TOP 5 VACANT ──
        "slide_59_top5_vacant": {"title": "Top 5 Vacant Categories", "content": "Chartered Accountant\nArchitect\nPhysiotherapist\nEvent Management\nGraphic Designer"},

        # ── SPEAKER ROTATION ──
        "slide_61_speaker_rotation": {
            "title": "Speaker Rotation",
            "slots": "10-04-2026: Gaurang Shah & Stavan Pandya\n17-04-2026: Kinnari Soni & Anuj Anjaria\n24-04-2026: Chirag Shah & Viral Shah\n01-05-2026: Bhaumik Patel & Dhruv Shah",
            "launchpad": "Abhishek Mandhania",
        },

        # ── R&T (same members as weekly presentation, 15s timer) ──
        "slide_66_referrals_testimonials": {"_cards": [
            {"name": "Gaurang Shah", "business_type": "Diamond Jeweller", "company": "Beyond Karat", "photo": "", "timer": "15", "next_presenter": "Stavan Pandya"},
            {"name": "Stavan Pandya", "business_type": "Retail Loan", "company": "Moneymine Professional Services", "photo": "", "timer": "15", "next_presenter": "Kinnari Soni"},
            {"name": "Kinnari Soni", "business_type": "Interior Designer", "company": "Kinnari Interiors", "photo": "", "timer": "15", "next_presenter": "Gaurang Shah"},
        ]},

        # ── VP/ST ANNOUNCEMENTS ──
        "slide_67_vp_announcement": {"_cards": [{"title": "Vice President Announcement", "name": "Stavan Pandya", "photo": ""}]},
        "slide_81_st_announcement": {"_cards": [{"title": "Secretary Treasurer Announcement", "name": "Kinnari Soni", "photo": ""}]},

        # ── VISITORS 2 ──
        "slide_69_welcome_visitors_2": {
            "title": "Welcome Visitors",
            "visitors": [
                {"visitor_name": "Rahul Mehta", "category": "Real Estate", "invited_by": "Gaurang Shah"},
                {"visitor_name": "Priya Desai", "category": "Fashion Design", "invited_by": "Stavan Pandya"},
            ],
        },

        # ── ST REPORT DETAILS ──
        "slide_71_st_renewals": {
            "title": "Secretary Treasurer’s Report", "subtitle": "Upcoming Renewals:",
            "col1_header": "Members who Renewed", "col1_names": "Gaurang Shah\nStavan Pandya\nKinnari Soni",
            "col2_header": "Renewal for April", "col2_names": "Anuj Anjaria\nChirag Shah",
            "col3_header": "Renewal for May", "col3_names": "Viral Shah\nBhaumik Patel\nDhruv Shah",
        },
        "slide_72_total_annual_investment": {
            "title": "TOTAL ANNUAL INVESTMENT",
            "left_header": "For New Members",
            "left_items": "Annual Membership Fees: INR 25,000\nAnnual Experience Fees: INR 35,000\nTotal: INR 60,000 + GST",
            "right_header": "For Renewing Members",
            "right_items": "Annual Membership Fees: INR 20,000\nAnnual Experience Fees: INR 30,000\nTotal: INR 50,000 + GST",
        },
        "slide_73_inclusions": {
            "title": "Inclusions in Experience Fees",
            "content": "Weekly Chapter Meeting Breakfast\nBNI Connect Access\nBNI University Training\nNetworking Events\nMember Marketing Materials\nChapter Website Listing",
        },
        "slide_74_total_monthly_investment": {"title": "Total Monthly Investment", "value": "INR 5,000", "label": "+GST per Month"},

        # ── TRAINING/EVENTS ──
        "slide_76_training_announcement": {"_cards": [{"title": "Training Announcement", "people": json.dumps(members_3)}]},
        "slide_78_event_announcement": {"_cards": [{"title": "Event Announcement", "people": json.dumps(members_3)}]},
        "slide_80_symposium_announcement": {"_cards": [{"title": "Symposium Announcement", "people": json.dumps(members_3)}]},

        # ── WEEKLY STATS ──
        "slide_83_121_this_week": {"title": "Total Number of 1-2-1 This Week", "stats": json.dumps([{"value": "45", "label": "Total 1-2-1s"}])},
        "slide_84_referrals_this_week": {"title": "Total Number of Referrals This Week", "stats": json.dumps([{"value": "32", "label": "Total Referrals"}])},
        "slide_85_tyfcb_this_week": {"title": "Total Number of TYFCB This Week", "stats": json.dumps([{"value": "\u20b9 12.5 Lakh", "label": "Total TYFCB"}])},
        "slide_86_visitors_this_week": {"title": "Total Number of Visitors This Week", "stats": json.dumps([{"value": "8", "label": "Total Visitors"}])},
        "slide_87_membership_this_week": {"title": "Membership Added This Week", "stats": json.dumps([{"value": "2", "label": "New Members"}])},

        # ── CLOSING ──
        "slide_92_positive_quote": {
            "title": "Positive Quote",
            "content": "This journey has taught me that leadership isn't about\nleading from the front,\nit's about creating more leaders around you.\nSo this week, take a moment to support, appreciate,\nand push one member forward \u2014\nbecause when you grow others,\ngrowth finds its way back to you.",
        },
    },
    "enabled": {},
}

out_path = os.path.join(os.path.dirname(__file__), "data", "meeting_data.json")
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(data, f, indent=2, ensure_ascii=False)

print(f"Written {len(data['slides'])} slides to {out_path}")
