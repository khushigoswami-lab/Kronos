# BNI GoGreen: consolidated task list (7 Oct 2026)

**What this is:** every task raised between 1 and 7 Oct 2026, merged and de-duplicated. The sources are:
- the Claude chat "Next branch hotfixes" (5–6 Oct) and its tracker, `Downloads\BNI_Kronos_Task_Tracker.md`;
- the Codex chats "Fix member slide media flow" (1–2 Oct) and "Execute BNI master plan" (2–5 Oct), including the plan file [2026-10-03-bni-master-execution-plan.md](2026-10-03-bni-master-execution-plan.md) with B01–B21 and SW01–SW23;
- the owner's additions on 7 Oct.

**What this is not:** a status report. No task here is marked done. **Rule:** nothing counts as PASS without verification evidence. The planned evidence is (a) technical evidence from logs, the database and rendered decks; (b) testing by people in each real role; and (c) a visual walkthrough by the dev. The verification plan is a separate document that comes after this one.

**Order agreed with the owner (7 Oct):** 1. this task list → 2. plan the environment swap (A01) and do it before any testing → 3. define the UX workflows (TDS v2 process, UX council; W1–W9) → 4. plan the changes → 5. build and verify.

**Columns:**
- `ID`: the area letter plus a number, used everywhere from now on.
- `From`: the item numbers in the 7 Oct chat list, so the original wording can be traced.
- `Master`: the ID in the master execution plan (B/SW), where one exists.
- When a later owner decision changed an earlier one, the latest decision is written here.

---

## A. Platform, environments and release

| ID | Task | Decisions / notes | From |
|---|---|---|---|
| A01 | **Swap the environments.** `next` becomes production at bni.letsdoitsmartly.com, where members do all their work. `master` becomes staging at kronos.letsdoitsmartly.com. Swap the VMs to match. Master's data is replaced with next's current data, because master held only the first tenure. | **Owner, 7 Oct:**
- **Approach:** swap the servers' roles, not the data. Production stays on the bni VM with its live data. `main` is archived (tagged) and fast-forwarded to `next`. CI points `main` at the bni VM and `next` at the old kronos VM.
- **Old domain:** kronos.letsdoitsmartly.com becomes a **permanent redirect** to bni, mapping old paths such as profile and traffic-light links to the new ones. **Staging gets a new hostname** (proposed: staging.letsdoitsmartly.com) on the old kronos VM. Nobody uses kronos.letsdoitsmartly.com any more.
- **Staging data:** a copy of production data, with every email, OTP and WhatsApp message to members switched off and BNI automation off.
- **Before anything:** back up both VMs, and check the old kronos VM for data that isn't on bni.
- **Timing:** plan now, and do the swap before any testing. | 156 |
| A02 | Make CI faster. Phase 1: build and scans run alongside the tests after merge. Phase 2: split the unit tests into parallel parts, add an image build cache, cancel outdated MR runs, add runner capacity. | A 43–46 min merge-to-live is too long; the target is about 15–20 min. Keep every check. Enabling the second runner changes shared infrastructure and needs the owner's OK. | 60, 64, 80 |
| A03 | Deploy and rollback safety. Rollback tags only move forward after an accepted deploy. CI doesn't mask git failures. Rollback keeps healthy replicas until the replacements are proven. | Master: SW04, SW05, SW06 | 113–115 |
| A04 | The database can be built from an empty start: fix the failing old migration `20260411_add_slips_audit_and_profile_otp`, and add a CI check that builds from zero. | | 77 |
| A05 | **Backups.** Check that the hourly staging backup actually runs: the PC folder `G:\BackupStaging\bni-staging` was empty. | | 78 |
| A06 | **Staging housekeeping.** Blue-green containers only. Remove the roughly 48 leftover scratch volumes, clean up automatically after each deploy (keep the current and previous versions), add log rotation, and rotate the Zoho credentials hard-coded in config. | Agents never create anything on staging. Removing volumes needs the owner. | 55, 79 |
| A07 | **PPT storage and staging memory.** Fix "PPT job storage is unavailable": free disk and set the 8 GB PPT limit. Keep staging from running out of memory (OOM). | | 54, 139, 152 |
| A08 | **Deploy policy.** Finish the fixes, then deploy once. Run the tests locally before pushing. The pipeline is fully automated, with no manual approval gates. | | 60, 62 |
| A09 | Office licence on the server, used for automatic PowerPoint render checks. | Owner action | 73 |
| A10 | **Housekeeping.** Close unused rollback MRs such as !362. Keep the staging admin session working for checks. | | 38, 48 |

