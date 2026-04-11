# BNI Kronos PPT Builder — Slide Plan

## Common Layout (All Slides)

- Background: White (default)
- Top-right: BNI logo
- Bottom-left: LT'19 "Grow Beyond" logo
- Bottom: Red hashtag bar — `#KronosFirst #OneKronos100Possibilities #BondingtoBusiness`
- Logo assets:
  - BNI: `C:\Users\Admin\Downloads\images.png`
  - LT'19: `C:\Users\Admin\Downloads\Artboard 8 copy 2@300x.png`

### Spacing & Sizing Rules
- **Title:** Top of slide, red, bold, ~38-40pt, centered, top margin ~0.15 inches
- **Title → Content gap:** ~0.5 inches below title to first content element
- **Photo cards (grid):**
  - Each photo: consistent size (~2.5 x 3 inches) with red rounded-corner border
  - Horizontal gap between cards: ~0.3-0.5 inches (equal)
  - Vertical gap between rows: ~0.3-0.5 inches (equal)
  - Grid is always centered horizontally on the slide
- **Name text:** Red, bold, ~20-24pt, centered below photo
- **Subtitle text (if any):** Gray/black, ~16pt, centered below name
- **Side padding:** Equal left/right margins from slide edges
- **Bottom bar:** Hashtag bar + logos fixed at bottom, consistent across all slides

### Slide Ordering Rule
- **No slide has a fixed position** — slide order is flexible and can change
- Any slide type can appear at any position in the deck
- Some slide types (e.g., President Announcement, Title Sponsor) can appear multiple times throughout the deck
- The final slide order is determined by the user when building the presentation

### Meeting Flow Order (Default Sequence)
1. Welcome Slide
2. National Anthem
3. Success Story
4. President Announcement
5. Title Sponsor
6. Gold Sponsor
7. Silver Sponsors
8. Chapter Partners
9. Visitor Gifting Partners
10. President Announcement
11. Leadership Team (multiple slides — one per member)
12. Membership Committee
13. Leadership Team (again — recurring)
14. Visitor Host Team — Lead (side-by-side layout)
15. Visitor Host Team — Members (grid layout)
16. President Announcement (recurring)
17. Extended LT
18. Silver Club Members
19. Vilfredo Club Members
20. Double Diamond Club Members
21. Green Smiley Members
22. Mentor Coordinator
23. Mentors
24. President Announcement (recurring)
25. Title Sponsor (recurring)
26. Video Slide
27. President Announcement (recurring)
28. Global Stats - Last 12 Months
29. India Stats - Last 12 Months
30. Average Value of a Seat
31. Ahmedabad Region Stats (Till Date)
32. Purpose & Overview
33. Our Core Values
34. Education Slot
35. Networking Education
36. President Announcement (recurring)
37. Champions of the Month (x4 slides)
38. President Announcement (recurring)
39. Gold Sponsor (recurring)
40. Gold Sponsor Video
41. President Announcement (recurring)
42. New Induction (title slide)
43. New Induction Member (multiple slides)
44. BNI Code of Ethics
45. Weekly Presentation (title slide)
46. Weekly Presentation Member Slides (ordered by seating arrangement)
47. Did We Skip Anyone
48. President Announcement (recurring)
49. Silver Sponsor + Video (paired, can add multiple pairs)
50. Visitor Introductions
51. Welcome Visitors
52. Vice-President's Report (title slide)
53. VP Report — Total Referral Passed Till Date
54. VP Report — Total Business Done Till [Month]
55. VP Report — Average Value of one Referral
56. VP Report — Average 3 Months Referrals
57. VP Report — Total Visitors Till Date
58. VP Report — Referral Passed Last Month
59. Top 5 Vacant Categories
60. Secretary Treasurer's Report (title slide)
61. Speaker Rotation
62. Feature Presentation
63. Launch Pad
64. President Announcement (recurring)
65. Referrals & Testimonials — "I Have" (static)
66. Referrals & Testimonials Member Slides (ordered by seating arrangement, 15s countdown, Power Slots evenly distributed based on admin config)
67. VP Announcement (recurring)
68. President Announcement (recurring)
69. Welcome Visitors (reused)
70. Secretary Treasurer's Report (title slide)
71. Secretary Treasurer's Report — Upcoming Renewals
72. Total Annual Investment
73. Inclusions in Experience Fees
74. Total Monthly Investment
75. President Announcement (recurring)
76. Training Announcement
77. Training Event Detail (image upload)
78. Event Announcement
79. Event Detail (image upload)
80. Symposium Announcement
81. Secretary Treasurer Announcement (recurring)
82. VP Report (title slide — recurring)
83. Total Numbers of 1-2-1 this Week
84. Total Numbers of Referrals this Week
85. Total Numbers of TYFCB this Week
86. Total Numbers of Visitors this Week
87. Membership Added this Week
88. Door Prizes
89. Dress to Impress
90. Golden Mic
91. President Announcement (recurring)
92. Positive Quote
93. Thank You (static — END)