## B. Security and chapter isolation

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| B01 | **Strict isolation between chapters.** No chapter can reach another chapter's data. This covers Super Admin caching, every nested ID, and sessions of inactive or revoked users. | "The worst scenario" if broken | 96 / B12 |
| B02 | **Pages load the wrong chapter.** /kronos/seating showed Kronos1 or "no chapter selected". Each public slug or token resolves only its own chapter, with no fallback. | | 93 / B02 |
| B03 | The health endpoint shows diagnostics only to an authorised Super Admin. | | SW01 |
| B04 | **Legacy routes with no authentication.** Retire the PPT members, stats, proxy and seating-arrangement routes (they return 410). | | SW14 |
| B05 | **Chapter scoping on PPT routes.** Slide preview and presentation delete are limited to the user's own chapter. | | SW15, SW16 |
| B06 | **Chapter-access grants.** A Chapter Admin can't grant themselves access to another chapter; only a Super Admin can. | | SW19 |
| B07 | **Settings saves.** Two saves at the same time no longer overwrite each other. | | SW21 |
| B08 | **Audit log.** Records which login changed which data. | | 179 |
| B09 | **Rotate the GitLab MAINTENANCE_PAT.** Its value leaked into an agent transcript on 7 Oct. | **Owner, 8 Oct: not rotating** (owner's decision). It is no longer a prerequisite for the swap. | new |
| B10 | **Live Zoho credentials are committed** as defaults in docker-compose.prod.yml. Move them to .env only, and rotate them. | Found by the swap planning, 7 Oct. | new |
| B11 | **Public PIN pages are protected only in the browser.** PublicPinGate hides content client-side, the PIN is stored in plain text, and verify-pin has no rate limit. Data behind the PIN must be checked on the server, the PIN hashed, and attempts rate-limited. Required before M10, the public R&T upload page. | Found by the W6 UX draft on 8 Oct; code reading only, to be verified. **Decided 8 Oct:** M10 reuses the chapter PIN and the server must check it. Remembered PIN access and tokenized reminder links are deferred. | new |
| B12 | **The Postgres port is published on all interfaces** (`0.0.0.0:5433->5432` in docker-compose.yml) on production and staging. Bind it to 127.0.0.1, or remove the mapping, unless something on the LAN needs it; check what uses it first (exporters, backups). | Found during the staging build on 8 Oct. | new |

## C. Accounts, roles and access

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| C01 | **Everything is done through role logins.** Each role sees its own work and to-dos. | **Decided 8 Oct (W4):** for presentation work the Showrunner has the same permissions as the Chapter Admin (owner's words, interpretation to confirm). Not covered: adding, removing or merging members, and billing. Roles & Logins merges into Assignments as "Give login". | 177 |
| C02 | **Showrunner login.** The Showrunner is an existing member with their own login, and gets every page needed to run the PPT (based on /roles). | Showrunners can't approve profiles. The admin chooses who approves: themselves, the VP role or the Showrunner. **Decided 8 Oct (W3, W4):** the Showrunner has the same presentation permissions as the Chapter Admin, including picking roles on slides (owner's words, interpretation to confirm). **Decided 8 Oct (W7):** several approver roles are allowed (VP and/or Showrunner; admin always) with one shared queue; approving your own profile is allowed, logged and labelled. | 101 / B17 |
| C03 | **Showrunner edits a member's profile only with that member's OTP.** | **Owner, 7 Oct (Q4):** applies to the profile form (/profile/kronos) once the chapter is fully set up. The Showrunner doesn't fill forms freely; to update a member's profile they must get the OTP from that member. This replaces the earlier lock/PIN idea. Depends on member OTP (H06), so OTP is needed for this even while OTP on members' own links is "later". The audit log (B08) records the edit. **Decided 8 Oct (W8):** the Showrunner interface waits until member-code authorisation and audit recording work. The member reads a code out at first; the email explains the named helper and the purpose; the authorisation is bound to that member and helper session. | 178 |
| C04 | **Default roles for new chapters.** Copy all of Kronos's current roles, with no holders. Published versions affect only new chapters. Older chapters deactivate or delete their own roles, and history is kept. | **Decided 8 Oct (W4):** default roles, their eligible slide links and the starter layouts are provisioned together. Older chapters get an explicit, non-destructive repair that keeps their own choices. | 107 / B20 |
| C05 | Forgot-password link opens a working help page that uses the existing admin-assisted reset. | | SW09 |

## D. Billing and modules

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| D01 | **PPT setup service at ₹5,000.** | Optional, one-time per chapter, never prorated, excluded from vouchers. **Owner, 7 Oct (Q1):** an optional, pre-ticked line in the normal module checkout, never a standalone payment. If skipped, it can be added in any later checkout or renewal. | 97, 174 / B13 |
| D02 | **Flexible vouchers.** A voucher can cover one module, several or all of them. It can be one-time or multi-use, with or without validity dates. One quote, and usage is counted atomically. | Voucher scope is configured, never read from the coupon's name. **Owner, 7 Oct (Q3): no coupon can make a purchase free. Discounts go up to 99%, but something is always paid.** | 98 / B14 |
| D03 | **Card payments** (only UPI was tested), plus secure completion and recovery. | | 100 / B16 |
| D04 | **Checkout amount.** Explain and fix the case where over ₹12k was shown but ₹1 was charged with TEST1RS. | | 102 / B18 |
| D05 | **Any module can be bought later.** | **Decided 8 Oct (W9):** buying another module later launches the matching wizard and reuses shared setup. | 103 / B19 |
| D06 | **Proration.** Charge actual remaining days in the fixed Apr–Sep or Oct–Mar tenure, for example a November purchase pays about 5 months. Setup stays ₹5,000. | Integer paise, rounded half-up. Example: PPT ₹15,000 bought on 1 Nov → 151/182 days → ₹12,445.05. | 104 |
| D07 | **New module: Chapter TLR,** chapter-level reports (chapter totals, trends, exports), separate from member Traffic Lights. | **Owner, 7 Oct (Q2):** priced at ₹3,000 per tenure (₹500 × 6) for now, prorated by days like the other modules. Pricing must be editable later. | 176 |
| D08 | **Traffic Lights trial for 1, 3 or 6 months,** set up as a coupon by the Super Admin. | **Owner, 7 Oct (Q3):** done through the coupon setup (D02), never free. Discounts go up to 99%, but a payment is always made. | 173 |
| D09 | **Payment return path.** Block open redirects. | | SW10 |
| D10 | **Vouchers page crash.** Selecting a module or chapter breaks the page. | | 85 / B04 |

## E. Onboarding, setup wizards and data fetching

| ID | Task | Decisions / notes | From |
|---|---|---|---|
| E01 | **A setup wizard for each module.** Traffic Lights comes first, because the PPT depends on TLR reports; the others follow. | **Decided 8 Oct (W9):** one wizard per module that reuses setup already completed. One button saves, validates, enables the schedule and starts or resumes fetching. | 169 |
| E02 | **A guided setup after a chapter buys the Presentation module.** Defaults arrive ready (J10, C04), and the wizard asks who holds each role. | **Decided 8 Oct (W9):** the presentation role setup happens during the first-fetch wait and reuses existing assignments. | 175, 194 |
| E03 | **Fetch message.** While reports fetch, show: "This will take 10–15 mins, meanwhile you can wait or close the window." | **Decided 8 Oct (W9):** the exact text stays and queue delays are disclosed separately. One completion-or-failure email goes to the signup address with a return link; in-app status stays authoritative. | 170 |
| E04 | **Make report fetching faster.** | | 171 |
| E05 | **A new chapter's first connection shows something useful within about 5 minutes.** The first fetch is about 15 reports: 12 months of PALMS plus Sponsor, Slip Audit and Visitor. Plan which reports are fetched first, what the user sees at each stage, and the waiting experience. | **Owner, 7 Oct (Q5):** this needs planning and discussion, covering both the backend fetch order and the UX. It becomes UX workflow **W9 "New chapter's first connection"**. Linked to E04 (faster fetching) and E06 (12 months). **Decided 8 Oct (W9):** Stage 1 (current PALMS, Roster, Training) gives members, details and scores, subject to the fee rule. Visitor is left out until verified. The 5 minute target and the 10-15 minute text are measured against the expanded workload before they are trusted. | 172 |
| E06 | **12 months of history for new chapters,** not 6, for scoring and Evolution. | **Decided 8 Oct (W9):** history loads after Stage 1, PALMS then Sponsor, newest month first; successes are kept and recoverable failures retry within bounds. | 162 |
| E07 | **History completeness as a standard process for all chapters.** Fetch the months the scoring window needs, find and fill gaps, and say so clearly when history is incomplete instead of counting gaps as zero. | Builds on the Feb–Apr backfill done for Kronos **Decided 8 Oct (W9):** a reliable join date is the expected coverage boundary. Unavailable pre-joining history is told apart from missing expected months and never counted as zero. | 52 |
| E08 | **Where pre-joining history comes from for new chapters.** | Needs discussion **8 Oct (W9):** admins are not asked to reconstruct it. The source of a reliable join date is still open. | 52 |

## F. BNI data, automation and scoring

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| F01 | **R&T lock.** The fetch at 21:30 IST on the evening before each meeting always runs and locks that meeting's R&T data. Later fetches never change it. | The owner observed it on 6 Oct (done around 21:34, no fetch afterwards). **Needs verification evidence.** | 43 |
| F02 | **Automation follow-ups.** A lock status line in Settings → BNI Automation. Fix the "next run" date that jumps to 1 Nov. Retry and time-zone handling. A running job at 21:10. The 10-candidate limit. Visitor fetch failing daily. | Fix "no automatic fetches until 1 Nov" before the 14 Oct meeting. **Decided 8 Oct (W9):** Visitor is left out of the first sync until its submission and fetch paths are verified, then runs last. | 70 |
| F03 | **Status polling must not re-enable a manually disabled schedule** or queue jobs. Enable, reconnect and backfill become explicit commands. | | SW20 |
| F04 | **Worker profile submit.** Writes are tied to the job's chapter, and identical resubmits are idempotent. | | SW02, SW03 |
| F05 | **BNI credential status** is chapter-scoped and read-only on GET. | | SW18 |
| F06 | **TYFCB and membership fee for new chapters.** A fee of 0 breaks the TYFCB score and the "Total Business Done" slide. Make the fee required at chapter setup and editable, and block scoring while it is 0. | **Owner, 7 Oct (Q6):** "member fees" means the chapter membership fee (Kronos: ₹45,795). **Decided 8 Oct (W9):** the fee is asked on the progress panel during the first-fetch wait (editable; currency, period and purpose explained). Fetching goes ahead, but scores stay hidden until a non-zero fee is entered. A Chapter Admin gets a correction path without an operator. | 44 |
| F07 | **Sponsor points are 0 for everyone.** The sponsor import has failed daily since 4 Oct, and the fetch path never stores sponsors. | | 75 |
| F08 | **The Upload page misreads BNI PALMS Excel files.** The header is off by one, and medical leave counts as absent. | | 76 |
| F09 | **Evolution page fixes.** Averages count empty months as 0. Also: the October row; a fee change rewrites past colours; preview months; skip inactive members. Merge Jinal Shah's 2 records. | **Owner, 7 Oct:** Jinal Shah is one person; the inactive record is the old one. Merge it into the active record and keep the history. **Decided 8 Oct:** duplicates merge into the active record by default ("Keep (current)") with a recoverable preview. The profile consolidation link is reused only once it is verified to keep all member relations. | 74 |
| F10 | **Green Smiley calculation is correct.** Green in each of the last 3 months, using complete history. | The Feb–Apr backfill was loaded on 6 Oct. **Needs verification.** | 52 |
| F11 | **Strict date parsing in attendance and reports,** so dates such as 31 Feb are rejected. | | SW23 |
| F12 | **Data check:** Mit Patel's Feb–Apr TYFCB of about ₹76 lakh. | | 82 |

## G. Traffic lights

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| G01 | **In Progress is the default period** on the traffic-lights page and every linked page. | Past = Apr–Sep, In Progress = May–Oct, Projected = Jun–Nov (rolling). | 91 / B11 |
| G02 | **"How to earn CEU" link with proper details.** | Use the current production page as the reference. | 155 |
| G03 | **Viral Shah missing from the first page** even though search shows rank 24. | | 138 |
| G04 | **Player card scores don't match the totals** (cards show 90, the total shows 85). | | 138 |
| G05 | **The generator picks the latest activity month per chapter,** not across all chapters. | | SW17 |

## H. Member profiles and profile reviews

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| H01 | **Profile form submit, approve and reject all work.** Approving must never fail; fix "Unexpected end of JSON input" on Dolly's approval. | Spec → quality → TDD. Approval never overwrites BNI member data. Fixed-choice answers are stored as fixed choices. **Decided 8 Oct (W7):** approval saves atomically, blocks repeat clicks and checks the real status after a lost response. Result emails go out only after the decision is committed. | 50, 51 |
| H02 | **Validate at submission.** The form refuses invalid input with a clear message next to the field. For older submissions only: an invalid required field blocks approval, and an invalid optional field is skipped with a warning. | Q5 decision **Decided 8 Oct (W8):** four fields are required (first name, last name, company, display category). Errors name the field, and the first invalid field is opened and focused. | 51 |
| H03 | **Members can resubmit at any time** to update their product photos and videos. Fix "This draft was submitted in another session… Couldn't save draft". | **Decided 8 Oct (W8):** the form opens on the latest relevant saved work, including rejected edits. Every version is kept. | 153 |
| H04 | **Submitted members appear automatically in Profile Reviews,** with all their details and photos. | **Decided 8 Oct (W7):** whole-profile approval only, in one shared queue for every allowed approver. | 190 |
| H05 | **Photos and logos can be replaced but never removed.** | Q6 decision **Decided 8 Oct (W8, W7):** photos and the video are both stored and one mode is shown; switching never deletes. Photos and logos are replaced, never removed, and the server enforces it. The scope for individual product tiles is still open. | 51 |
| H06 | **Profile OTP on/off per chapter.** | OTP is not urgent; turn it on later. Every member needs a real email address first. **Decided 8 Oct (W8):** member OTP stays off for now. When enabled, codes go only to the stored member email, so real emails come first. | 90 / B10 |
| H07 | **OTP security.** Codes go only to the member's stored email. Retire the legacy uploader that allowed path traversal and SVG files. | | SW11, SW12 |
| H08 | **"Copy link" on the Profiles page** produces a working member form link. | **Decided 8 Oct (W8):** personal links are the default: one "Copy member link" per member with a ready-made message. Email for usable addresses comes once delivery support exists; bulk sending is deferred. | SW13 |
| H09 | **Consolidate test-kronos / Kronos1 into Kronos.** Copy the 3 approved reviews, redirect the old links, then remove the chapter (never hard-delete while old links depend on it). | Hide it from dropdowns now. Live data belongs only in Kronos. | 45, 135 |
| H10 | **LT20 chapter logo on the left of the profile form.** | | 94 / B03 |
| H11 | **Find why member photos were missing after the import from main.** | | 143 |
| H12 | **Members without photos.** Message 7 members: Aagam Shah, Bakulmama Shah, Dr. Nitinkumar Rathod, Hardik Chandarana, Jaydeep Desai, Kavit Shah, Nachiket Kaneria. | Owner and admin action | 41 |
| H13 | **Never lose profile data.** Members, drafts, submissions, reviews, history and media are preserved through every change. | Master P01–P18 **Decided 8 Oct (W7, W8):** an approval can be undone from a persistent, member-specific Undo, and every submission version is preserved. | 105 |

## I. Seating

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| I01 | **Seating works.** Select a member per seat, lock, shuffle, import from xlsx (no skipped rows), and alphabetical dropdowns. | Occupied seat swaps; empty seat moves. Only explicit locks; import adds none. Shuffle includes all active members. VISITOR and Vacant Category get no seat. Seats 1 and 2 are fixed. **Decided 8 Oct (W5):** active members without a seat are appended automatically and departed members leave effective seating at once. The published order stays until replaced. Publish stays separate from Generate. | 92 / B01 |
| I02 | **A process for new members not yet listed by BNI,** such as Deepak at seat 15. Admins add them, and until BNI lists them they get a **photo, profile and seat, and appear on every slide**. The BNI refresh leaves them alone, then links them to the BNI record without creating a duplicate. | **Owner, 7 Oct:** confirmed, "till then we would want picture, profile, seating, all of it". Deepak currently shows as "Deepak" with no photo. **Decided 8 Oct:** Waiting members are protected from the sync. A BNI row links automatically only on a unique exact name match; otherwise "Needs review" with no preselected answer. One non-blocking prompt at 45 days, default Keep waiting. | 42, 56 |
| I04 | **Remove old members once they're inactive.** Adding new members is I02; both go into UX workflow W10. | **Owner, 7 Oct:** "keep deleting old people once they are inactive." **Plan carefully.** The BNI fetch marks anyone it doesn't list as inactive, and that includes hand-added new members such as Deepak (I02). Hard deletes would also erase past scores, Evolution history and old decks. Proposal for the change plan: members who have left are hidden from every list, picker and slide straight away, and archived after a grace period. Members created by hand while waiting for BNI are never auto-removed. Needs the owner's OK on the exact rule. **Decided 8 Oct:** hide now, archive after 30 days, keep history forever, never hard-delete. "Recently removed" allows undo during the 30 days. Every importer applies the 50% guard. | new |
| I03 | **Seating extras** (power team, pairs, defaults) accept only the chapter's own active members. | **Decided 8 Oct (W5):** the unused Power team marker is removed. | SW22 |

## J. PPT: themes, layouts and slide masters

| ID | Task | Decisions / notes | From |
|---|---|---|---|
| J01 | **Layouts work like PowerPoint slide masters.** Editing a layout updates every slide using it. Layouts decide which member fields show. Styling comes from data, never hard-coded. | Phase 2 slide-master engine **Decided 8 Oct:** Save is explicit and live on every slide using the layout, with lasting Undo and no Apply step. Existing slides are migrated to live references first. | 9, 72, 113, 136 |
| J02 | **Theme change, LT19 → LT20.** Admins swap the background, header, footer, logos and colours. Themes are named and switchable, with a preview before switching. It must be properly tested. | LT20 is active on staging. **Decided 8 Oct (W1):** edits are drafts and go live only through "Use this theme", with durable recovery. Preview is automatic samples plus the full trial through Generate and Download. Chapter Admin, Super Admin and Showrunner may switch. | 6, 12, 37 |
| J03 | **Every chapter layout is fully customisable:** header, footer, logo and content areas, applied easily to the slides that need it. | **Decided 8 Oct (W1):** an admin builds an LT20-style theme alone; the developer-only controls sit under "More options". | 182 |
| J04 | **The Layouts page creates, manages and stores every layout properly.** Layouts are mapped to slides and chapters and available during generation. Proper names: no "Recovered…" or "Default · key". Store the deck properly. | **Decided 8 Oct:** hide the "Presentation Deck" mode and "Store the deck here"; rename the old layouts once, keeping references. | 4, 183 |
| J05 | **Only two layout categories for member slides: single-member and multi-member.** The chapter chooses: 4 people as single gives 4 slides, and as multi gives 1 slide. Multi-member covers up to 8 people, with a per-chapter cap. | Replaces the per-count design **Decided 8 Oct:** single vs multi is chapter-wide only. The hidden per-role override is removed (the owner overruled the council tie-break). Multi covers 2 to 8, default 8. | 147, 159 |
| J06 | **Fields under each photo:** Name is compulsory. Category, Role/Assignment title and Company name are optional, in any combination, for single and multi. | Retires the per-role "Subtitle display mode". **Decided 8 Oct:** the fields belong to the layout; the per-role subtitle setting is retired. | 151, 160 |
| J07 | **Category-wise layout library:** video layouts (title plus video, full-bleed with no header or footer plus a branded variant, half and half), with no overlap with the header or footer. | **Decided 8 Oct:** keep the four existing video designs, add none without an unmet need, and check them for header and footer overlap. | 141 |
| J08 | **Make the applied theme or layout clearly identifiable while editing.** Preview the currently selected PPT. | **Decided 8 Oct (W1):** the heading and a status line name the chapter, the theme being edited, the theme in use and the draft save status. | 87, 99 / B06, B15 |
| J09 | **LT20 look rules:** no page numbers; every photo and placeholder is a plain rectangle; all titles are blue and upright, at one size that shrinks only to fit; titles sit clear of the header art and are raised on grid slides. | **Decided 8 Oct (W1):** the LT20 look rules live in theme data, and Theme A output stays byte-identical. | 14, 15, 19, 47 |
| J10 | **A default set of slides plus layouts** as a starter for every chapter. | 7 Oct decision **Decided 8 Oct:** the starter set is today's confirmed weekly starters plus the two member kinds and the four video designs, subject to the owner approving the exact inventory and field mix. | 194 |
| J11 | **LT20 follow-ups:** video posters; a fallback for unreadable videos; undo the 2.5881 keep-out change. | | 71 |
| J13 | **Chapter logos come from the active theme on every page:** public scoreboard and PIN pages, the profile form, everywhere. Today they are hard-coded files tied to the chapter name (`chapter-logo.png` is LT19 on public pages, `kronos-lt20.jpeg` on the profile form), so switching themes (LT20 to LT21) needs a code change. | **Owner, 8 Oct:** a quick fix now puts LT20 on public pages; this is the proper version, part of J02. **Decided 8 Oct (W1):** one public-logo field per theme, prefilled; warn (do not block) if it is absent. Used on the scoreboard, PIN page and profile form. | new |
| J12 | **Use production (kronos.letsdoitsmartly.com) and older decks** (e.g. 2026-07-14, 2026-04-21) as the reference for static per-slide content. | | 35, 146 |

## K. PPT: Slide Manager, assignments and editing

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| K01 | **Add Slide syncs and numbers correctly.** Any slide added through Add Slide joins the presentation automatically with the correct sequential number, and appears in the ZIP preview. Check all the Add Slide types. | 6 Oct root cause: decks were built from a saved slide list, so newer slides were left out. **Decided 8 Oct:** saved decks are removed (see K09), so a saved list can no longer leave newer slides out. | 8, 61, 181 |
| K02 | **PowerPoint Embed in a "Presentation" slide** uploads, previews and launches correctly. | | 61, 186 |
| K03 | **Role-to-slide links stay consistent.** Slide Manager wrongly shows "no role linked" for linked custom slides. | | 61 |
| K04 | **Slide copies are exact copies.** The original drives them all: one President slide, one Visitors slide reused 2–3 times. | **Edit is blocked on copies** (7 Oct). **Decided 8 Oct:** a copy follows the original live (content, layout, role, people) and keeps its own position and on/off switch. Deleting an original that has copies is blocked and lists the copies with links; a separate recoverable "Delete all" exists. | 7, 157 |
| K05 | **Every non-copy slide has a manual Edit** for content, layout, images and text before generating. | 7 Oct | 184 |
| K06 | **One consolidated editing experience.** Member details stay sourced from the profile and assignments, but are shown and reached from the slide's Edit screen: a "who's on this slide" picker, read-only member fields with "Edit profile" shortcuts, and no per-slide overrides of member facts. | Proposal; to be shaped in the UX workflow stage. **Decided 8 Oct:** people on a Designation slide come from Assignments and are read-only there; a Showrunner can select roles on slides (W4 decision: same presentation permissions as the Chapter Admin; owner's words, interpretation to confirm). | 11, 67, 195 |
| K07 | **Assignments page:** fix updating roles and linking slides, and improve the UX. | **Decided 8 Oct (W4):** reproduce the failure first. Saves become immediate with row-level Saving, Saved and Failed, and Undo. The single-role review screen goes once inline preview, confirmed saving and recovery exist. | 167 |
| K08 | **Bulk slide linking from suggestions:** select several, preview, apply together, undo. | **Decided 8 Oct (W4):** an unambiguous suggestion links automatically with the result and Undo; otherwise an inline text preview and one apply action. One stable repair entry point; the full link table sits under "Advanced". | 108 / B21 |
| K09 | **Slide Manager follow-ups:** a layout guard so a mismatched layout never breaks the deck; the Designation preview; a layout picker filter; the saved deck order drifting from Slide Manager order. | **Decided 8 Oct:** saved decks are removed. Generation uses the live Slide Manager order and each slide's enabled state. First check on staging whether any chapter has a saved deck set as default. | 81 |
| K10 | **Welcome slide gets a photo attachment** plus whatever the chapter wants: title, date, day. | **Decided 8 Oct:** one fixed Welcome photo and a remembered title; date and day derived when available. | 158 |
| K11 | **Sections follow the meeting script's flow.** | There is no written script yet; use the current decks' order. **Decided 8 Oct:** merge overlapping sections using the most recent good deck, with a recoverable migration. | 185 |

## L. PPT: member slides and rule-driven slides

| ID | Task | Decisions / notes | From |
|---|---|---|---|
| L01 | **Multi-member slides:** photo, name, role, category or company per assignment, for 1–8 members, with no overlap and the whole page used. Names and companies sit under each photo, never outside the grid. | | 1, 142 |
| L02 | **Fixed positions and sizes on every member slide.** Photo, name, role, category and company always sit in the same place for each member count, with consistent photo sizes and alignment throughout. | Fixed sizes per count: 2 = 3.82×4.24, 3 = 3.08×3.42, 4 = 2.59×2.88, 5–7 = 1.47×1.63, 8 = 1.10×1.22 in. | 25, 27, 46, 165 |
| L03 | **Slide-specific member layouts:** One Plus and Four Diamonds (text sizes), Chapter Partners (small photos, wrong names), Gold Sponsor (hard-coded; rebuild on a layout), President Announcement, VP. | | 10, 24, 26, 149 |
| L04 | **Display Category doesn't show in the PPT** even when members filled the form. | | 164 |
| L05 | **Joining year comes from the joining date** and shows on the relevant slide. | | 192 |
| L06 | **Birthday announcements** take the birthday and photo from the profile review form. | | 193 |
| L07 | **Champion of the Month cards with photo and name:** complete pagination; category leaf name; company names in title case; a month label such as "September 2026"; no "Page" labels; rule-based with no role cap. | **Owner, 7 Oct:** no CEU or Testimonials categories; keep the current categories. | 5, 30, 89 |
| L08 | **Even distribution across slides.** Members are spread evenly by each category's count and the per-slide maximum (default 8), e.g. 18 → 6+6+6, not 8+8+2. Ties sort alphabetically. Covers Champions (including Max Visitors Invited) and Green Smiley. | | 59, 163 |
| L09 | **Clubs and Recognition slides** (Silver, Gold, Vilfredo, Green Smiley…) show members from the Slide Rules; they showed "no data". | | 134 |
| L10 | **Sorting on assignment and rule-driven slides:** A–Z, Z–A, or a custom number order set by the admin. | 7 Oct | new (1.2) |
| L11 | **Renewals slide:** member boxes sized, spaced and aligned inside the layout. Two tables, one frame per filled column. Names come from data, not typed by hand. | | 29, 191 |
| L12 | **Total Annual Investment:** the title overlaps the table. | | 28 |
| L13 | **Success Story:** all members on one slide, names only, without breaking the deck. | | 66 |
| L14 | **Slides 50–127 are mostly empty,** including Weekly, Referral and Testimonial slides. | | 144 |
| L15 | **Slide-specific fixes:** slide 148 cut-off date "29 July 202"; slides 42–43 number and icon overlap; slides 234/236 frame lines crossing titles; welcome title centred; slide 45 spacing; slide 142 missing value; slide 114 width margin. | Slide numbers are from the 5–6 Oct decks. | 21, 22, 30 |

## M. PPT: Weekly Presentation and R&T

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| M01 | **Weekly and R&T have their own layout system:** branded background, the same timer size on every slide, LT20 typography. | | 2, 145 |
| M02 | **Approved profile-review media reaches the deck.** A video plays in its box, cut to the timer (30 s). Several photos play as a slideshow within the timer. Video wins when both exist. Portrait videos are never stretched. | **Decided 8 Oct (W7):** a video shorter than the timer plays once. There is no per-member playback choice. | 13, 20, 83 / B07 |
| M03 | **The video box is placed where the admin defines it** in the layout, not across the whole split screen. | | 88 / B08 |
| M04 | **The product video made from photos** uses the selected layout or theme's background and styling. | | 189 |
| M05 | **Status borders on Weekly and R&T photos:** thick enough to see; today they are too thin and hard to see. The traffic-light colours from the previous month are kept. **Make the border customisable** in the Weekly/R&T layout or theme settings: thickness, and optionally the colour per status, with a live preview. | 6 Oct: 12 pt, inside the photo edge, LT20 only. **Owner, 7 Oct:** re-raised it and asked for the border to be customisable somewhere. Fits the Weekly/R&T layout system (M01) and theme settings (J02). **Decided 8 Oct (W1):** thickness first, optional per-status colours under "More options", traffic-light defaults, 12 pt for Theme B-style starting defaults and a second non-colour cue by default. The exact range is checked against rendering. | 40 |
| M06 | **R&T slide order:** 1-2-1s, then Referrals, then CEUs. | | 58 |
| M07 | **Power Slot and Fastest Finger First are spaced evenly** through Weekly and R&T: members ÷ (slots + 1). Configurable per chapter, optional, and able to use other slides. | **Decided 8 Oct (W5):** spacing is calculated automatically by nearest rounding and never after the last member. Any enabled slide can be spread, and each extra stores Weekly, R&T or both (new extras default to both). | 148 |
| M08 | **Weekly and R&T keep their timers** in every slide order, including "Current slide order". | | 63 |
| M09 | **Remove the red card** at the start of the Weekly Presentation. | | 86 / B05 |
| M10 | **Public R&T page.** It stays locked until the R&T lock fetch completes, then opens with an **"Upload your PPT"** button. The app swaps the numbers in the uploaded deck, then offers **"Download PPT"**. | **Owner, 7 Oct (Q7):** a public chapter link protected by a PIN, and every upload is logged. It unlocks after the 21:30 R&T lock fetch (F01) and uses that locked report. The swapped numbers are **1-2-1s, Referrals and CEUs** only. **Decided 8 Oct:** open to anyone with the chapter PIN, which the server checks. Exact member name match only; the page lists the names it could not swap. B11 comes first. | new (1.1) |

## N. PPT: generation, output and testing

| ID | Task | Decisions / notes | From |
|---|---|---|---|
| N01 | **Find why "Presentation generation failed" keeps coming back,** for example after Dolly's approval and after Success Story changed. One bad slide or profile value must never stop the whole deck; it gets a plain warning instead. | **Decided 8 Oct:** the bad slide is left out with a plain warning (it names the slide, the reason and the report cutoff). No placeholder slide and no approval step. | 65, 66, 187 |
| N02 | **The PPT downloads twice.** | **Decided 8 Oct:** one explicit Download button on a persistent result. No automatic download and no second download path. | 188 |
| N03 | **Stats & Education section works,** including Global Stats. | **Decided 8 Oct:** Global and India stats are entered centrally, with a chapter override that persists. | 3 |
| N04 | **Stats can be edited at the last moment** before the presentation. | **Decided 8 Oct:** edits show Saved or Failed with Undo, and Generate uses completed edits only. Unchanged values are not flagged as stale. | 166 |
| N05 | **Text never truncates; it auto-sizes instead.** Title case everywhere. At least 0.1 in between text blocks. | Standing conventions | 22 |
| N06 | **Red LT19 frames baked into member photos** are trimmed at deck build time in LT20; stored files are untouched. | | 18 |
| N07 | **End-to-end media tests:** video slides, linked PPTs (Education, Networking Education, Launch Pad), Weekly profile reviews with photos and with short and long videos (30 s timer), the Title Sponsor video, and the National Anthem. Compare with older decks. | | 17, 31–35 |
| N08 | **Get PPT generation working with at least one video playing.** | | 84 |
| N09 | **Wednesday-morning date default.** On a Wednesday the Generate date skips to next week, which also changes the R&T lock lookup. | **Decided 8 Oct:** moved into Phase 1 as a bug fix; on a Wednesday morning the default is today's meeting and the meeting date is shown beside Generate. The exact time the default moves on is still to be set. | W6 draft |

## O. Admin pages and other fixes

| ID | Task | Decisions / notes | From / Master |
|---|---|---|---|
| O01 | **Admin analytics** counts all rows, not only the first 100. | | SW07 |
| O02 | **The admin dashboard link** goes to Global Settings (/admin/settings doesn't exist). | | SW08 |

## P. Process, tooling and UX

| ID | Task | Decisions / notes | From |
|---|---|---|---|
| P01 | **Define each workflow with the TDS v2 UI/UX process** (`D:\Projects\TDS-UIUX-Process-Unified-v2.md`, Track C) before redesigning: job sentence, today's steps, remove/default/defer/automate, unhappy paths, UX council, owner approval. Candidate workflows are W1–W9: theme, layouts, Slide Manager, assignments, seating, weekly deck prep, profile approval, profile submission, a new chapter's first connection (W9), and the member lifecycle (W10): join → link to BNI → leave, covering I02 and I04. | Step 2 of the agreed order **8 Oct:** all ten workflows (W1 to W10) passed the UX council and Gate 1 (approved by the owner). | 161, 168 |
| P02 | **UX council:** the `/llm-council ux` mode, with five personas and a Judge. The owner is writing a detailed critic list and skill. | Built 7 Oct; not committed. | — |
| P03 | **Verification plan for every task,** with three parts: technical evidence, real-role testing and the dev's visual check. | Testers: the owner's team, as fresh eyes, with logins for each role. | 180 |
| P04 | **Use agents for the labour** (Sonnet, agy, Codex) and keep coordination in the main session. Use the existing GitLab token; never ask for credentials. | | 36, 57, 137 |

## Q. Data the owner or chapter admins provide

| ID | Item | From |
|---|---|---|
| Q01 | National Anthem video (done 6 Oct per the owner, still to be verified in the deck) | 49 |
| Q02 | Presentations for slides 49, 151 and 152; pictures for 142 and 237 | 68 |
| Q03 | Upcoming Renewals names, the slide 237 amount, and Speaker Rotation content and date (managed by admins) | 68 |
| Q04 | Dr. Ronak Patel shows "Tbd"; he has two records | 68 |

---

## Owner answers (7 Oct 2026)

| # | Answer | Tasks |
|---|---|---|
| Q1 | The setup fee is an optional, pre-ticked line in the normal checkout; never a standalone payment; it can be added later. | D01 |
| Q2 | Chapter TLR means chapter-level reports, priced at ₹3,000 per tenure for now (pricing editable later). | D07 |
| Q3 | Trials go through coupons. No purchase is ever fully free; up to 99% off. | D02, D08 |
| Q4 | Once the chapter is set up, a Showrunner edits a member's profile only with that member's OTP. | C03 |
| Q5 | A first-fetch order and waiting experience must be planned (W9). | E05 |
| Q6 | The fee is the chapter membership fee. Jinal Shah is one person (merge; the inactive record is the old one). No CEU or Testimonials champions. | F06, F09, L07 |
| Q7 | The public link is PIN-protected and unlocks after the 21:30 R&T lock. It swaps 1-2-1s, Referrals and CEUs from the locked report. | M10 |
| Q8 | There is no meeting script yet; use the current deck order. Default slides and layouts are wanted. | K11, J10 |
| Q9 | Plan the environment swap now, and swap before any testing. | A01 |

**New from these answers:** I04 (remove inactive members, with a safe rule needed) and I02 (new members get a photo, profile and seat until BNI lists them).

## Owner answers (8 Oct 2026)

Decisions after the UX council on all ten workflows (W1 to W10). Details are in section 10 of each workflow file in [docs/ux/workflows/](../ux/workflows/README.md).

| # | Answer | Tasks |
|---|---|---|
| 8-1 | W6: one Generate and one persistent Download, with no automatic download. Showrunner is the weekly home. The deck uses the live Slide Manager order. Readiness checks run automatically. | N02, K09 |
| 8-2 | W6: saved decks are removed. First check on staging whether any chapter has a saved deck set as default. | K01, K09 |
| 8-3 | W6: a bad slide is left out with a plain warning. No placeholder slide. | N01 |
| 8-4 | W6: Global and India stats are entered centrally, with a chapter override. | N03, N04 |
| 8-5 | W6: the public R&T page is open to anyone with the chapter PIN, which the server checks. It swaps 1-2-1s, Referrals and CEUs by exact member name and lists the misses. | M10, B11 |
| 8-6 | W6: the Wednesday-morning date default bug moves into Phase 1 as a bug fix. | N09 |
| 8-7 | W3: copies follow the original live. Deleting an original that has copies is blocked and lists the copies with links; a separate recoverable "Delete all" exists. A Showrunner selecting roles on slides was left restricted; the W4 decision (8-12) answers it. | K04, K06, C02 |
| 8-8 | W2: single vs multi is chapter-wide only. The hidden per-role grouping override is removed (the owner overruled the council tie-break). Save is explicit and live, with Undo. | J05, J06, J01 |
| 8-9 | W10: a member who leaves is hidden now, archived after 30 days, history kept forever, never hard-deleted. "Recently removed" allows undo during the 30 days. | I04, I02 |
| 8-10 | W1: accepted as the council proposed (plus the accessibility critic's points, folded in separately). Edits are drafts, including edits to the active theme; the live theme changes only through "Use this theme", with durable recovery and no browser confirm. One public-logo field per theme, prefilled (warn, do not block). An admin builds an LT20-style theme alone, with developer-only controls under "More options". Border: thickness first, optional per-status colours, 12 pt for Theme B-style defaults. Preview is automatic samples plus the full trial through Generate and Download. The Settings "Presentation Layout Theme" card is retired. | J02, J03, J08, J09, J13, M05 |
| 8-11 | W4: accepted as the council proposed. Default roles, links and starter layouts are provisioned together; saves are immediate with Saving, Saved or Failed and Undo; an unambiguous slide link is applied automatically with Undo; Roles & Logins merges into Assignments as "Give login" with one confirmation; the default-role link table sits under "Advanced". Reproduce the K07 failure first. | C04, K06, K07, K08, C01 |
| 8-12 | W4, the owner's change: "Most work would later be done only by Showrunners, so they need the same permissions" as the Chapter Admin. For presentation work (Slide Manager, Assignments including all role holders and term changes, slide linking and picking roles on slides, Layouts, Themes, Seating, Generate) the Showrunner has the same permissions as the Chapter Admin. Not covered: adding, removing or merging members (stays Chapter Admin and Super Admin, per W10) and billing. Owner's words, interpretation to confirm. This also answers W3's question about which permission lets a Showrunner pick a role on a slide. | C01, C02, K06 |
| 8-13 | W5: accepted as the council proposed. Unseated active members are appended automatically; the published order stays until replaced; Publish is separate from Generate, with persistent status and Undo; extras stay on Seating with calculated spacing and a Weekly, R&T or both choice; the unused Power team marker is removed. | I01, I03, M07 |
| 8-14 | W7: accepted. More than one approver role is allowed (a shared queue with protection against two people acting on the same profile). Approving your own profile is allowed, logged and labelled. | C02, H01, H04, H13, M02 |
| 8-15 | W8: accepted as the council proposed (plus the accessibility critic's points, folded in separately). Personal links by default; the latest saved work, including rejected edits, is restored; four required fields; photos and the video are both kept, one shown; Showrunner edit waits for member-code authorisation and audit recording. | H02, H03, H05, H06, H08, C03 |
| 8-16 | W9: accepted. One button connects. The chapter membership fee is asked during the 10-15 minute wait, and scores stay hidden until a non-zero fee is entered. One completion-or-failure email goes to the signup address. | E01-E08, F02, F06, D05 |