---

## Welcome Slide

- **Fixed layout** — only the date changes each week
- Content:
  - "WELCOME TO" text (centered, black)
  - Large BNI KRONOS logo (centered)
  - Date below logo (bold, centered) — format: `25 - March - 2026`
- **Web Form:** Date Picker component (calendar UI) — user selects date, displayed in `DD - Month - YYYY` format on slide

---

## National Anthem

- **Title:** "National Anthem" (top, red, bold)
- **Video area (center):**
  - If user uploads a video → embed the video on the slide
  - If no video uploaded → show black rectangle as placeholder
- **Web Form:** Video upload/picker field

---

## Success Story

- **Title:** "Success Story" (top, red, bold) — fixed, not editable
- **Data Source:** Fetch member names + photos from **all profile reviews** (approved members)
- **Web Form:**
  - "Add Member" button → opens dropdown/search of all member names (from profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Photo size stays consistent (medium, like single-member layout) — NOT full-width even for 1 member
  - Grid auto-adjusts based on member count:
    - 1 member: single card centered
    - 2 members: 2 cards side by side
    - 3-4: 2x2 grid
    - 5-6: 3x2 grid
    - 7-8: 4x2 grid (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## President Announcement (Recurring)

- **Title:** "President Announcement" (top, red, bold) — fixed, same on all instances
- **This slide appears multiple times** throughout the meeting
- **Set once, apply everywhere:** User selects the president's name ONCE → auto-fills name + photo on ALL President Announcement slides throughout the deck
- **Data Source:** Fetch member names from **all profile reviews**
- **Web Form:**
  - Name dropdown/search (fetched from profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - Only needs to be configured once (not repeated for each instance)
- **Slide Layout:**
  - Single person photo (centered, red rounded-corner border)
  - Name below photo (red, bold, centered)
  - No additional text/content

---

## Title Sponsor (Recurring)

- **Title:** "Title Sponsor" (top, red, bold) — fixed, same on all instances
- **This slide appears multiple times** throughout the meeting
- **Set once, apply everywhere:** User selects the sponsor's name ONCE → auto-fills name + photo on ALL Title Sponsor slides throughout the deck
- **Data Source:** Fetch member names from **all profile reviews**
- **Web Form:**
  - Name dropdown/search (fetched from profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - Only needs to be configured once (not repeated for each instance)
- **Slide Layout:**
  - Single person photo (centered, red rounded-corner border)
  - Name below photo (red, bold, centered)
  - No additional text/content

---

## Gold Sponsor

- **Title:** "Gold Sponsor" (top, red, bold) — fixed
- **May be recurring** (set once, apply everywhere) — TBD
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search (fetched from approved profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Photo size stays consistent — NOT full-width even for 1 member
  - Grid auto-adjusts based on member count:
    - 1 member: single card centered
    - 2 members: 2 cards side by side
    - 3-4: 2x2 grid
    - 5-6: 3x2 grid
    - 7-8: 4x2 grid (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Silver Sponsors

- **Title:** "Silver Sponsors" (top, red, bold) — fixed
- **May be recurring** (set once, apply everywhere) — TBD
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search (fetched from approved profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Photo size stays consistent — NOT full-width even for 1 member
  - Grid auto-adjusts based on member count:
    - 1 member: single card centered
    - 2 members: 2 cards side by side
    - 3-4: 2x2 grid
    - 5-6: 3x2 grid
    - 7-8: 4x2 grid (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Chapter Partners

- **Title:** "Chapter Partners" (top, red, bold) — fixed
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search (fetched from approved profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - **Additional field per member:** "Role" (text input) — user types the partner's role/designation
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name (red, bold) + role text (gray/black, below name) — all centered
  - Photo size stays consistent — NOT full-width even for 1 member
  - Grid auto-adjusts based on member count:
    - 1 member: single card centered
    - 2 members: 2 cards side by side
    - 3-4: 2x2 grid
    - 5-6: 3x2 grid
    - 7-8: 4x2 grid (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Visitor Gifting Partners

- **Title:** "Visitor Gifting Partners" (top, red, bold) — fixed
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search (fetched from approved profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Photo size stays consistent — NOT full-width even for 1 member
  - Grid auto-adjusts based on member count:
    - 1 member: single card centered
    - 2 members: 2 cards side by side
    - 3-4: 2x2 grid
    - 5-6: 3x2 grid
    - 7-8: 4x2 grid (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Leadership Team

- **Title:** "Leadership Team" (top, red, bold, italic)
- **One member per slide** — each leadership member gets their own dedicated slide
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Slide" button to add multiple Leadership Team slides
  - Per slide: Name dropdown/search (fetched from approved profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - "Role" text field (e.g., "President", "Vice President", etc.)
- **Slide Layout (side-by-side, NOT grid):**
  - LEFT side: Large photo (red rounded-corner border)
  - RIGHT side: Role text (large, black, bold) with gray vertical bar accent + Name below (large, black, bold) with gray vertical bar accent
  - Layout is horizontally balanced — photo takes ~40% left, text takes ~60% right

---

## Membership Committee

- **Title:** "Membership Committee" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search (fetched from approved profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - "Role" text field per member (e.g., "MGC", "Attendance", "Referral", "Application Review", "Policy & Procedure")
  - Can add multiple members (max 6 per slide)
- **Slide Layout (flowchart-style with arrows):**
  - Each member = photo (red rounded-corner border) + red arrow with role label
  - Row 1: up to 3 members, arrows flowing left → right
  - Row 2: up to 3 members, arrows flowing left → right
  - **Arrow size is fixed/consistent** — does not change regardless of role text length
  - Role text is white, bold, inside the red arrow
  - Photos and arrows are evenly spaced
  - Max 6 per slide (3 per row, 2 rows)
  - If more than 6 members → auto-split into multiple slides (6 per slide)

---

## Visitor Host Team — Lead (Side-by-side layout)

- **Title:** "Visitor Host Team" (top, red, bold, italic)
- **Same layout as Leadership Team** — side-by-side: photo LEFT (red rounded border), role + name RIGHT with gray vertical bar accent
- **One member per slide** — each lead gets their own slide
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Slide" button to add multiple slides
  - Per slide: Name dropdown/search → photo auto-fills + "Role" text field
- **Slide Layout:** Photo ~40% left, role + name ~60% right

---

## Visitor Host Team — Members (Grid layout)

- **Title:** "Visitor Host Team" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts based on member count (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Extended LT

- **Title:** "Extended LT" (top, black, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - "Role" text field per member (e.g., "One Plus Coordinator", "Power Team Coordinator", "Events Coordinator")
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo (red rounded-corner border) + role (black, bold, centered below photo) + name (red, centered below role)
  - Grid: max 4 per row, 2 rows
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Silver Club Members

- **Title:** "Silver Club Members" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Vilfredo Club Members

- **Title:** "Vilfredo Club Members" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Double Diamond Club Members

- **Title:** "Double Diamond Club Members" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Green Smiley Members

- **Title:** "Green Smiley Members" (top, red, bold)
- **Data Source:**
  - **Auto-fetch:** Members who have been **green in the last 3 consecutive months** (from Traffic Lights Report)
  - **Manual:** "Add Member" button also available for manual additions
- **Web Form:**
  - Auto-populated list from Traffic Lights (3 consecutive green months)
  - "Add Member" button → name dropdown/search → photo auto-fills (for manual additions)
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Mentor Coordinator



- **Title:** "Mentor Coordinator" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - Name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Mentors



- **Title:** "Mentors" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Video Slide

- **No title** — just the video
- **Video area (full slide):**
  - If user uploads a video → embed the video on the slide
  - If no video uploaded → show black rectangle as placeholder
- **Web Form:** Video upload/picker field

---

## Global Stats - Last 12 Months

- **Title:** "Global Stats - Last 12 Months" (top, red, bold)
- **Layout:** 5 stat cards in pyramid arrangement, each = fixed icon + editable number (red, bold) + fixed label (black)
  - **Top center:** List icon + Chapters value
  - **Middle row (2 cards):** Globe icon + Countries value | People icon + Members value
  - **Bottom row (2 cards):** Network icon + Referrals value | Money bag icon + Business value
- **Icons and labels are fixed/static** — only the numbers change (but icons may change in future)
- **Web Form:** 5 text input fields — Chapters, Countries, Members, Referrals, Business

---

## India Stats - Last 12 Months

- **Title:** "India Stats - Last 12 Months" (top, red, bold)
- **Same layout as Global Stats** — 5 stat cards in pyramid arrangement
  - **Top center:** List icon + Chapters value
  - **Middle row:** People icon + Indian Members value | India map icon + Cities value
  - **Bottom row:** Network icon + Referrals value | Money bag icon + Business value (in rupees)
- **Icons and labels are fixed/static** — only numbers change
- **Web Form:** 5 text input fields — Chapters, Indian Members, Cities, Referrals, Business

---

## Average Value of a Seat

- **Title:** "Average Value of a Seat" (top, red, bold, italic)
- **Layout:** Simple — one large amount centered on slide
  - Amount in large black bold text (e.g., "Rs. 75,32,000/-")
  - "Per Annum" below in red, bold
- **Web Form:** One text field — user enters the rupee amount

---

## Ahmedabad Region Stats (Till Date)

- **Title:** "Ahmedabad Region Stats (Till Date)" (top, red, bold, italic)
- **Layout (side-by-side):**
  - **LEFT:** Large photo (red rounded-corner border) — uploadable image
  - **RIGHT:** 3 stat boxes stacked vertically (red border), each with:
    - Number (black, bold, large) + Label (black, below)
    - e.g., "3090+" Members, "60" Chapters, "200+" International Awards
- **Structure is fixed** (3 boxes on right) — only values change
- **Web Form:**
  - Image upload field
  - 3 pairs of fields: Value + Label for each stat box

---

## Purpose & Overview

- **Title:** "Purpose & Overview" (top, black, bold)
- **Layout:** Title + one large image centered on slide
- **Web Form:** Image upload field only

---

## Our Core Values

- **Title:** "Our Core Values" (top, red, bold, italic)
- **Completely static slide** — no editable fields
- **Layout:** 2-column grid with icons:
  - Row 1: Givers Gain (handshake icon) | Traditions (gears icon)
  - Row 2: Building Relationships (people icon) | Positive Attitude (mind icon)
  - Row 3: Lifelong Learning (bulb icon) | Accountability (checkmark icon)
  - Bottom center: Recognition (trophy icon)
- Each value = gray icon + red bold text, side by side

---

## Education Slot

- **Title:** "Education Slot" (top, red, bold)
- **Layout:** Title + one large image centered on slide
- **Web Form:** Image upload field only

---

## Networking Education

- **Title:** "Networking Education" (top, red, bold, italic)
- **Layout:** Single person centered — photo (red rounded-corner border) + name below (black, bold, centered)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:** Name dropdown/search → photo auto-fills from profile

---

## Champions of the Month

- **Title:** "Champions of the Month" (top, red, bold)
- **Layout (side-by-side):**
  - LEFT: Dark gray/black arrow banner with category text (white, bold) — e.g., "Referral Champion"
  - RIGHT: Photo (red rounded-corner border)
- **One champion per slide**
- **Add Slide button** to add multiple champion slides
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form per slide:**
  - Name dropdown/search → photo auto-fills from profile
  - Category/achievement text field (e.g., "Referral Champion", "TYFCB Champion")

---

## Gold Sponsor Video

- **No title** — just the video
- **Video area (full slide):**
  - If user uploads a video → embed the video on the slide
  - If no video uploaded → show black rectangle as placeholder
- **Web Form:** Video upload/picker field

---

## New Induction (Title Slide)

- **Static title slide** — no editable fields
- **Layout:** "New Induction" text centered on slide (red, bold, very large)

---

## New Induction Member

- **No title at top**
- **Layout:** Single person centered:
  - Photo (red rounded-corner border, centered)
  - Name below (red, bold, centered) — auto-fill from approved profile reviews
  - "Category: ..." text (black, centered) — manual text field
  - "Company: ..." text (black, centered) — manual text field
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Slide" button for multiple new induction members
  - Per slide: Name dropdown → photo auto-fills + Category text field + Company text field

---

## BNI Code of Ethics

- **Title:** "BNI Code of Ethics" (top, red, bold)
- **Completely static slide** — no editable fields
- **Layout:** 6 ethics statements stacked vertically, each with:
  - Red diagonal accent/flag icon on left + statement text (black) on right
  - Small footnote at bottom in italic
- Statements:
  1. I will provide the quality of services at the prices that I have quoted.
  2. I will be truthful with the members and their referrals.
  3. I will build goodwill and trust among members and their referrals.
  4. I will take responsibility for following up on the referrals I receive.
  5. I will display a positive and supportive attitude with BNI members.
  6. I will live up to the ethical standards of my profession.*

---

## Weekly Presentation (Title Slide)

- **Static title slide** — no editable fields
- **Layout:** "WEEKLY PRESENTATION" text centered on slide (black, bold, very large)

---

## Weekly Presentation Member Slide

- **Title:** "Weekly Presentation" (top-left, black)
- **Slide order:** Arranged automatically based on **seating arrangement** order
- **Data Source:** All fields auto-fill from **approved profile reviews**:
  - Name → auto-fill
  - Photo → auto-fill from profile
  - Category → auto-fill from profile
  - Company/Business Name → auto-fill from profile
  - Next Presenter → auto-fill (next person in seating arrangement sequence)
- **Web Form:**
  - Name dropdown/search → all fields auto-fill from profile
  - Optional: Video upload field (replaces photo)
- **Countdown Timer:**
  - Embedded countdown: 30 → 0 (counts down in real-time)
  - On first click/enter → countdown stops, moves to next slide
  - Displayed in black box at bottom-right corner
- **Layout — Photo mode (no video):**
  - LEFT: Photo (red rounded-corner border)
  - RIGHT: Name (red, bold, large) + Category (black, bold) + Company name (blue/teal)
  - Bottom: "Next Presenter – [name]" (black)
  - Bottom-right: Countdown timer box
- **Layout — Video mode (video uploaded):**
  - LEFT sidebar (narrow, dark background): BNI Kronos logo (top) + small profile photo + name below (white) + company logo below
  - RIGHT (takes ~80% of slide): Video/image fills the space
  - BOTTOM bar: "Category: [category]" (left) + "Next Presenter – [name]" (center) + Countdown box (right)
  - If video >= 30 seconds → auto-trim to 30 seconds
  - If video < 30 seconds → keep as-is, no trimming

---

## Did We Skip Anyone

- **Static slide** — no editable fields
- **Layout:**
  - Title: "Members Weekly Presentation" (top, black, bold)
  - Subtitle: "Did We Skip Anyone" (red, bold, below title)
  - Large gray question mark icon centered on slide

---

## Visitor Introductions

- **Title:** "Visitor Introductions" (top, black, bold)
- **Layout:** Title + one large image centered on slide
- **Web Form:** Image upload field only

---

## Welcome Visitors

- **Title:** "Welcome Visitors" (top, red, bold)
- **Layout:** Numbered list of visitors, each entry:
  - `1. [Name] – [Category]` (name in black bold, category in red)
  - `(Invited By – [Member Name])` (black, bold, indented below)
  - Auto-numbered sequentially (1, 2, 3...)
- **Web Form:**
  - "Add Visitor" button
  - Per visitor: Name (manual text) + Category (manual text) + Invited By (manual text)
- If too many visitors for one slide → auto-split into multiple slides

---

## Silver Sponsor + Video (Paired)

- **Silver Sponsor and Video slides always come in pairs** — each Silver Sponsor slide is immediately followed by its own video slide
- **"Add Silver Sponsor" button** → adds a new pair (Silver Sponsor slide + Video slide)
- **Silver Sponsor slide:** Same as defined earlier (name + photo from approved profile reviews, grid layout, max 8)
- **Silver Sponsor Video slide:**
  - **No title** — full-screen video
  - If user uploads a video → embed the video (takes entire slide)
  - If no video uploaded → show black rectangle as placeholder
  - **Web Form:** Video upload/picker field per pair

---

## Vice-President's Report (Title Slide)

- **Static title slide** — no editable fields
- **Layout:** "Vice-President's Report" text centered on slide (red, bold, very large)

---

## Vice-President's Report — Stats Slides

- **All slides share the same layout:**
  - Title: "Vice-President's Report" (top, red, bold)
  - Subtitle: Fixed metric label (red, bold, below title)
  - Value: One large number/amount centered (red, bold, very large)
- **Always exactly 6 stat slides** — no adding/removing
- **Subtitles are fixed** — only values change each week
- **Web Form:** One input field per slide for the value

| Slide | Subtitle (fixed) | Field |
|-------|------------------|-------|
| 1 | Total Referral Passed Till Date | Number input |
| 2 | Total Business Done Till [Month] | Amount input + Month text field |
| 3 | Average Value of one Referral | Amount input (Rs.) |
| 4 | Average 3 Months Referrals | Number input |
| 5 | Total Visitors Till Date | Number input |
| 6 | Referral Passed Last Month | Number input |

---

## Top 5 Vacant Categories

- **Title:** "Top 5 Vacant Categories" (top, red, bold)
- **Layout:** Numbered list (1-5), each entry = category name (black, bold, large)
- **Always exactly 5 entries** — no adding/removing
- **Web Form:** 5 text input fields (one per category)

---

## Secretary Treasurer's Report (Title Slide)

- **Static title slide** — no editable fields
- **Layout:** "Secretary Treasurer's Report" text centered on slide (red, bold, very large)

---

## Speaker Rotation

- **Title:** "Speaker Rotation" (top, red, bold)
- **Layout:** 2x2 grid — 4 boxes, each with:
  - Date in red banner badge (e.g., "01-04-2026")
  - Speaker name(s) below (black, bold) — can be 1 or 2 names with "&"
  - Optional: "Launchpad: [name]" line (red text, below speaker names)
- **Always exactly 4 slots** — shows 4 upcoming weeks
- **Web Form per slot:**
  - Date (manual text field)
  - Speaker name(s) (manual text field)
  - Launchpad name (optional manual text field)

---

## Feature Presentation

- **Title:** "Feature Presentation" (top, red, bold)
- **Layout:** Title + one large image centered (red rounded-corner border)
- **No names** — just the image
- **Web Form:** Image upload field only

---

## Launch Pad

- **Title:** "Launch Pad" (top, black, bold)
- **Layout:** Single image centered (red rounded-corner border) — no name text
- **Web Form:** Image upload field only

---

## Power Slot Configuration

- **Before generating R&T slides, ask admin:** "How many power slots?"
- **Power Slots are blank slides** distributed evenly among the Referrals & Testimonials member slides
- **Formula:** Total members ÷ (Number of power slots + 1) = members per segment
  - Example: 2 power slots, 90 members → 90 ÷ (2+1) = 30
  - Flow: 30 R&T member slides → **Power Slot** → 30 R&T member slides → **Power Slot** → 30 R&T member slides
  - Example: 3 power slots, 90 members → 90 ÷ (3+1) = ~22
  - Flow: 22 → **Power Slot** → 22 → **Power Slot** → 22 → **Power Slot** → 24 (remaining)
- **Power Slot slide:** Currently blank — content TBD

---

## Referrals & Testimonials — "I Have"

- **Title:** "Referrals & Testimonials" (top, black, bold)
- **Subtitle:** "I have:" (red, bold)
- **Completely static slide** — no editable fields
- **Layout:** Fixed list of items with blank lines:
  - Done ____ 1-2-1s
  - ____ Referrals
  - ____ Testimonials
  - ____ Visitors
  - ____ Thank you slips

---

## Referrals & Testimonials Member Slide

- **Title:** "Referrals & Testimonials" (top-left, black)
- **One member per slide** — auto-generated for ALL members
- **Slide order:** Based on **seating arrangement**
- **Data Source:**
  - **Profile reviews:** Name, Photo, Category, Company/Business Name → auto-fill
  - **Traffic Lights Report:** Referrals, 1-2-1s, CEUs → auto-fetched (updates every Tuesday after 9)
  - **Seating arrangement:** Next Presenter → auto-fill (next person in sequence)
- **Countdown Timer:** 15 seconds (hourglass icon + number)
- **Layout:**
  - LEFT: Photo (red rounded-corner border)
  - RIGHT: Name (red, bold, large) + Category (black, bold) + Company name (blue/teal)
  - Below company name: 3 stat cards in rounded-corner boxes:
    - `[X] Referrals` | `[X] 1-2-1s` | `[X] CEUs`
    - Data auto-fetched from Traffic Lights Report
  - Bottom-left: Hourglass icon + "15" countdown
  - Bottom-right: "Next Presenter – [name]"

---

## VP Announcement (Recurring)

- **Title:** "VP Announcement" (top, red, bold) — fixed, same on all instances
- **Same pattern as President Announcement** — set once, apply everywhere
- **This slide appears multiple times** throughout the meeting
- **Data Source:** Fetch member names from **all profile reviews**
- **Web Form:**
  - Name dropdown/search (fetched from profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - Only needs to be configured once
- **Slide Layout:**
  - Single person photo (centered, red rounded-corner border)
  - Name below photo (red, bold, centered)

---

## Secretary Treasurer's Report — Upcoming Renewals

- **Title:** "Secretary Treasurer's Report" (top, red, bold)
- **Subtitle:** "Upcoming Renewals:" (black, bold)
- **Layout:** 3 columns side by side:
  - **Column 1:** "Members who Renewed" (red header) — list of names (green, bold)
  - **Column 2:** "Renewal for [Month]" (red header) — list of names (black, bold)
  - **Column 3:** "Renewal for [Month]" (red header) — list of names (black, bold)
- **Web Form:**
  - Month text field for Column 2 and Column 3
  - "Add Name" button per column — manual text entry for each name

---

## Total Annual Investment

- **Title:** "TOTAL ANNUAL INVESTMENT" (top, black, bold) — BNI Ahmedabad logo (top-left), BNI Kronos logo (top-right)
- **Layout:** 2 cards side by side in rounded-corner boxes:
  - **LEFT card:** "For New Members" (red header)
    - Annual Membership Fees: INR [amount]
    - Annual Experience Fees: INR [amount]
    - Total: INR [amount] + GST
  - **RIGHT card:** "For Renewing Members" (red header)
    - Annual Membership Fees: INR [amount]
    - Annual Experience Fees: INR [amount]
    - Total: INR [amount] + GST
- **Web Form:** 6 amount fields (3 per card — membership fees, experience fees, total)

---

## Inclusions in Experience Fees

- **Title:** "INCLUSIONS IN EXPERIENCE FEES" (top, black, bold) — BNI Ahmedabad logo (top-left), BNI Kronos logo (top-right)
- **Layout:** Rounded-corner box with:
  - "Inclusions:" (red header)
  - 2-column list of items (black text)
- **Web Form:** Text fields for each inclusion item, or "Add Item" button
- **Amounts/items may change** — editable

---

## Total Monthly Investment

- **Title:** "Total Monthly Investment" (inside card, black) — BNI Ahmedabad + Sicilian Ventures logos (top-center), BNI Kronos logo (top-right)
- **Layout:** Large rounded-corner card (gray background) with:
  - "Total Monthly Investment" header
  - "Less than" (red)
  - Amount: "INR [amount]" (red, bold, very large)
  - "+GST per Month" (red)
- **Web Form:** One amount field (the monthly amount)

---

## Training Announcement

- **Title:** "Training Announcement" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Training Event Detail

- **Layout:** Full slide image
- **Web Form:** Image upload field only

---

## Event Announcement

- **Title:** "Event Announcement" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Event Detail

- **Layout:** Full slide image
- **Web Form:** Image upload field only

---

## Symposium Announcement

- **Title:** "Symposium Announcement" (top, red, bold)
- **Data Source:** Fetch member names + photos from **approved profile reviews** only
- **Web Form:**
  - "Add Member" button → name dropdown/search → photo auto-fills
  - Can add multiple members (max 8 per slide)
- **Slide Layout:**
  - Each member = photo in red rounded-corner border + name below (red, bold, centered)
  - Grid auto-adjusts (max 4 per row)
  - If more than 8 members → auto-split into multiple slides (8 per slide)

---

## Secretary Treasurer Announcement (Recurring)

- **Title:** "Secretary Treasurer Announcement" (top, red, bold) — fixed, same on all instances
- **Same pattern as President Announcement** — set once, apply everywhere
- **This slide appears multiple times** throughout the meeting
- **Data Source:** Fetch member names from **all profile reviews**
- **Web Form:**
  - Name dropdown/search (fetched from profile reviews)
  - On selecting a name → photo auto-fills from that member's profile
  - Only needs to be configured once
- **Slide Layout:**
  - Single person photo (centered, red rounded-corner border)
  - Name below photo (red, bold, centered)

---

## Weekly Stats Slides

- **All slides share the same layout:**
  - Title: Fixed metric label (top, red, bold)
  - Value: One large number centered (black, bold, very large)
- **Always exactly 5 stat slides** — no adding/removing
- **Titles are fixed** — only values change each week
- **Web Form:** One number input field per slide

| Slide | Title (fixed) | Field |
|-------|--------------|-------|
| 1 | Total Numbers of 1-2-1 this Week | Number input |
| 2 | Total Numbers of Referrals this Week | Number input |
| 3 | Total Numbers of TYFCB this Week | Number/Amount input |
| 4 | Total Numbers of Visitors this Week | Number input |
| 5 | Membership Added this Week | Number input |

---

## Door Prizes

- **Title:** "Door Prizes" (top, black, bold)
- **Layout:** Title + one large image centered on slide
- **Web Form:** Image upload field only

---

## Dress to Impress

- **Title:** "Dress to Impress" (top, red, bold)
- **Layout:** Title + one large image centered on slide
- **Web Form:** Image upload field only

---

## Golden Mic

- **Title:** "Golden Mic" (top, red, bold)
- **Layout:** Title + one large image centered on slide
- **Web Form:** Image upload field only

---

## Positive Quote

- **Title:** "Positive Quote" (top, red, bold, large)
- **Layout:** Quote text centered on slide (black, italic, large)
- **Web Form:** Multiline text area — user types the quote text

---

## Thank You

- **Static slide** — no editable fields
- **Layout:** "Thank You!" text centered on slide (red, bold, very large)
