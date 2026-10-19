# Khushi: Kronos BNI staging checks - from Monday 19 October 2026

Do these in the order given in `04-KHUSHI-WORK-ORDER-20261019.md`: Part B first (already on staging), Part A after the combined merge request is merged.

**Staging only. Nothing here touches production.** Production is `bni.letsdoitsmartly.com`: if you ever see that address in the browser during a check, stop and tell Sasha.

This list is written for a person who clicks and looks. You do not need developer tools, PowerShell or database access for the cards in Parts A and B. The few checks that do need them are in Part T and are not for the manual tester.

## 1. What counts as proof (read this first)

Proof means a picture or a short video taken on your Windows PC that a stranger can look at later and agree: right place, right time, right result.

**Every picture of the website must show all of these (a PowerPoint slideshow picture is the one exception, see below):**
1. The **whole screen**, never a cropped piece. This makes the browser address bar and the Windows clock visible.
2. The address bar reading `staging.letsdoitsmartly.com` (for website checks).
3. The date and time in the Windows taskbar (bottom right).
4. The **result itself**: the page, message or slide that proves the point. A picture of the button you pressed is not proof; a picture of what happened is.

**How to take it on Windows:**
- Picture of the whole screen: press **Windows key + PrtScn**. Windows saves a PNG in `Pictures > Screenshots`. Move it into your proof folder and rename it.
- Short video (only where a card asks for `.mp4`): **Windows key + Alt + R** starts and stops recording of the window you are in; the file lands in `Videos > Captures`. If that does not work, take a series of full-screen pictures instead and say so in the note.

**PowerPoint checks (decks):**
- Open the deck in **desktop PowerPoint on your PC** (double-click `main.pptx`). Not PowerPoint Online, not Google Slides, not the File Explorer preview, not LibreOffice.
- If a yellow bar says **Protected View**, click **Enable Editing** (normal for a downloaded file). If PowerPoint says it **found a problem and wants to repair** the file, that is a NOT OK: take a picture of the message.
- To look at slides the way the audience sees them, press **F5** (start from slide 1) or **Shift + F5** (start from the slide you are on). Right-arrow moves forward, **Esc** leaves. The proof picture of a slide is taken in this slideshow and shows only the slide. That is correct: a full-screen slideshow cannot also show the address bar or the clock. What ties the slide to staging is card A1: its pictures of the finished download, the extracted folder, and `A1_deck-open.png` (PowerPoint in normal view with `main.pptx` in the title bar and the clock visible). Each time a card tells you to download a new deck, repeat that set of pictures for the new deck.
- Put the slide number in the file name, for example `A3_stats-global_slide12.png`.

**File names and folder:** `<card ID>_<what>.png` (or `.mp4`), for example `A12_after-reload.png`. If a check fails, add `<card ID>_FAIL_<what>.png`. Keep everything in one folder on your PC called `proof-2026-10-19`.

**What does NOT count as proof:** a picture from production; a cropped picture without address bar and clock; a picture of a step with no result; "it looked fine" without a picture; a deck viewed outside desktop PowerPoint; a result you did not see yourself (a test run, an agent's word).

**Privacy:** never put a password, a login code or the real PIN digits in a picture. To cover something: open the saved picture in Paint (Start menu, type Paint), draw a filled black rectangle over it, and save. Covering is allowed; cropping the picture is not. Do not capture real members' phone numbers or e-mail addresses; use the QA Test chapter only.

**When you cannot do a step** (a login you do not have, test data that does not exist): do not skip it silently and do not guess. Leave both boxes empty and write `BLOCKED:` and what is missing in the Note. Sasha treats BLOCKED differently from NOT OK: BLOCKED means "could not test", NOT OK means "tested and wrong".

**Who finishes the job:** your OK or NOT OK says what you saw. A check only becomes a PASS in the tracker after the pass rule: proof from the deployed version attached to the merge request as an `EVIDENCE <task>` note (what was checked, the picture, where in the picture), then a different agent's `VERIFIED <task>:` note. `NOT SHOWN` stays unverified. Write your pictures so that second person can judge them without asking you.

## 2. Start of the session (do this once, before card A1)

Open `https://staging.letsdoitsmartly.com/api/health` and take a full-screen picture `P0_health-sha.png`. It shows the version (SHA) of the site you are testing. Every card below belongs to that version. If staging is deployed again during the day (the SHA changes), take P0 again as `P0b_health-sha.png` and say from which card on it applies.

Part A cards only make sense after the combined merge request for last night's work is merged and staging shows its SHA. If staging still shows the old SHA, do Part B cards that do not depend on Part A and tell Sasha the rest is waiting.

## 3. What must exist before you start

**Logins on QA Test (staging).** Never borrow a real member's login. If one does not exist, the cards that need it are BLOCKED.

| Login | Used in |
|---|---|
| Super Admin (yours) | most cards |
| Chapter Admin | K1.2, K5.1 |
| LT with permission to present, and a plain LT without it | K1.2, A21 |
| Showrunner only; Showrunner plus extended-lt | A18-A20b, K1.2, K5.1, K6.2 |
| LT whose only allowed page is the Showrunner page | A18-A20b, K6.2, S4.4 |
| Two different browsers (for example Edge and Chrome), both signed in as Super Admin | A12, A13, A17 |
| Desktop Microsoft PowerPoint on this PC | every deck card |

**Test data in QA Test.** If a card needs data that QA Test does not have (visitors, a Champions group, six speaker dates, a photo-video, groups of four, seven and eight, and so on), create it yourself in QA Test (never in the Kronos chapter) and say in the Note that you created it. If it cannot be created in the app, mark the card BLOCKED.

**Reserve QA Test.** Cards that change QA Test (switches, order, stats, settings) must not run while anyone else generates a deck or edits QA Test. Tell Sasha the time you hold it. Every such card has a restore step with its own picture.

**Sasha's answers (19 Oct 2026).** Use these; no card is BLOCKED on a question any more, except the retired-chapter part of S5.5.

| # | Answer | Cards |
|---|---|---|
| Q1 | The tenure line shows **whole years only**, from the member's **cumulative** BNI months (people who leave and rejoin keep their earlier time): "1 Year In BNI", "3 Years In BNI". Under 12 months shows **no line at all**. It does NOT come from the join date. | A6, K3.5 |
| Q2 | The "ring" is the coloured frame around the member photo on **Weekly Presentation** and **Referrals & Testimonials** slides. Sasha wants a **thin ring outside the picture**; today it is a thick frame drawn over the photo edge. That is a NEW change for later, so A5 now only records how it looks today. | A5 |
| Q3 | Yes: an LT member may open "Share with your members" and see the PIN there (never in the normal chapter details). | A21, K6.2 |
| Q4 | Yes, in the app: **Members** page > the test member's **Edit** > **Status** > **Inactive** > **Save**. Restore the same way with **Active**. Use only a QA Test member, never Kronos. If the Edit form has no Status field, mark the card BLOCKED with a picture. | K3.1, K3.2, S7.1 |
| Q5 | Yes, the synthetic R&T lock run is approved, on QA Test only. | K4.2, K4.3 |
| Q6 | QA Test should have exactly these 27 default roles, each once: President; Vice President; Secretary / Treasurer; LVH; Visitor Host; Education Coordinator; Attendance Coordinator; Showrunner; Membership Committee; Extended LT; Mentor Coordinator; Mentor; Event Announcement; Announcement; Go Green Announcement; Silver Sponsor 1; Silver Sponsor 2; Silver Sponsor 3; Silver Sponsor A; Silver Sponsor B; Silver Sponsor C; Silver Sponsor D; Silver Sponsor E; Silver Sponsor F; Fastest Finger First; Champions of the Month; Success Story. Extra roles someone added by hand are fine; a missing or doubled default is NOT OK. | S1.7 |
| Q7 | Use the member photo upload on a QA Test member's profile (Members > member > Profile > photo). Make the four files yourself: (1) a real JPEG photo, (2) a real PNG picture, (3) `test.svg`: open Notepad, type `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>`, Save As with type "All files" and name `test.svg`; (4) copy `test.svg` and rename the copy `test-svg.jpg`. In the upload file picker, switch the file type to **All files** to see the SVG. | S4.3 |
| Q8 | Skip the "last chapter was retired" and unknown-chapter parts: mark them BLOCKED (they need a special setup). Test the rest of S5.5. | S5.5 |
| Q9 | Make your own example with Q4: set one QA Test member Inactive today. It must leave **Active Members** and appear in **Recently Removed (30d)**; restore it to Active afterwards. The ">30 days" archive and "waiting" cases cannot be created by hand; the automatic tests cover them, so do not test them. | S7.1 |
| Q10 | Yes, the test rows left by the Showrunner build check are acceptable on QA Test. | A20b |
| Q11 | Keep today's rules: **PPT Builder** is Super Admin only, and the Showrunner-page-only login cannot open **Slide Manager**. Being turned away from those pages is the CORRECT result: mark that row OK with a picture. | A18-A20, K6.2 |
| Q12 | Birthday slide order: deferred to a later release. Do not test it. | none |



## 4. All checks at a glance

| ID | MR | Check |
|---|---|---|
| A1 | combined MR | Make a fresh test deck and keep it for the other cards |
| A2 | combined MR | Stats slides open and look right in PowerPoint |
| A3 | combined MR | Visitor slides keep every entry readable |
| A4 | combined MR | Champions slides list members A to Z |
| A4b | combined MR | Green Smiley Members slide lists members A to Z |
| A5 | combined MR | The photo ring on Weekly and R&T slides (record only) |
| A6 | combined MR | "Years In BNI" shows whole cumulative years |
| A7 | combined MR | Stats editor: Central and Customize behave as described |
| A8 | combined MR | Two tabs saving different stats edits: the second is refused and keeps what was typed |
| A9 | combined MR | Change central stats, see inheriting slides follow, then restore |
| A10 | combined MR | Editor, preview and generated deck show the same numbers |
| A11 | combined MR | Archive a stats slide, then restore it |
| A12 | combined MR | Slide Manager keeps a saved change after reload |
| A13 | combined MR | An older browser cannot overwrite the newer saved list |
| A14 | combined MR | Dragging puts enabled and disabled slides in the intended places |
| A15 | combined MR | Section Move Up/Down and Rename keep earlier changes |
| A16 | combined MR | Undo restores an archived slide, and later saves keep it |
| A17 | combined MR | A content save allows the other browser’s layout save |
| A18 | combined MR | Three Showrunner kinds can open the four permitted pages |
| A19 | combined MR | Showrunner is turned away from Settings and Billing |
| A20 | combined MR | Showrunner saves presentation work but cannot create protected roles |
| A20b | combined MR | Showrunner builds, downloads and opens a presentation |
| A21 | combined MR | Traffic Lights sharing shows the chapter, public link and PIN line |
| A22 | combined MR | All four screens and both Builder modes use the same progress card |
| A23 | combined MR | Real progress survives leaving the page and stays readable |
| K1.1 | !463 | Deck order and slide numbers match the saved list |
| K1.2 | !463 | Only permitted users see Download PPT |
| K1.3 | !463, !470 | Custom slides show their linked role |
| K1.4 | !452 | Delete a slide and its copies, then recover them |
| K2.1 | !456 | All six dates and stats fit on the slides |
| K2.2 | !456 | Start Presentation opens the attached PowerPoint |
| K2.3 | !475 | Birthday and Weekly slides keep the saved photo crop |
| K2.4 | !453 | Photo-video padding matches the slide background |
| K2.7 | !453 | A skipped slide has a useful warning |
| K3.1 | !454 | An inactive holder does not block Assignments |
| K3.2 | !454 | Inactive members disappear from role and sponsor slides |
| K3.3 | !463 | All six club slides show the right people clearly |
| K3.4 | !454 | Four, seven and eight people split into balanced groups |
| K3.5 | !454 | Tenure labels stay clear of both countdowns |
| K4.1 | !464, !471 | The public R&T page requires the right PIN |
| K4.2 | !464, !468 | Only the intended R&T numbers change |
| K4.3 | !464 | The public R&T page shows when uploading opens |
| K5.1 | !458, !470 | Every generation screen shows the progress card clearly |
| K6.1 | !478 | Central stats, chapter stats and the deck agree |
| K6.2 | !476 | Showrunner can present without reaching protected settings |
| S1.7 | !460 | QA Test has the expected chapter defaults |
| S4.3 | !464 | Member image uploads reject SVG files visibly |
| S4.4 | !455 | A Showrunner-only login lands on the correct page |
| S5.5 | !455 | Super Admin returns to an active chapter |
| S7.1 | !479 | Member lists separate active and recently removed people |

## Part A: last night's work (do after the combined merge request is merged and staging shows its SHA)

### A1 - Make a fresh test deck and keep it for the other cards

**Needs:** login: Super Admin on QA Test; confirmed staging release; reserved QA Test generation interval; agreed meeting date.
**Do:**
1. Open `https://staging.letsdoitsmartly.com/qa-test/slide-manager` with QA Test selected.
2. Click **Download PPT** in the header.
3. Set **Meeting Date** to the agreed test meeting date.
4. Set **Presentation Type** to **Default Meeting Sequence PPT**.
5. Click **Download Deck (ZIP)** at the bottom of **Download Meeting Presentation**.
6. When **Your Deck Is Ready** appears, click its **Download Deck (ZIP)** link.
7. Extract the downloaded ZIP into a new folder on the Desktop.
8. Open that extracted folder in File Explorer.
9. Double-click `main.pptx` to open it in desktop PowerPoint (normal editing view; do not press F5 yet).

Keep this whole folder. Every later PowerPoint check uses a deck obtained through this card. When a later card needs changed content, repeat A1 into another Desktop folder; keep the earlier folder too.

**You should see (OK):**

- The website finishes building the deck and offers the ZIP download.
- The ZIP downloads and extracts successfully.
- `main.pptx` and the `presentations` folder sit side by side inside the extracted folder.

**Take this proof:**

- `A1_deck-ready.png` — must show the staging address bar, QA Test, meeting date, **Your Deck Is Ready**, its download link, and Windows clock/date.
- `A1_deck-open.png` - PowerPoint in normal view with `main.pptx` in the title bar and the Windows clock/date visible.
- `A1_extracted-folder.png` — must show the Desktop folder location, `main.pptx` and `presentations` together.

**If it is not as described:** Mark NOT OK; save `A1_FAIL_download-or-folder.png` showing the actual result; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A2 - Stats slides open and look right in PowerPoint

**Needs:** extracted deck from A1; saved Global and India stats to compare; for the long-content check, A7 through step 6 followed by a fresh A1 download, before A7 restores the originals.
**Do:**
1. Open `https://staging.letsdoitsmartly.com/qa-test/slide-manager?edit=slide_28_global_stats`.
2. Record the displayed Global title and every stats row.
3. Open `https://staging.letsdoitsmartly.com/qa-test/slide-manager?edit=slide_29_india_stats`.
4. Record the displayed India title and every stats row.
5. Open the extracted `main.pptx` in desktop Microsoft PowerPoint.
6. Press F5.
7. Go to the Global stats slide.
8. Go to the India stats slide.

Run the same check on the long-content deck prepared during A7.

**You should see (OK):**

- PowerPoint opens the file without asking to repair it.
- Both stats slides are present, with every saved row in the same order.
- Titles, words, punctuation and numbers match the browser exactly.
- Long text stays readable: no cut-off endings, missing characters, overlapping rows or text outside the slide.

**Take this proof:**

- `A2_editor-reference.mp4` — must show both stats editors, all rows including any scrolling, staging address bar, and Windows clock/date.
- `A2_stats-global_slideNN.png` — must show the F5 Global stats slide with its complete title and rows.
- `A2_stats-india_slideMM.png` — must show the F5 India stats slide with its complete title and rows.

Keep the ordinary and long-content runs in separate proof subfolders so neither overwrites the other.

**If it is not as described:** Mark NOT OK; save `A2_FAIL_stats.png` showing the actual result; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A3 - Visitor slides keep every entry readable

**Needs:** deck from A1; at least five saved QA Test visitors to exercise a second page; identified visitor-photo slide and its expected photos, if photos are part of this check.
**Do:**
1. Open `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
2. Click the pencil beside each populated **Welcome Visitors** row.
3. Record every visitor’s **Name**, **Company Name**, **Category** and **Invited By**, in order.
4. Open the extracted `main.pptx` in PowerPoint.
5. Press F5.
6. Inspect every **Welcome Visitors** page.
7. Inspect the separately identified visitor-photo slide, if supplied.

**You should see (OK):**

- The table has four headings: **Name**, **Company Name**, **Category**, **Invited By**.
- Each page holds up to four visitors; the fifth visitor continues onto another page without anyone disappearing or appearing twice.
- Every saved field is complete, readable and in the recorded order.
- On the identified photo slide, each visitor has the matching photo with no text covering it.

The four-column **Welcome Visitors** table has no photo field. Missing identification of the photo check means BLOCKED for that part; do not treat the table as photo proof.

**Take this proof:**

- `A3_visitor-reference.mp4` — must show all saved visitor entries in the browser, their order, staging address bar, and Windows clock/date.
- `A3_visitors_slidesNN-to-MM.mp4` — must show every relevant F5 visitor slide, pausing long enough to read each page and photo.

**If it is not as described:** Mark NOT OK; save `A3_FAIL_visitors.png` showing the actual result; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A4 - Champions slides list members A to Z
**Needs:** deck from A1 made for a meeting date whose previous month has Champions (the four category slides: "Most TYFCB", "Most Referrals", "Most 1-2-1s", "Most Visitors"); ideally one category with two or more members tied for the top place, so more than one name shows.
**Do:**
1. Open the extracted `main.pptx` in desktop PowerPoint.
2. Press **F5**.
3. Go to each Champions category slide (the title shows the category name). If a category continues onto more slides, go through all of them.
4. On every slide with more than one member, read the names in the order they are laid out: left to right across the top row, then the next row, then the next slide.
5. Write the names down in that order in your Note only if one is out of order.
**You should see (OK):**
- On every Champions category slide with several members, the names run from A to Z (by the name printed on the card, first letter first).
- A category whose top value is 0 has no slide.
- Names and photos are readable and do not overlap.
**Take this proof:**
- `A4_champions_<category>_slideNN.png` - one picture per Champions slide (category in the file name, slide number at the end), each showing every name on that slide.
**If it is not as described:** NOT OK; also save `A4_FAIL_champions-order.png` showing the names out of order; write which category and which two names are the wrong way round.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A4b - Green Smiley Members slide lists members A to Z
**Needs:** deck from A1; at least two members who qualify for Green Smiley (the slide only appears when someone qualifies).
**Do:**
1. Open the extracted `main.pptx` in desktop PowerPoint.
2. Press **F5**.
3. Go to the slide titled "Green Smiley Members"; if it continues onto more slides, go through all of them.
4. Read the names left to right across the top row, then the next row, then the next slide.
**You should see (OK):**
- The names run from A to Z across the whole group, including across the page break (page 2 continues where page 1 stopped; it does not start again from A).
- Names and photos are readable and do not overlap.
**Take this proof:**
- `A4b_green-smiley_slideNN.png` - one picture per page of the slide, each showing every name on that page.
**If it is not as described:** NOT OK; also save `A4b_FAIL_green-smiley-order.png`; write which two names are the wrong way round.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A5 - The photo ring on Weekly and R&T slides (record only)

**Needs:** deck from A1.
**Do:**
1. Open the extracted `main.pptx` in PowerPoint and press F5.
2. Go to one **Weekly Presentation** slide of a member with a photo.
3. Go to one **Referrals & Testimonials** slide of a member with a photo.

**You should see (OK):** the photo has a coloured frame, the frame does not cover the face, and nothing else on the slide (number box, arrows, text) is cut. Sasha wants a thin ring OUTSIDE the photo later; that is a new change, so a thick frame today is NOT a failure.

**Take this proof:** `A5_weekly-ring_slideNN.png` and `A5_rnt-ring_slideNN.png`, each the full F5 slide.

**If it is not as described:** mark NOT OK; save `A5_FAIL_ring.png`; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A6 - "Years In BNI" shows whole cumulative years

**Needs:** a deck of the staging **Kronos** chapter (only generate it; change nothing in Kronos) and the `Length_of_Membership.csv` Sasha gives you. QA Test members have no BNI months, so they show no line. Pick from the CSV two members with 12 months or more and one with less than 12.
**Do:**
1. Open the extracted `main.pptx` in PowerPoint and press F5.
2. Find the **Weekly Presentation** slides of the two members with 12 months or more.
3. Find the same members' **Referrals & Testimonials** slides.
4. Find the Weekly slide of the member with less than 12 months.

**You should see (OK):**
- Steps 2 and 3: one line reading "N Years In BNI" (or "1 Year In BNI"), where N = their months divided by 12, rounded down (30 months = "2 Years In BNI").
- Step 4: no "In BNI" line at all.
- The line is complete, readable and does not touch the photo or the countdown.

**Take this proof:** `A6_years-weekly_slideNN.png`, `A6_years-rnt_slideNN.png`, `A6_under-1-year_slideNN.png` (full F5 slides).

**If it is not as described:** mark NOT OK; save `A6_FAIL_tenure.png`; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A7 - Stats editor: Central and Customize behave as described

**Needs:** login: Super Admin on QA Test; reserved QA Test interval; identified saved examples with custom values equal to central values and custom values containing mixed case; A2 and A10 ready to check the temporary long text.
**Do:**
1. Before you start, take a picture of the original source selection, title and every row for both examples.
2. Select **Central Values** in the stats editor.
3. Click **Save**.
4. Select **Customize for Chapter**.
5. Enter the long-content example below in **Title** and **Statistics**.
6. Click **Save**.
7. Complete A1, A2 and A10 while this saved long content is still present.
8. Restore the original source selection, title and rows using the same controls and **Save**.

Run the sequence for both Global and India. Use these editor addresses:

- Global: `https://staging.letsdoitsmartly.com/qa-test/slide-manager?edit=slide_28_global_stats`
- India: `https://staging.letsdoitsmartly.com/qa-test/slide-manager?edit=slide_29_india_stats`

Before step 2, check that both saved examples open as **Customize for Chapter** and preserve their original characters exactly. Immediately after step 4, check that the rows copy the central rows currently displayed, rather than bringing back the earlier custom text.

For step 5, use title `QA Global — WMWM Statistics & <b>Literal</b> _x0041_`, or replace `Global` with `India`. Use **Add stat** or the bin beside a row to make these five rows (five is the most the editor allows; **Add stat** greys out at five):

| Row | Value | Label |
|---|---|---|
| 1 | ₹12,34,567.80 | WMWMWMWMWM — MixedCase Chapters & Members — long label stays complete from beginning to END |
| 2 | 001.00 | MiXeD Case & `<b>Literal</b>` `_x0041_` |
| 3 | 03 | QA row three |
| 4 | 04 | QA row four |
| 5 | 05 | QA final row END |

Enter the text inside the code formatting literally, without the surrounding backticks.

**You should see (OK):**

- Both original custom examples open as **Customize for Chapter**, even when their numbers equal the central numbers.
- Switching to **Customize for Chapter** after the saved central selection copies the current central rows.
- The saved long text keeps its case, commas, decimal places, rupee sign and literal `<b>Literal</b>` and `_x0041_`.
- After restoration and reopening, the original source, title, row order and values return exactly.

**Take this proof:**

- `A7_original.png` — must show both original examples’ source selections, titles and complete rows, staging address bar, and Windows clock/date.
- `A7_modes-and-long-content.mp4` — must show the original selections, central save, copied central rows, entered long text and its successful save; include staging address bar and Windows clock/date.
- `A7_restored.png` — must show both reopened editors with their original source selections, titles and rows, staging address bar, and Windows clock/date.

**If it is not as described:** Mark NOT OK; save `A7_FAIL_stats-modes.png` showing the actual result; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A8 - Two tabs saving different stats edits: the second is refused and keeps what was typed

**Needs:** login: Super Admin on QA Test; two browser tabs; reserved QA Test interval and exclusive central-stats interval; a saved QA Test stats slide already using Customize for Chapter.
**Do:**
1. Before you start, take a picture of the original stats values.
2. Open the same stats editor in two tabs before either tab saves anything.
3. In the first tab, replace the first row’s **Value** with `111,111`.
4. In the second tab, replace the same **Value** with `222,222`.
5. Save the first tab.
6. Save the second tab without refreshing it.
7. Refresh the first tab.
8. Restore the original value from the first tab using its save button.

Run this sequence twice:

- Central editor: `https://staging.letsdoitsmartly.com/admin/central-stats`; save with **Save All Changes**.
- Chapter editor: `https://staging.letsdoitsmartly.com/qa-test/slide-manager?edit=slide_28_global_stats`; save with **Save**.

Capture the second tab’s refusal before closing or reloading it.

**You should see (OK):**

- The first save succeeds, and the refreshed first tab shows `111,111`.
- The second tab still contains the typed `222,222`.
- The central editor says **“Stats changed. Your draft is retained; reload before saving.”**
- The chapter editor shows **“STATS_VERSION_CONFLICT”** and offers **Load the latest version**.

The chapter’s code-like message above is the actual screen text. Checking whether the refused save created a history record belongs to the technical part.

**Take this proof:**

- `A8_original.png` — must show the original central and chapter values, their page identities, staging address bars, and Windows clock/date.
- `A8_two-tab-conflicts.mp4` — must show both runs: the different typed values, first successful save, second refusal with its exact message, retained `222,222`, and refreshed first tab showing `111,111`; include staging addresses and Windows clock/date.
- `A8_restored.png` — must show the reopened central and chapter editors with their original values after restoration, staging address bars, and Windows clock/date.

**If it is not as described:** Mark NOT OK; save `A8_FAIL_second-save.png` showing the actual result; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A9 - Change central stats, see inheriting slides follow, then restore

**Needs:** login: Super Admin on QA Test; exclusive central-stats interval with no other central edits or inheriting deck generation; prepared QA Test stats examples using Central Values and Customize for Chapter, with their source selections recorded.
**Do:**
1. Before you start, take a picture of the original central Global and India rows and the prepared QA Test examples.
2. In `https://staging.letsdoitsmartly.com/admin/central-stats`, change the first Global **Value** to `991,123` and the first India **Value** to `884,456`.
3. Click **Save All Changes**.
4. Repeat A1 to obtain a fresh QA Test deck.
5. Inspect its Global and India stats slides using A2.
6. Restore the original Global and India central values in the central editor.
7. Click **Save All Changes**.
8. Refresh the central editor to check the restored rows.

Use the original picture for exact restoration; **Reset Defaults** is not a substitute. If another person’s changes appear, stop and ask Sasha before saving over them.

**You should see (OK):**

- A QA Test slide using **Central Values** shows its corresponding test value: Global `991,123` or India `884,456`.
- A QA Test slide using **Customize for Chapter** keeps its recorded custom values.
- Titles, other rows and row order stay as recorded.
- After restoration, both central groups show every original value and row in the original order.

**Take this proof:**

- `A9_original.png` — must show the original central Global/India values and the QA examples’ source selections and custom values, staging address bars, and Windows clock/date.
- `A9_central-change_slidesNN-to-MM.mp4` — must show the saved test values followed by the corresponding F5 stats slides, including the unchanged custom example.
- `A9_restored.png` — must show both central groups after refresh, with the original values and order, staging address bar, and Windows clock/date.

**If it is not as described:** Mark NOT OK; save `A9_FAIL_central-follow.png` showing the actual result; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A10 - Editor, preview and generated deck show the same numbers

**Needs:** login: Super Admin on QA Test; unchanged stats during this check; saved long text from A7; existing stats layouts with Edit Layout available; browser pop-ups allowed for Preview draft.
**Do:**
1. Open the stats editor at `https://staging.letsdoitsmartly.com/qa-test/slide-manager` using the pencil beside the relevant Global or India row.
2. Record its source selection, title and complete rows.
3. Open that row’s preview using its eye button.
4. Open that row’s layout chooser using the layout icon.
5. Click **Edit Layout** beside its currently assigned layout.
6. Click **Preview draft** in the layout editor.
7. Repeat A1 to obtain a fresh deck containing the same saved stats.
8. Inspect the matching slides in PowerPoint’s F5 slideshow.

Repeat the comparison for Global and India. Do not edit, save or apply a layout during this card. The layout editor opens at `https://staging.letsdoitsmartly.com/layouts` with the selected slide’s details supplied by the app.

**You should see (OK):**

- Editor, eye-button preview, **Preview draft**, and deck have the same title and number of rows.
- Every row has the same label, value and position in all four places.
- Commas, decimal places, leading zeroes, case, rupee signs, `<b>Literal</b>` and `_x0041_` stay exactly as entered.
- The deck follows the selected central or chapter values; no unexpected older numbers appear.

If the app displays **“This slide’s Global/India stats come from the PPT Builder cards. Use Central Values will not change the deck for it.”**, record it. That slide needs the separate saved-card check; do not claim that it proves this comparison.

**Take this proof:**

- `A10_editor-and-previews.mp4` — must show both editors and both kinds of preview, with every title and row readable; show the parent staging address alongside a separate preview window, plus Windows clock/date.
- `A10_matching-global_slideNN.png` — must show the matching F5 Global stats slide, complete title and rows.
- `A10_matching-india_slideMM.png` — must show the matching F5 India stats slide, complete title and rows.

**If it is not as described:** Mark NOT OK; save `A10_FAIL_stats-disagree.png` showing the actual difference; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A11 - Archive a stats slide, then restore it

**Needs:** login: Super Admin on QA Test; reserved QA Test interval; one saved stats slide without linked copies; no unsaved changes in Slide Manager.
**Do:**
1. Before you start, take a picture of the original slide’s source selection, title, rows and position in `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
2. Close its editor with **Cancel**.
3. Click the bin beside that stats slide; its tooltip is **Delete slide**.
4. Confirm the browser’s **Delete slide** question for the correct slide.
5. Click **Deleted slides**.
6. Click **Restore** beside that slide.
7. Refresh Slide Manager.
8. Reopen the restored slide with its pencil.

The app calls this **Delete**, but keeps the slide under **Deleted slides** for restoration. This manual card proves disappearance and return with the same visible content. The history-record check has moved to the technical part.

**You should see (OK):**

- After deletion, the stats slide disappears from the normal list and appears under **Deleted slides**.
- After restoration and refresh, it returns to its original position.
- Its original source selection, title, row order and values are unchanged.
- Its enabled or disabled switch matches the original.

**Take this proof:**

- `A11_original.png` — must show the slide’s original position, switch, source selection, title and rows, staging address bar, and Windows clock/date.
- `A11_archived.png` — must show **Deleted slides** containing the selected stats slide and the normal list without it, staging address bar, and Windows clock/date.
- `A11_restored.png` — must show the returned slide’s position and switch alongside its reopened original content, staging address bar, and Windows clock/date.

**If it is not as described:** Mark NOT OK; save `A11_FAIL_archive-restore.png` showing the actual result; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A12 - Slide Manager keeps a saved change after reload
**Needs:** reserved QA Test editing time; Super Admin signed in to Edge and Chrome; both browsers showing https://staging.letsdoitsmartly.com/qa-test/slide-manager with the same original list; A13 follows immediately.

**Do:**

Before you start, take a picture of the original section names, section order, slide order and on/off switches. Start the recording before making changes. Call Edge browser A and Chrome browser B. Leave B untouched until A13. If either browser reaches `bni.letsdoitsmartly.com`, stop.

1. In A, change one slide’s on/off switch; wait until it finishes.
2. Drag one slide down one place using its drag handle.
3. Move another slide into a different section using its folder-arrow button, whose menu says “Move to section”.
4. Click “Save Changes”.
5. Reload A after watching the list for eight seconds; the recording must show the list at about one, four and eight seconds after saving.
6. Drag a different slide to a new position.
7. Click “Save Changes”; watch whether the first move, section change and switch setting remain.
8. Restore the original arrangement and switch settings after completing A13; save the restoration and reload.

**You should see (OK):**

- The first saved order, section assignment and switch setting remain after reload.
- The second save keeps the first move as well as the second move.
- No slide disappears or appears twice.
- After restoration, the list matches the original picture.

**Take this proof:**

- `A12_original.png` — must show: staging address bar, Windows clock/date, original section names, affected slide names, order and switches.
- `A12_two-saves.mp4` — must show: staging address bar and Windows clock/date throughout; the changes before saving; the list at approximately one, four and eight seconds; reload; the second move and second save.
- `A12_restored.png` — must show: staging address bar, Windows clock/date and the restored rows, sections and switches after reload.

**If it is not as described:** mark NOT OK; save `A12_FAIL_saved-list.png` showing the actual result; write one sentence.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A13 - An older browser cannot overwrite the newer saved list
**Needs:** A12 completed through step 7; B still showing the original list from before A12; A12’s original picture; both browsers still signed in.

**Do:**

Keep recording both browsers. Do not refresh B before step 4.

1. In B, drag a slide into an order visibly different from A’s saved order.
2. Click B’s “Save Changes”.
3. Reload A to check that B did not replace A’s saved order.
4. Click the “Reload” button beside the message in B.
5. In B, redo a move; choose a move that returns one affected slide towards its original position.
6. Click B’s “Save Changes”.
7. Reload B to check that the redone move stayed.
8. Restore all remaining original positions, sections and switches from A12’s original picture; save and reload both browsers.

**You should see (OK):**

- B shows exactly: “Slide Manager changed elsewhere. Reload to see the latest, then redo your change.”
- Before clicking “Reload”, B still shows its attempted order; A still shows its winning saved order.
- B’s “Reload” replaces its attempted order with A’s saved order.
- The redone move saves successfully, and both browsers show the restored original list at the end.

**Take this proof:**

- `A13_refused-save.mp4` — must show: staging address bars and Windows clock/date; B’s attempted order before saving; the complete message and “Reload” button; A’s unchanged order after reload.
- `A13_reload-and-redo.mp4` — must show: staging address bar, Windows clock/date, B after “Reload”, the redone move, successful save and reloaded result.
- `A13_restored.png` — must show: both staging address bars, Windows clock/date and matching restored lists.

**If it is not as described:** mark NOT OK; save `A13_FAIL_older-browser.png` showing the actual result; write one sentence.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A14 - Dragging puts enabled and disabled slides in the intended places
**Needs:** reserved QA Test editing time; Super Admin login; https://staging.letsdoitsmartly.com/qa-test/slide-manager; at least two sections and enough ordinary slides for the moves below.

**Do:**

Before you start, take a picture of the original order, sections and switches. Include an enabled slide and a disabled slide; a disabled slide’s name is crossed out. Keep disabled slides visible in the list.

Use this same short sequence for each case:

| Case | Move to make |
|---|---|
| One down | Put the chosen slide immediately below the next slide. |
| Two down | Put it below the next two slides. |
| Up | Put it above a slide that was previously above it. |
| Across sections | Drag it beneath the heading of another section. |

1. Drag the chosen slide to the position specified by the next case.
2. Click “Save Changes”.
3. Reload the browser.
4. Repeat steps 1–3 for the remaining cases, including moves of both enabled and disabled slides.
5. Restore the original order, section assignments and switch settings.
6. Click “Save Changes” if an unsaved change remains.
7. Reload the browser.

**You should see (OK):**

- After each reload, the moved slide has exactly the same neighbours and section as immediately after dropping it.
- Every original slide remains present exactly once.
- Disabled slides remain crossed out and keep their intended positions.
- The final list matches the original picture.

**Take this proof:**

- `A14_original.png` — must show: staging address bar, Windows clock/date, original sections, affected slide names and switches.
- `A14_drag-cases.mp4` — must show: staging address bar and Windows clock/date; every drop before saving, its saved result and its result after reload; enabled and disabled examples.
- `A14_restored.png` — must show: staging address bar, Windows clock/date and restored order, sections and switches after reload.

**If it is not as described:** mark NOT OK; save `A14_FAIL_drag-position.png` showing the actual result; write one sentence naming the failed case.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A15 - Section Move Up/Down and Rename keep earlier changes
**Needs:** reserved QA Test editing time; Super Admin login; `https://staging.letsdoitsmartly.com/qa-test/slide-manager`; a section that has another section above and below it.
**Before you start:** take `A15_original.png` of the section names, the section order, the slide order and the on/off switches (whole screen).
**Do:**
1. Change one slide's on/off switch and wait until it finishes.
2. Drag a slide to another place inside its section. Do not click Save yet.
3. Look at the section's **Section Options** button: it must be greyed out. Hover over it: the tooltip must read "Save or discard your layout changes first". Take `A15_options-locked.png` showing this.
4. Click **Save Changes** (bar at the top of the page).
5. Now click **Section Options** on that section, choose **Move Up in Flow**, and wait until it finishes. Repeat with **Move Down in Flow** to put it back.
6. Click **Section Options**, choose **Rename Section**, add ` QA check` to **New Section Name**, click **Save Name**.
7. Drag a different slide, click **Save Changes**, then reload the page (F5 in the browser).
8. Undo your test: rename the section back, move it to its original place, put the slides back, switch back, **Save Changes**.
**You should see (OK):**
- While the drag is unsaved, **Section Options** is greyed out with the tooltip above (this is intended, not a fault).
- After saving, Move Up/Move Down and Rename work, and the earlier drag and the changed switch are still there.
- After the reload, the new section name, the section position, both slide moves and the switch are as you left them.
- After step 8 everything matches `A15_original.png`.
**Take this proof:**
- `A15_original.png` - the starting state (whole screen, address bar and clock visible).
- `A15_options-locked.png` - the greyed-out button with the tooltip showing, address bar and clock visible.
- `A15_after-reload.png` - the page after step 7, showing the new name, position and order.
- `A15_restored.png` - the page after step 8, same as the original.
**If it is not as described:** NOT OK; also save `A15_FAIL_section-action.png`; write one sentence (for example "button not greyed out" or "drag lost after Move Up").
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A16 - Undo restores an archived slide, and later saves keep it
**Needs:** reserved QA Test editing time; Super Admin login; https://staging.letsdoitsmartly.com/qa-test/slide-manager; one ordinary test slide without copies.

**Do:**

Before you start, take a picture of the original slide, its section, neighbours, content and switch setting. Start recording before deletion so the short-lived “Undo” button is captured.

1. Archive the chosen slide using its “Delete slide” trash button and the confirmation.
2. Click “Undo” immediately when the deletion message appears.
3. Drag the returned slide to a different position.
4. Click “Save Changes”.
5. Drag another slide to a different position.
6. Click “Save Changes”.
7. Reload the browser.
8. Restore the original order and any other changed settings; save the restoration.

**You should see (OK):**

- The archived slide disappears, then returns when “Undo” is clicked.
- Its original content and on/off setting remain.
- Both moves remain after the second save and reload; the restored slide appears exactly once.
- The final arrangement matches the original picture.

**Take this proof:**

- `A16_original.png` — must show: staging address bar, Windows clock/date, the chosen slide, its original neighbours, section and switch.
- `A16_undo-and-saves.mp4` — must show: staging address bar and Windows clock/date; disappearance, “Undo”, returned slide, both moves, both saves and reload.
- `A16_restored.png` — must show: staging address bar, Windows clock/date and the restored original arrangement and switch.

**If it is not as described:** mark NOT OK; save `A16_FAIL_undo.png` showing the actual result; write one sentence.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A17 - A content save allows the other browser’s layout save
**Needs:** reserved QA Test editing time; Super Admin signed in to Edge and Chrome at https://staging.letsdoitsmartly.com/qa-test/slide-manager; an ordinary editable test slide.

**Do:**

Before you start, take pictures of the original order and the test slide’s original text. Call Edge A and Chrome B. Start each round with both browsers freshly loaded.

1. In A, drag a slide to a new position without saving.
2. In B, change one text field on the ordinary slide through its pencil button; use `A17 content check` as the temporary text.
3. Click “Save” inside B’s content editor.
4. Click A’s “Save Changes”.
5. Reload A.
6. Reopen the edited slide’s content editor to inspect the saved text.
7. Repeat steps 1–4 from freshly loaded browsers, replacing B’s text edit and content save with a different slide move and “Save Changes”.
8. Restore the original text and arrangement; use the offered “Reload” before restoring any browser showing the refusal message.

**You should see (OK):**

- In the first round, A’s layout save succeeds.
- After reload, A’s move and B’s `A17 content check` text both remain.
- In the second round, A keeps its unsaved move and shows: “Slide Manager changed elsewhere. Reload to see the latest, then redo your change.”
- The final saved text and arrangement match the originals.

**Take this proof:**

- `A17_originals.mp4` — must show: staging address bars, Windows clock/date, original list and original text before either round.
- `A17_content-versus-layout.mp4` — must show: staging address bars and Windows clock/date; both rounds, the successful first save, retained text after reload and refused second save with A’s draft still visible.
- `A17_restored.mp4` — must show: staging address bar, Windows clock/date and the original text and arrangement after restoration and reload.

**If it is not as described:** mark NOT OK; save `A17_FAIL_two-browsers.png` showing the actual result; write one sentence naming the round.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A18 - Three Showrunner kinds can open the four permitted pages
**Needs:** login: Showrunner only on QA Test; login: Showrunner plus extended-lt on QA Test; login: LT granted only the Showrunner page, without a Showrunner designation, on QA Test; the four pages enabled for QA Test.

**Do:**

Run steps 1–5 separately for each of the three logins. Record the role description, never its email, password or login form.

1. Open https://staging.letsdoitsmartly.com/qa-test/assignments.
2. Open https://staging.letsdoitsmartly.com/qa-test/roles.
3. Open https://staging.letsdoitsmartly.com/qa-test/profile-reviews.
4. Open https://staging.letsdoitsmartly.com/qa-test/showrunner.
5. Inspect the sidebar and the menu opened from the user picture.

**You should see (OK):**

- “Assignments”, “Profile Reviews” and “Showrunner” open at their requested addresses.
- The roles address opens without a login redirect; its account area says “Access Restricted” and “Only Chapter Admins can manage Leadership Team accounts and logins.”
- There are no account creation, account editing, password-reset or account-deletion controls.
- For the two logins with a Showrunner designation, Settings/Profile navigation and the BNI connection banner are absent; record the page-only LT’s navigation separately.

**Take this proof:**

- `A18_showrunner-only.mp4` — must show: staging address bar and Windows clock/date; all four pages, the roles restriction, sidebar and user menu for Showrunner only.
- `A18_showrunner-extended-lt.mp4` — must show: the same four pages and controls for Showrunner plus extended-lt, with staging address bar and Windows clock/date.
- `A18_showrunner-page-only.mp4` — must show: the same four pages and the actual navigation for the page-only LT, with staging address bar and Windows clock/date.

**If it is not as described:** mark NOT OK; save `A18_FAIL_page-access.png` showing the actual result; write one sentence naming the login kind and page.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A19 - Showrunner is turned away from Settings and Billing
**Needs:** the three QA Test logins from A18; a signed-in session for each attempt.

**Do:**

Repeat these steps for each login. If an attempt leaves you at the sign-in page, sign in again before trying the next protected address. Keep all sign-in details out of the recording.

1. Open https://staging.letsdoitsmartly.com/qa-test/settings.
2. Read the destination address and the sentence above the sign-in fields.
3. Open https://staging.letsdoitsmartly.com/qa-test/billing in a newly signed-in session.
4. Open https://staging.letsdoitsmartly.com/account/renew in a newly signed-in session.

**You should see (OK):**

- Settings sends you to https://staging.letsdoitsmartly.com/login?error=AccessDenied.
- The sign-in page says exactly: “You do not have access to that page. Sign in with an account that does, or ask your chapter admin.”
- Billing and account renewal turn the Showrunner away; neither shows usable billing or payment controls.
- No chapter settings or billing details are exposed.

**Take this proof:**

- `A19_showrunner-only.mp4` — must show: staging address bar, Windows clock/date, Settings redirect and exact sentence, then the Billing and renewal destinations.
- `A19_showrunner-extended-lt.mp4` — must show: the same attempts and visible results for the mixed designation login, with address bar and clock/date.
- `A19_showrunner-page-only.mp4` — must show: the same attempts and visible results for the page-only LT, with address bar and clock/date.

**If it is not as described:** mark NOT OK; save `A19_FAIL_protected-page.png` showing the actual result; write one sentence naming the login kind and address.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A20 - Showrunner saves presentation work but cannot create protected roles
**Needs:** the three QA Test logins from A18; reserved editing time; an ordinary assignment with an editable sub-role title, an ordinary slide with editable text, and an existing PPT draft card with editable text.

**Do:**

Before you start, take a picture of each original value and the existing protected roles. Use synthetic test entries only. Run the table for each login; do not switch to Super Admin to make a Showrunner action succeed.

| Check | Editor to open in step 1 | Temporary value in step 2 | Button in step 3 |
|---|---|---|---|
| Assignment | https://staging.letsdoitsmartly.com/qa-test/assignments; the test member’s sub-role title field | `A20 assignment check` | “Save Changes” |
| Slide content | https://staging.letsdoitsmartly.com/qa-test/slide-manager; the ordinary slide’s pencil button | `A20 slide check` in an existing text field | “Save” |
| PPT draft | https://staging.letsdoitsmartly.com/qa-test/ppt-builder; “Manual Builder”; the existing test card | `A20 draft check` in an existing text field | “Save Cards” |
| Protected Showrunner role | https://staging.letsdoitsmartly.com/qa-test/assignments; “Manage” → “Add New Role” | `Showrunner` in “Role Name”; leave slide selections unchanged | “Create Role” |
| Protected President role | Same role editor | `President` in “Role Name”; leave slide selections unchanged | “Create Role” |
| Protected VP role | Same role editor | `Vice President` in “Role Name”; leave slide selections unchanged | “Create Role” |

If a login is turned away from PPT Builder, or the Showrunner-page-only login is turned away from Slide Manager (a page saying you have no access, or a redirect), that is CORRECT (Q11): take one picture of what you see, mark that row OK, and go on to the next row. This is expected for the login whose only allowed page is the Showrunner page; Sasha decides whether the other logins are meant to reach these pages (question Q11).

For the first three rows, use all eight steps. For each protected-role row, use steps 1–3 only: a refusal must leave nothing to restore. Close the refused dialog before the next row. If a protected role is actually created, stop this card and record NOT OK.

1. Open the editor listed in the next table row.
2. Enter that row’s temporary value.
3. Click its listed save or create button.
4. Reload the browser.
5. Reopen the same editor to check the saved value.
6. Restore the original value from the before picture.
7. Click the same save button.
8. Reload the browser to check the restoration.

**You should see (OK):**

- Each ordinary assignment, slide-text and draft-text change remains when its editor is reopened after reload.
- All three original values can be saved back.
- Protected-role creation shows: “Only a Chapter Admin may create protected roles.”
- No new Showrunner, President or Vice President role appears.

**Take this proof:**

- `A20_saved-work.mp4` — must show: staging address bar and Windows clock/date; each original value, temporary value, save and reopened saved value; identify each login by role description.
- `A20_protected-roles.mp4` — must show: staging address bar, Windows clock/date, each requested role name and its refusal for each login.
- `A20_restored.mp4` — must show: staging address bar, Windows clock/date and all original assignment, slide and draft values after restoration and reload.

**If it is not as described:** mark NOT OK; save `A20_FAIL_presentation-work.png` showing the actual result; write one sentence naming the login kind and failed row.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A20b - Showrunner builds, downloads and opens a presentation
**Needs:** the three QA Test logins from A18; reserved generation time; a separate disposable QA Test meeting date for each login; an agreed way to restore or retain those test build rows; Windows desktop PowerPoint.

**Do:**

Before you start, take a picture of the original “Meeting Build” list. Repeat for each login using its supplied test date. Take the website pictures with the address bar and clock, and the PowerPoint slideshow pictures as described in section 1 (the slide only).

1. Select the supplied date under “Meeting Build” at https://staging.letsdoitsmartly.com/qa-test/showrunner.
2. Click “Start build”.
3. Click “Download Deck (ZIP)” when that date’s deck is ready.
4. Extract the downloaded ZIP into its own folder.
5. Open that folder’s `main.pptx` in desktop PowerPoint.
6. Press F5 to show slide 1.
7. Click “Mark reviewed” on the matching meeting-date row in the browser.
8. Restore the test build list using the agreed cleanup arrangement; keep any agreed retained test rows identified in the note.

Keep the extracted `presentations` folder beside `main.pptx`.

**You should see (OK):**

- The selected meeting date gains a build that advances to “Ready”.
- A ZIP downloads and its `main.pptx` opens without a repair prompt.
- Slide 1 displays in the PowerPoint slideshow.
- The matching browser row changes to “Reviewed”; cleanup matches the agreed arrangement.

**Take this proof:**

- `A20b_builds.mp4` — must show: staging address bar, Windows clock/date, original build list, selected date, starting/building state, “Ready”, download and “Reviewed” for all three logins.
- `A20b_opens_slide1.png` — must show: PowerPoint F5 slide 1 of the downloaded deck; repeat for the decks of the other two logins (`A20b_opens_slide1_<login>.png`).
- `A20b_restored.png` — must show: staging address bar, Windows clock/date and the final build list after agreed cleanup, identifying any approved retained test rows.

**If it is not as described:** mark NOT OK; save `A20b_FAIL_build-or-open.png` showing the actual result; write one sentence naming the login kind and meeting date.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A21 - Traffic Lights sharing shows the chapter, public link and PIN line
**Needs:** login: LT with Traffic Lights access on QA Test; an existing public scoreboard PIN; Sasha’s PIN-sharing decision confirmed.

**Do:**

1. Open https://staging.letsdoitsmartly.com/qa-test/traffic-lights.
2. Click “Share with your members”.
3. Read the “Message preview” without copying or sending it.
4. Cover every displayed PIN value with a solid black box before saving the picture.

The PIN can appear both inside the preview and in the explanatory line below it. Cover both values while leaving “PIN to view:” readable.

**You should see (OK):**

- The dialog is titled “Share with your members”.
- The preview names QA Test.
- It contains https://staging.letsdoitsmartly.com/public/qa-test.
- It includes a “PIN to view:” line followed by the configured PIN.

**Take this proof:**

- `A21_share-redacted.png` — must show: staging address bar, Windows clock/date, dialog title, QA Test chapter name, complete public link and readable “PIN to view:” wording; every PIN value must be covered.

**If it is not as described:** mark NOT OK; save `A21_FAIL_share-redacted.png` showing the actual result with every PIN value covered; write one sentence.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A22 - All four screens and both Builder modes use the same progress card
**Needs:** reserved QA Test generation time; Super Admin login for all five routes through generation; a Showrunner login for an additional running-state picture; an existing Manual Builder draft; agreed meeting date; an existing usable Meeting Build row.

**Do:**

Before you start, take a picture of the original Manual Builder contents. Preserve every draft entry. Use the agreed date throughout and finish each run before starting the next.

1. At https://staging.letsdoitsmartly.com/qa-test/slide-manager, click “Auto Generate PPT”, leaving “Current slide order” selected when that choice is shown.
2. Close “Slips Audit Status” with its top-right close button while the deck is building.
3. Open the header’s “Download PPT” dialog on https://staging.letsdoitsmartly.com/qa-test/assignments.
4. Click that dialog’s “Download Deck (ZIP)” button after selecting the agreed meeting date and intended “Presentation Type”.
5. At https://staging.letsdoitsmartly.com/qa-test/showrunner, click “Generate deck” on the agreed “Meeting Build” row.
6. At https://staging.letsdoitsmartly.com/qa-test/ppt-builder in “Auto Generate” mode, click “Auto Generate PPT”.
7. On the same Builder page in “Manual Builder” mode, click “Save & Generate PPT” without changing the existing draft.
8. Repeat the Meeting Build generation from the Showrunner login for a running-state comparison.

**You should see (OK):**

- Every run uses the same status headings and explanatory wording for the same stage.
- Slide Manager has one progress card in the dialog, then one on the page after closing it.
- The compact and larger cards both show readable status, elapsed time and meeting context.
- The existing Manual Builder contents remain intact.

**Take this proof:**

- `A22_five-flows.mp4` — must show: staging address bar and Windows clock/date; the starting control and running progress card on Slide Manager, header, Meeting Build, Builder Auto and Builder Manual; the original and unchanged Manual Builder contents.
- `A22_showrunner-running.png` — must show: staging address bar, Windows clock/date, “Meeting Build”, meeting date and the running progress card in the Showrunner session.

**If it is not as described:** mark NOT OK; save `A22_FAIL_progress-card.png` showing the actual result; write one sentence naming the screen and Builder mode if applicable.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### A23 - Real progress survives leaving the page and stays readable
**Needs:** the five generation flows from A22; reserved real QA Test runs; the same browser and computer throughout each return; original theme and window size recorded.

**Do:**

Use this card during each A22 flow. Start recording before generation and keep recording through the brief packaging stage. For the header flow, reopen “Download PPT” after returning. For Builder, check the original Auto or Manual mode.

These are the exact stage texts to look for:

| Stage | On-screen wording |
|---|---|
| Queued, first waiting deck | “You're Next in Line” / “Another deck is being built. Yours starts as soon as it finishes.” |
| Queued, more decks ahead | “1 Deck Ahead of Yours”, or the actual larger number followed by “Decks Ahead of Yours” / “Decks are built one at a time.” |
| Building | “Building Your Slides” / “This is the longest step. Photos, logos and videos are added as each slide is built.” |
| Packaging | “Saving Your File” / “Checking the file and adding linked PowerPoint files.” followed by the actual slide count when available |
| Ready | “Your Deck Is Ready” / slide count, file size, “built in” time and “Available until” date/time when supplied |

Only check Queued when another deck is already building and this test deck must wait. If that situation does not occur, record “Queued not observed — no other deck building”; do not manufacture it.

1. Observe a real run from its first visible stage through “Your Deck Is Ready”.
2. During a building stage, leave for https://staging.letsdoitsmartly.com/qa-test/assignments.
3. Return to the original generation page for the same meeting date.
4. Refresh that page once.
5. Use the sun/moon button to show the card in light theme.
6. Use the sun/moon button to show it in dark theme.
7. Drag the browser window’s edge inward until it is about phone width.
8. Restore the original browser width and theme after the run.

Arrange steps 2–7 during the run while recording; if a stage finishes too quickly, use the next reserved real run to capture it.

**You should see (OK):**

- The applicable real stages use the wording above; there is no percentage pretending to measure completion.
- Returning and refreshing recover the same meeting date and continuing elapsed time or ready result; Builder keeps its mode.
- Ready has exactly one “Download Deck (ZIP)” link for that run, with any warnings retained above it.
- Text and controls remain readable in light theme, dark theme and the narrow window, without clipped text or sideways scrolling.

At Ready, both card sizes must also show these exact sentences once:

“Unzip the file, then open main.pptx. Keep the presentations folder next to it.”

“Your browser downloads the file next. Large files can take a minute.”

**Take this proof:**

- `A23_real-stages-and-return.mp4` — must show: staging address bar and Windows clock/date; screen, Builder mode and meeting date; real Queued when available, Building, Packaging and Ready; elapsed time before leaving and after returning and refreshing. Record all five flows in this file.
- `A23_themes-phone-and-ready.mp4` — must show: staging address bar and Windows clock/date; each flow in light, dark and phone-width views; Ready’s metadata, warnings when present, single download link and both exact helper sentences; original window size and theme restored at the end.

**If it is not as described:** mark NOT OK; save `A23_FAIL_real-progress.png` showing the actual result; write one sentence naming the screen, stage and failed observation.

Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

## Part B: tracker rows that are merged on staging and still need manual proof

### K1.1 (MR !463) - Deck order and slide numbers match the saved list

**Re-check, 18–19 Oct:** the pass-rule update reopened the earlier PASS until task-specific proof is attached and independently checked.
**Needs:** A12–A15 saved test order, its original-order pictures, and an existing saved deck with its order recorded; use the deck from A1, or generate new ones as below.
**Do:**

1. Open `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
2. Choose **Current slide order** under **Saved deck**.
3. Click **Auto Generate PPT**.
4. Open the downloaded, extracted `main.pptx` in desktop PowerPoint.
5. Press **F5**.
6. Compare the slides from slide 1 with the saved Slide Manager list, including the moved section.
7. Repeat steps 2–6 with the named saved deck selected instead.
8. Restore the original Slide Manager order using the pictures taken before A12–A15.

**You should see (OK):**

- The current-order deck follows the saved list; any omitted slide has a matching explanation.
- Slide Manager’s displayed slide numbers match the fresh deck, including the moved section.
- The explicitly selected saved deck follows its own recorded order.

**Take this proof:**

- `K1.1_current-order.mp4` — must show the staging address bar, Windows clock/date, saved list and numbers, PowerPoint’s actual slide numbers, then the corresponding F5 slideshow.
- `K1.1_saved-deck.mp4` — must show the staging address bar, Windows clock/date, selected saved deck and its recorded order, then that deck’s numbered slides and F5 slideshow.
- `K1.1_restored.png` — must show the staging address bar, Windows clock/date and restored original list.

**If it is not as described:** mark NOT OK; save `K1.1_FAIL_order.png` showing the mismatch; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K1.2 (MR !463) - Only permitted users see Download PPT

**Needs:** login: plain LT without presentation permission on QA Test; login: Chapter Admin on QA Test; login: Showrunner on QA Test.
**Do:**

1. Sign in as the plain LT.
2. Open `https://staging.letsdoitsmartly.com/qa-test/assignments`.
3. Inspect the page header.
4. Sign in as Chapter Admin in a separate browser session.
5. Generate and download a deck through **Download PPT**, following A1.
6. Sign in as Showrunner in a separate browser session.
7. Generate and download a deck through **Download PPT**, following A1.

**You should see (OK):**

- The plain LT has no **Download PPT** button.
- Chapter Admin and Showrunner both have the button.
- Both permitted users can finish generation and download their deck.

**Take this proof:**

- `K1.2_plain-lt.png` — must show the staging address bar, Windows clock/date and complete header without the button.
- `K1.2_chapter-admin.mp4` — must show the staging address bar, Windows clock/date, button, completed generation and download.
- `K1.2_showrunner.mp4` — must show the same items for Showrunner; exclude login details.

**If it is not as described:** mark NOT OK; save `K1.2_FAIL_download.png` showing the actual header or failed generation; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K1.3 (MR !463, !470) - Custom slides show their linked role

**Needs:** QA Test examples of a custom slide linked to a populated role, an unlinked custom slide and a slide linked to an empty role.
**Do:**

1. Open `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
2. Find the populated linked custom slide.
3. Compare its displayed role name with the role information in the slide-warning area.
4. Click its role link.
5. Check the destination at `https://staging.letsdoitsmartly.com/qa-test/assignments`.
6. Inspect the unlinked custom slide.
7. Inspect the slide linked to the empty role.

**You should see (OK):**

- The linked role’s exact name agrees in both places.
- Its link reaches the corresponding role on Assignments.
- The unlinked slide says **“No role linked”**.
- The empty-role example still shows **“Empty role”** rather than losing that warning.

**Take this proof:**

- `K1.3_role-links.mp4` — must show the staging address bar and Windows clock/date throughout the linked-name comparison, Assignments destination, unlinked example and empty-role warning; attach to both MRs.

**If it is not as described:** mark NOT OK; save `K1.3_FAIL_role.png` showing the wrong name, destination or warning; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K1.4 (MR !452) - Delete a slide and its copies, then recover them

**Needs:** a disposable QA Test original slide with copies and recorded settings; use the deck from A1, or generate a new one after deletion as below.
**Do:**

1. Before you start, take a picture of the original slide, its copies, order and settings at `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
2. Click the original slide’s trash icon.
3. Confirm the listed copies with **Delete Slide & All Copies**.
4. Click **Undo** immediately.
5. Repeat steps 2–3 to check recovery after leaving the page.
6. Generate a fresh deck using A1.
7. Inspect that deck in desktop PowerPoint with **F5**, advancing through the places where the original and copies previously appeared.
8. Restore the group from **Deleted slides**, matching the original picture.

**You should see (OK):**

- The confirmation names the copies that will disappear.
- **Undo** returns the whole group with its original order and settings.
- The deck generated while the group is deleted contains neither the original nor its copies.
- **Deleted slides** shows the recovery deadline and restores the group correctly.

**Take this proof:**

- `K1.4_delete-and-undo.mp4` — must show the staging address bar, Windows clock/date, original settings, confirmation, deletion and immediate Undo.
- `K1.4_deleted-deck.mp4` — must show the staging address bar, Windows clock/date, fresh deck, PowerPoint’s actual slide numbers and F5 slideshow around the removed slides.
- `K1.4_restored.mp4` — must show the staging address bar, Windows clock/date, recovery deadline and final order/settings matching the original.

**If it is not as described:** mark NOT OK; save `K1.4_FAIL_recovery.png` showing what remained missing or changed; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K2.1 (MR !456) - All six dates and stats fit on the slides

**Needs:** six prepared Speaker Rotation entries and a stats slide filled to the most rows its editor allows (Global and India allow five), with original-content pictures; use the deck from A1, or generate a new one after preparing that content.
**Do:**

1. Open `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
2. Record the six saved Speaker Rotation entries and every saved stats row (the stats editor allows up to five rows on Global and India).
3. Open the corresponding extracted `main.pptx` in desktop PowerPoint.
4. Press **F5**.
5. Advance through **Speaker Rotation** and every continuation slide.
6. Advance through the prepared stats slide and every continuation slide.
7. Restore any content changed for this check from the original-content pictures.

**You should see (OK):**

- All six Speaker Rotation entries appear, with no missing date or accompanying text.
- Every saved stats row appears in its saved order.
- Capital letters, punctuation and number formatting match the saved custom text exactly.
- No text is clipped, overlapping or outside a slide.

**Take this proof:**

- `K2.1_saved-content.mp4` — must show the staging address bar, Windows clock/date and every entry in each editor.
- `K2.1_six-items.mp4` — must show the staging address bar and Windows clock/date before PowerPoint; show each actual slide number before its F5 view, including continuation pages.
- `K2.1_restored.png` — must show the staging address bar, Windows clock/date and restored original content.

Same pictures as A2 may prove the stats portion when they contain these six rows; attach them to the MR of this task too.

**If it is not as described:** mark NOT OK; save `K2.1_FAIL_missing-text.png` showing the missing or clipped item; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K2.2 (MR !456) - Start Presentation opens the attached PowerPoint

**Re-check, 18–19 Oct:** the pass-rule update reopened the earlier PASS until task-specific proof is attached and independently checked.
**Needs:** use the deck from A1, or generate a new one containing both an attached presentation and an example without an upload; keep `presentations` beside `main.pptx`.
**Do:**

1. Open the extracted folder containing `main.pptx` and `presentations`.
2. Open `main.pptx` in desktop PowerPoint.
3. Press **F5**.
4. Advance to the populated presentation slide.
5. Click the **▶  Start Presentation** button (a small play symbol, then the words).
6. Return to the main slideshow.
7. Advance to the prepared slide without an upload.

**You should see (OK):**

- The attached presentation opens in slideshow mode.
- There is no repair prompt or missing-file message.
- The missing-upload example says **“No presentation uploaded”** instead of offering a broken launch button.
- The generation result also warns about that missing presentation.

**Take this proof:**

- `K2.2_launch.mp4` — must show the staging address bar, Windows clock/date, extracted folder, actual presentation slide number, F5 launch and opened companion slideshow.
- `K2.2_missing-upload.mp4` — must show the staging address bar, Windows clock/date, generation warning and numbered F5 view saying **“No presentation uploaded”**.

**If it is not as described:** mark NOT OK; save `K2.2_FAIL_launch.png` showing the actual message or broken button; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K2.3 (MR !475) - Birthday and Weekly slides keep the saved photo crop

**Needs:** Aster Fixture01’s saved crop, x=0.35, y=0.6, zoom=1.4; use the deck from A1, or generate a new one with a meeting date whose birthday window includes 24 October.
**Do:**

1. Open the saved cropped-photo preview for Aster Fixture01 through the existing QA Test profile arrangement.
2. Open the corresponding extracted `main.pptx` in desktop PowerPoint.
3. Press **F5**.
4. Advance to **Birthday Announcement** containing Aster Fixture01.
5. Advance to Aster Fixture01’s **Weekly Presentation** slide.

**You should see (OK):**

- Both slides use the same part of Aster’s photograph as the saved crop.
- Neither slide returns to the full, uncropped photograph.
- The photograph is not stretched or unexpectedly shifted.

**Take this proof:**

- `K2.3_crop-comparison.mp4` — must show the staging address bar, Windows clock/date, saved cropped-photo preview, both actual slide numbers and both F5 slides.

**If it is not as described:** mark NOT OK; save `K2.3_FAIL_crop.png` showing which slide uses the wrong crop; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K2.4 (MR !453) - Photo-video padding matches the slide background

**Re-check, 18–19 Oct:** the pass-rule update reopened the earlier PASS until task-specific proof is attached and independently checked.
**Needs:** a QA Test photo-made video on a slide prepared with background `#123456`, plus its original-layout picture; use the deck from A1, or generate a new one containing this example.
**Do:**

1. Before you start, take a picture of the original layout.
2. Open the prepared deck’s extracted `main.pptx` in desktop PowerPoint.
3. Press **F5**.
4. Advance to the prepared photo-video slide.
5. Watch the video alongside its countdown.
6. Restore the original layout after the check.

**You should see (OK):**

- Padding around the video matches the slide background.
- There are no mismatched black or white bars.
- The photograph keeps its proportions.
- Video and countdown play smoothly together.

**Take this proof:**

- `K2.4_video.mp4` — must show the staging address bar, Windows clock/date, prepared background, actual slide number and F5 video playing with its countdown.
- `K2.4_restored.mp4` — must show the staging address bar, Windows clock/date, original-layout picture and matching restored layout.

**If it is not as described:** mark NOT OK; save `K2.4_FAIL_padding.png` showing the wrong padding or distortion; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K2.7 (MR !453) - A skipped slide has a useful warning

**Needs:** a named, enabled QA Test slide deliberately missing required media, its original-settings picture and the known report cutoff date; use the deck from A1, or generate a new one with this example enabled.
**Do:**

1. Before you start, take a picture of the original slide settings.
2. Generate the prepared example through `https://staging.letsdoitsmartly.com/qa-test/slide-manager`, following A1’s download and extraction steps.
3. Inspect the warning beside the completed generation.
4. Open the extracted `main.pptx` in desktop PowerPoint.
5. Press **F5**.
6. Advance through the valid slides immediately before and after the omitted slide’s expected position.
7. Restore the original slide settings.

**You should see (OK):**

- The warning names the omitted slide and explains the missing media.
- **“Report cutoff:”** shows the known report cutoff date.
- The remaining valid slides are present and readable.

**Take this proof:**

- `K2.7_warning.png` — must show the staging address bar, Windows clock/date, omitted slide’s name, reason and cutoff date.
- `K2.7_remaining-deck.mp4` — must show the staging address bar and Windows clock/date before PowerPoint, actual slide numbers and F5 views around the omission.
- `K2.7_restored.png` — must show the staging address bar, Windows clock/date and restored original settings.

**If it is not as described:** mark NOT OK; save `K2.7_FAIL_warning.png` showing the missing or incorrect warning; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K3.1 (MR !454) - An inactive holder does not block Assignments

**Needs:** one synthetic QA Test role holder; the Q4 steps in section 3 for changing and restoring that member’s status; original status and assignment pictures.
**Do:**

1. Before you start, take pictures of the holder at `https://staging.letsdoitsmartly.com/qa-test/members` and their assignments at `https://staging.letsdoitsmartly.com/qa-test/assignments`.
2. If the missing browser instructions have not been supplied, mark BLOCKED and stop this card.
3. Set the holder inactive using the Q4 steps in section 3.
4. Open `https://staging.letsdoitsmartly.com/qa-test/assignments`.
5. Change another ordinary assignment.
6. Click **Save Changes**.
7. Remove or replace the inactive holder using the remove control beside their name.
8. Restore the member’s original status and all changed assignments using the original pictures and supplied browser instructions.

**You should see (OK):**

- Assignments opens with **“Inactive in BNI”** beside the inactive holder.
- Saving the unrelated assignment succeeds without a membership error.
- The inactive holder can be removed or replaced.
- The final member status and assignments match the original pictures.

**Take this proof:**

- `K3.1_assignments.mp4` — must show the staging address bar, Windows clock/date, original status/assignments, inactive badge, unrelated successful save and holder removal or replacement.
- `K3.1_restored.png` — must show the staging address bar, Windows clock/date and restored member status and assignments.

**If it is not as described:** mark NOT OK; save `K3.1_FAIL_inactive-holder.png` showing the error or missing prerequisite; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K3.2 (MR !454) - Inactive members disappear from role and sponsor slides

**Needs:** the Q4 steps in section 3, a synthetic holder with known role and sponsor slides, and original pictures; use the deck from A1, or generate a new one while that holder is inactive.
**Do:**

1. Before you start, take pictures of the member’s original status and assignments.
2. Set the member inactive using the supplied browser instructions; do not start without them.
3. Generate a fresh QA Test deck using A1.
4. Open its extracted `main.pptx` in desktop PowerPoint.
5. Press **F5**.
6. Inspect the holder’s former role and sponsor slides, including any continuation pages.
7. Compare their actual slide numbers with `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
8. Restore the member’s original status and assignments using the original pictures and supplied browser instructions.

**You should see (OK):**

- The inactive holder appears on no role or sponsor slide.
- Other active holders remain present.
- Slide Manager’s displayed numbers match the freshly generated deck.
- The member’s original status and assignments are restored.

**Take this proof:**

- `K3.2_active-only.mp4` — must show the staging address bar, Windows clock/date, inactive member status, Slide Manager numbers, actual PowerPoint slide numbers and relevant F5 slides.
- `K3.2_restored.png` — must show the staging address bar, Windows clock/date and restored original status and assignments.

**If it is not as described:** mark NOT OK; save `K3.2_FAIL_inactive-slide.png` showing the unexpected name, numbering difference or missing prerequisite; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K3.3 (MR !463) - All six club slides show the right people clearly

**Re-check, 18–19 Oct:** the pass-rule update reopened the earlier PASS until task-specific proof is attached and independently checked.
**Needs:** the expected active-member list for each of the six populated QA Test clubs; use the deck from A1, or generate a new one containing all six clubs.
**Do:**

1. Open `https://staging.letsdoitsmartly.com/qa-test/members`.
2. Compare the expected club lists with **Active Members**.
3. Open the corresponding extracted `main.pptx` in desktop PowerPoint.
4. Press **F5**.
5. Inspect **Silver Club Members**, **Gold Club Members** and **Vilfredo Club Members**.
6. Inspect **Double Diamond Club Members**, **Triple Diamond Club** and **Four Diamonds Club**.

**You should see (OK):**

- Each club contains its expected active members only.
- Names run alphabetically from A to Z.
- Captions contain names without company lines.
- Photographs have clean shapes and do not overlap names or one another.

**Take this proof:**

- `K3.3_club-lists.mp4` — must show the staging address bar, Windows clock/date and expected club lists compared with active membership.
- `K3.3_six-clubs.mp4` — must show the staging address bar and Windows clock/date before PowerPoint, then each club’s actual slide number and complete F5 slide; include all six.

**If it is not as described:** mark NOT OK; save `K3.3_FAIL_club.png` showing the incorrect member, order or layout; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K3.4 (MR !454) - Four, seven and eight people split into balanced groups

**Re-check, 18–19 Oct:** the pass-rule update reopened the earlier PASS until task-specific proof is attached and independently checked.
**Needs:** prepared QA Test groups of four, seven and eight synthetic holders, their role names and original-assignment pictures; use the deck from A1, or generate a new one containing those groups.
**Do:**

1. Before you start, take a picture of the original assignments at `https://staging.letsdoitsmartly.com/qa-test/assignments`.
2. Open the prepared extracted `main.pptx` in desktop PowerPoint.
3. Press **F5**.
4. Advance through the slides for the four-person group.
5. Advance through the slides for the seven-person group.
6. Advance through the slides for the eight-person group.
7. Restore the original assignments after the check.

**You should see (OK):**

- Four people split into two groups of two.
- Seven people split into groups of four and three.
- Eight people split into two groups of four.
- All 19 photographs have equal size, with readable, centred captions.

**Take this proof:**

- `K3.4_group-layouts.mp4` — must show the staging address bar, Windows clock/date, prepared group names/counts, actual PowerPoint slide numbers and every corresponding F5 slide.
- `K3.4_restored.mp4` — must show the staging address bar, Windows clock/date, original-assignment picture and matching restored assignments.

**If it is not as described:** mark NOT OK; save `K3.4_FAIL_split.png` showing the incorrect group size or layout; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K3.5 (MR !454) - Tenure labels stay clear of both countdowns

**Re-check, 18–19 Oct:** the pass-rule update reopened the earlier PASS until task-specific proof is attached and independently checked.
**Needs:** known saved tenure examples, including Aster Fixture01 at six months and a member with at least one completed year; use the deck from A1, or generate a new one containing their Weekly and R&T slides.
**Do:**

1. Open the extracted `main.pptx` in desktop PowerPoint.
2. Press **F5**.
3. Advance to Aster Fixture01’s **Weekly Presentation** slide.
4. Watch its 30-second countdown.
5. Advance to Aster Fixture01’s **Referrals & Testimonials** slide.
6. Watch its 15-second countdown.
7. Inspect both slide types for the known member with at least one completed year.

**You should see (OK):**

- Aster has no tenure badge on either slide because the saved tenure is under one year.
- The older member has the expected completed-years label on both slide types.
- Tenure text does not touch the timer or footer.
- Both countdowns play without covering member information.

**Take this proof:**

- `K3.5_tenure-and-timers.mp4` — must show the staging address bar, Windows clock/date, known saved tenure values, actual slide numbers and F5 playback of both slide types for both examples.

Same pictures as A6 may be used where they show these same slides and clearance; attach them to the MR of this task too. This card does not establish how tenure was derived from a join date.

**If it is not as described:** mark NOT OK; save `K3.5_FAIL_tenure.png` showing the wrong badge or collision; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K4.1 (MR !464, !471) - The public R&T page requires the right PIN

**Needs:** the current full QA Test public R&T web address copied from the app, its current PIN supplied privately, and a new private browser window.
**Do:**

1. Open the supplied public R&T address in the private window.
2. Enter a deliberately incorrect PIN in **Access PIN**.
3. Click **Unlock Scoreboard**.
4. Replace it with the correct PIN.
5. Click **Unlock Scoreboard**.

**You should see (OK):**

- The page initially asks for the PIN.
- The incorrect entry shows **“Incorrect PIN”** and does not open the protected page.
- The correct entry opens **Referrals & Testimonials Swap** for QA Test.

**Take this proof:**

- `K4.1_pin-check.mp4` — must show the staging address bar, Windows clock/date, initial prompt, incorrect-PIN message and successful page; exclude login details and cover any readable PIN before saving; attach to both MRs.

**If it is not as described:** mark NOT OK; save `K4.1_FAIL_access.png` with any readable PIN covered; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K4.2 (MR !464, !468) - Only the intended R&T numbers change

**Re-check, 18–19 Oct:** the pass-rule update reopened the earlier PASS until task-specific proof is attached and independently checked.
**Needs:** the missing approved synthetic QA run, its original and changed decks, and the expected numbers for three named members; use the deck from A1 as the original only if that approved run uses it.
**Do:**

1. If the approved run or its decks and expected numbers are missing, mark BLOCKED and stop this card.
2. Open the original deck in desktop PowerPoint.
3. Press **F5**.
4. Inspect the three named members’ **Referrals & Testimonials** slides.
5. Open the changed deck in desktop PowerPoint.
6. Press **F5**.
7. Inspect the same three members and unchanged comparison slides.

**You should see (OK):**

- The three members’ changed numbers match the supplied expected numbers.
- Fonts, photographs, tenure labels and surrounding layout match the original.
- Timers still play and comparison slides remain unchanged.
- Neither deck asks PowerPoint to repair it.

**Take this proof:**

- `K4.2_before-after.mp4` — must show the staging address bar, Windows clock/date, supplied three-member comparison, original/changed deck names, actual slide numbers and both F5 views; attach to both MRs.

**If it is not as described:** mark NOT OK; save `K4.2_FAIL_swap.png` showing the mismatch or missing prerequisite; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K4.3 (MR !464) - The public R&T page shows when uploading opens

**Needs:** the current full QA Test public R&T address and private PIN; the later upload/download check additionally needs the missing approved synthetic run and its expected results.
**Do:**

1. Open the supplied staging public R&T address.
2. Unlock it with the current PIN.
3. Inspect the page before the approved run has completed.
4. If the approved run is unavailable, record that missing prerequisite and stop after this picture.
5. After that approved run, upload its fresh deck using **Upload & Update Numbers**.
6. Inspect the completed result.
7. Click **Download Swapped Deck**.

**You should see (OK):**

- Before completion, **“R&T Number Swap Locked”** and **“Scheduled to open:”** show the meeting’s opening information.
- After completion, the page offers **Swap R&T Numbers**.
- A successful upload shows **“R&T Numbers Updated”**, meeting date, lock time and the **Swapped**, **Not Found**, **Unchanged** and **Duplicates** counts.
- The download is available; counts and listed names match the approved run.

**Take this proof:**

- `K4.3_before-opening.png` — must show the staging address bar, Windows clock/date, locked heading and scheduled opening; cover any readable PIN.
- `K4.3_upload-download.mp4` — only after the approved run; must show the staging address bar, Windows clock/date, chosen deck, complete result and download.

**If it is not as described:** mark NOT OK; save `K4.3_FAIL_public-page.png` showing the actual state or missing prerequisite; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K5.1 (MR !458, !470) - Every generation screen shows the progress card clearly

**Re-check, 18–19 Oct:** the pass-rule update requires fresh proof after the progress-card fixes; tests and one running picture do not cover every screen and state.
**Needs:** A22–A23; login: Showrunner on QA Test; login: Chapter Admin on QA Test; reserved real generation runs and the original PPT draft.
**Do:**

1. Complete A22 on Slide Manager, the header, Meeting Build and both PPT Builder modes.
2. Complete A23’s real progress-state checks on those same five flows.
3. Repeat the visible checks in light theme.
4. Repeat the visible checks in dark theme.
5. Repeat with the browser narrowed by dragging its edge.
6. Capture a fresh Showrunner generation while **“Building Your Slides”** is visible.
7. Restore any draft or QA Test settings changed during the checks.

**You should see (OK):**

- Each flow shows the same readable progress card without clipping or horizontal scrolling.
- Observed real stages show the appropriate wording, including **“Building Your Slides”**, **“Saving Your File”** and **“Your Deck Is Ready”**.
- Ready shows one download link, its available details and **“Unzip the file, then open main.pptx. Keep the presentations folder next to it.”**
- Returning to the page resumes the existing run; any required state not actually seen remains missing proof.

**Take this proof:**

- `K5.1_light.mp4` — must show the staging address bar, Windows clock/date, each flow, observed states and narrow-window views in light theme.
- `K5.1_dark.mp4` — must show the same coverage in dark theme, including the fresh Showrunner building state.
- `K5.1_restored.png` — must show the staging address bar, Windows clock/date and restored original draft/settings.

Same pictures as A22 and A23; attach them to the MRs of this task too. These recordings may reuse those captures.

**If it is not as described:** mark NOT OK; save `K5.1_FAIL_progress.png` showing the broken or missing state; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K6.1 (MR !478) - Central stats, chapter stats and the deck agree

**Needs:** A2 and A7–A11; Super Admin session; reserved central-stats interval; use the deck from A1, or generate fresh comparison decks during A9–A10.
**Do:**

1. Complete A7’s central/custom checks at `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
2. Complete A8’s two-tab checks.
3. Complete A9’s central-change and restoration check at `https://staging.letsdoitsmartly.com/admin/central-stats`.
4. Complete A10’s editor, preview and deck comparison.
5. Complete A11’s visible archive-and-restore check.
6. Open the corresponding extracted `main.pptx` in desktop PowerPoint.
7. Press **F5** and inspect the Global and India stats slides.
8. Restore any remaining test values, source choices or archived slides to the recorded originals.

**You should see (OK):**

- Existing custom strings keep their exact case, punctuation and number formatting.
- A refused second-tab save keeps the text that was typed.
- Central changes reach inheriting slides while custom slides keep their own values.
- Editors, previews and F5 slides agree on titles, row counts, order and text; restored content matches the originals.

**Take this proof:**

- `K6.1_editors.mp4` — must show the staging address bar, Windows clock/date, central/custom examples, retained second-tab text and visible archive/restore.
- `K6.1_central-change.mp4` — must show the staging address bar, Windows clock/date, original central values, test values, inheriting/custom comparison and restored originals.
- `K6.1_deck.mp4` — must show the staging address bar and Windows clock/date before PowerPoint, matching previews, actual Global/India slide numbers and their F5 views.

Same pictures as A2 and A7–A11; attach them to the MR of this task too. The three recordings may reuse those captures. Stop the dependent check if another person changes the central values during the reserved interval.

**If it is not as described:** mark NOT OK; save `K6.1_FAIL_stats.png` showing the disagreement or lost text; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### K6.2 (MR !476) - Showrunner can present without reaching protected settings

**Needs:** A18–A21; login: sole Showrunner on QA Test; login: Showrunner plus extended-LT on QA Test; login: LT with only the `/showrunner` page on QA Test; use the deck from A1, or generate new decks during A20.
**Do:**

1. Complete A18’s four-page check for each of the three logins.
2. Complete A19’s Settings and Billing check for each login.
3. Complete A20’s presentation-work check for each login.
4. Complete A21’s permitted sharing check.
5. Open each resulting extracted `main.pptx` in desktop PowerPoint.
6. Press **F5** to inspect its presentation slides.
7. Restore any assignments, grants, drafts or settings changed during these checks.

**You should see (OK):**

- All three permitted users can open Assignments, Roles, Profile Reviews and Showrunner and complete the allowed presentation work.
- Sole and mixed-designation Showrunner menus omit Settings/Profile and the BNI connection banner; record the page-only user’s navigation separately.
- Opening Settings leads to **“You do not have access to that page. Sign in with an account that does, or ask your chapter admin.”** Billing and account management remain unavailable.
- Permitted sharing works, and generated decks open in F5 without repair.

**Take this proof:**

- `K6.2_pages-and-restrictions.mp4` — must show the staging address bar, Windows clock/date, each role case, permitted pages and visible refusals.
- `K6.2_presentation-and-share.mp4` — must show the staging address bar, Windows clock/date, successful work and sharing; cover any readable PIN before saving.
- `K6.2_decks-and-restoration.mp4` — must show the staging address bar, Windows clock/date, actual PowerPoint slide numbers, F5 views and restored original settings/assignments.

Same pictures as A18–A21; attach them to the MR of this task too. These recordings may reuse those captures.

**If it is not as described:** mark NOT OK; save `K6.2_FAIL_access.png` with secrets covered, showing the failed permission or presentation check; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### S1.7 (MR !460) - QA Test has the expected chapter defaults

**Needs:** the 27-role list in Q6 (section 3); existing QA Test chapter and staging Super Admin session.
**Do:**

1. Open `https://staging.letsdoitsmartly.com/qa-test/roles`.
2. Do not create another chapter.
3. Compare the existing roles with the Q6 list.

**You should see (OK):**

- QA Test opens.
- Every expected default role is present with its expected name and settings.
- No unexpected duplicate default role appears.

**Take this proof:**

- `S1.7_defaults.mp4` — must show the staging address bar, Windows clock/date, QA Test’s roles and their comparison with the supplied expected list.

**If it is not as described:** mark NOT OK; save `S1.7_FAIL_defaults.png` showing the difference or missing prerequisite; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### S4.3 (MR !464) - Member image uploads reject SVG files visibly

**Needs:** the page and the four files described in Q7 (section 3): four synthetic files—SVG, SVG renamed `.jpg`, real JPEG and PNG—and original profile/settings pictures.
**Do:**

1. Open the Q7 page for a QA Test member.
2. Before you start, take a picture of the original profile and relevant settings.
3. Try uploading the synthetic SVG through that page’s image-upload control.
4. Try uploading the SVG renamed `.jpg` through the same control.
5. Upload the real JPEG through the same control.
6. Upload the real PNG through the same control.
7. Restore the original profile and any settings changed for the check.

**You should see (OK):**

- Both SVG attempts are visibly refused rather than becoming the member’s image.
- The expected refusal is **“SVG uploads are not supported for member photos or logos. Export the image as PNG or JPG and upload it again.”**
- The real JPEG and PNG show successful image previews.
- Original profile/settings are restored; email delivery remains disabled.

**Take this proof:**

- `S4.3_uploads.mp4` — must show the staging address bar, Windows clock/date, each selected filename and its visible refusal or successful preview; exclude private profile details.
- `S4.3_restored.png` — must show the staging address bar, Windows clock/date and restored original profile/settings, with secrets covered.

**If it is not as described:** mark NOT OK; save `S4.3_FAIL_upload.png` showing the actual message or missing prerequisite; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### S4.4 (MR !455) - A Showrunner-only login lands on the correct page

**Needs:** login: LT whose sole allowed page is stored as slashless `showrunner` on QA Test; original-grant picture if a temporary login setup is used.
**Do:**

1. Sign in with the supplied QA Test LT login.
2. Wait for the first page to finish opening.
3. Inspect the complete address bar.
4. Restore any temporary page grant changed for this check.

**You should see (OK):**

- The final address is `https://staging.letsdoitsmartly.com/qa-test/showrunner`.
- The Showrunner page opens for QA Test.
- The chapter name and page name have not been joined into one broken address.

**Take this proof:**

- `S4.4_landing.png` — must show the complete staging address bar, Windows clock/date and opened QA Test Showrunner page.
- `S4.4_restored.png` — if a grant changed, must show the staging address bar, Windows clock/date and restored original grant; exclude login details.

**If it is not as described:** mark NOT OK; save `S4.4_FAIL_landing.png` showing the final address and page; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### S5.5 (MR !455) - Super Admin returns to an active chapter

**Needs:** staging Super Admin session, original selected-chapter picture, and the missing reproducible retired-last-chapter setup and approved unknown-chapter address.
**Do:**

1. Before you start, take a picture of the original selected chapter.
2. Select QA Test in the chapter selector.
3. Click **Sign out**.
4. Sign in again.
5. Open `https://staging.letsdoitsmartly.com/test-kronos/traffic-lights`.
6. Open `https://staging.letsdoitsmartly.com/kronos1/members`.
7. Record the retired-last-chapter and unknown-chapter cases as BLOCKED until their supplied setup is available.
8. Restore the originally selected chapter.

**You should see (OK):**

- After signing in again, the selected chapter is still the active QA Test chapter.
- Both old staging links reach the corresponding pages for the active Kronos chapter.
- With the missing cases supplied, a retired last chapter is replaced by an active one and an unknown chapter offers chapter navigation.
- All addresses remain on staging; stop if any address reaches `bni.letsdoitsmartly.com`.

**Take this proof:**

- `S5.5_landing-and-links.mp4` — must show the staging address bar, Windows clock/date, selected chapter after login and both old-link destinations; exclude the login process.
- `S5.5_missing-cases.mp4` — only once supplied; must show the staging address bar, Windows clock/date, retired-last-chapter result and approved unknown-chapter result.
- `S5.5_restored.png` — must show the staging address bar, Windows clock/date and original selected chapter restored.

**If it is not as described:** mark NOT OK; save `S5.5_FAIL_chapter.png` showing the wrong destination or missing prerequisite; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

### S7.1 (MR !479) - Member lists separate active and recently removed people

**Needs:** one QA Test member you may switch (see Q4 in section 3).
**Do:**
1. Open `https://staging.letsdoitsmartly.com/qa-test/members`. In **Active Members**, find the member.
2. Set the member **Inactive** (Q4 steps).
3. Look at **Active Members** again.
4. Select **Recently Removed (30d)**.
5. Set the member back to **Active** and look at **Active Members** again.

**You should see (OK):** after step 2 the member is gone from Active Members and is listed in Recently Removed (30d); after step 5 the member is back in Active Members.

**Take this proof:** `S7.1_member-lists.mp4` showing the staging address bar, Windows clock/date and steps 1-5; keep phone numbers and emails out of view.

**If it is not as described:** mark NOT OK; save `S7.1_FAIL_members.png`; write one sentence.
Result: [ ] OK   [ ] NOT OK     Proof files: ______     Note (one sentence, only if NOT OK): ______

## Part C: no action needed

!472, K2.5, K3.6, S1.2, S1.6 (already proven or not applicable).

## Part D: do NOT test now

- **Closed or withdrawn:** !466 (closed, superseded); the old real-lock procedure for K4.3 and K4.4 is withdrawn (no Kronos scheduling change, no real fetch); the K4.4 synthetic lock needs Sasha's recorded approval.
- **Paused (Monday import and claim work):** S2.1, S2.2, S3.1, S5.1 (!457 is not accepted for this round); S4.1 (!459 is owner-only; the old database-port and rollback runbook must not be run); S7.2 (!480 reopened, review fixes outstanding); S7.3 (report list missing); S7.4 (join-date source decision missing).
- **Deferred:** K1.5 (conversion; the dry run is Part T only), K2.6, S1.4, S1.5, S2.3 to S2.7, S3.2 to S3.4, S4.2 (Zoho removal only when Sasha asks), S4.5, S5.2 to S5.4, S6.1 to S6.5 (S6.5 live payment checks are owner-only).
- **Never in this list:** MR 1b onward and Release 2; copy or tidy tool APPLY, UNDO or rollback; seed or cleanup jobs; destructive down.sql; server or VM changes; anything on production.

## Part E: when you are done

1. Count: OK ____ / NOT OK ____ / BLOCKED ____. Make sure every change on QA Test was restored, and tell Sasha that QA Test is back to its original state and free.
2. Send Sasha three things: the **NOT OK** list (ID, proof file, one sentence), the **BLOCKED** list (ID, what is missing), and the folder `proof-2026-10-19` as a zip. Sasha hotfixes only the NOT OK lines.
3. Attach the pictures to the right merge requests as `EVIDENCE <task>` notes (what was checked, which picture, where in the picture); a different agent then writes `VERIFIED <task>:`. Part T rows are done by the people it names.
4. Do not run any APPLY, UNDO or rollback command of the copy or tidy tools (dry run only). Do not touch production.

## Part T: technical checks (automatic proof; not for the manual tester)

Staging only: `https://staging.letsdoitsmartly.com`; use `qa-test`. Stop if any request targets `bni.letsdoitsmartly.com`. No APPLY, UNDO, rollback commands, tunnels or server changes. These are instructions, not executed results. Obtain the combined MR number and actual deployed `/api/health` SHA; `dea2127b` identifies the reviewed source, not a deployment. Bind evidence to deployed SHA, time, QA chapter ID, role and run/job ID; include artifact SHA-256 where applicable. Missing access means BLOCKED with the missing prerequisite recorded; a tested and wrong result means NOT OK. Reserve mutation intervals, preserve baselines and verify restoration; keep credentials, cookies, PINs and private JSON out of MR attachments.

Recipe references: **K51** = `C:/CodexWorkspaces/gogreen-ui-20261018/k51/.ui-evidence/MANUAL-PROOF.md`; **K62** = the corresponding `k62/.ui-evidence/MANUAL-PROOF.md`; **K61** = `C:/CodexWorkspaces/gogreen-k61-20261018/k61/.k61-evidence/MANUAL-PROOF.md`.

<table>
<thead><tr><th>ID</th><th>MR/task</th><th>What it proves</th><th>Who runs it</th><th>Exact how (command, F12 step, or place to read)</th><th>Evidence to save (file name)</th><th>Result OK / NOT OK</th></tr></thead>
<tbody>
<tr><td>T1</td><td>Combined MR; old A2</td><td>Deployed renderer has Noto Sans.</td><td>Authorized staging host operator.<br>Needs access: existing ppt-service container terminal.</td><td>Inside the deployed staging <code>ppt-service</code> container, run <code>fc-list | grep -i "noto sans"</code>. Save output and renderer identity; correlate with a fresh deck containing both stats slides. No installation or restart.</td><td><code>T1_fonts.txt</code>; <code>T1_renderer-deck-binding.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T2</td><td>Combined MR / K6.1 !478; old A13</td><td>Stats reads require presentation permission; central stats remain Super Admin-only.</td><td>Developer with prepared role sessions.<br>Needs access: DevTools; CA, authorized LT, Showrunner, SA, anonymous and revoked sessions.</td><td>GET <code>/api/chapters/QA_ID/slide-definitions/GLOBAL_SLIDE_ID?stats=true</code>, and the India equivalent. Authorized roles receive only the narrow stats/config/revision response; anonymous 401; revoked, cross-chapter and LT without presentation permission 403. GET/PATCH <code>/api/admin/central-stats</code>: anonymous 401; every non-SA role 403. Use only an invalid <code>{}</code> PATCH for denial probes; repeat with an old cookie after grant revocation. K61 steps 2–4.</td><td><code>T2_stats-permissions.json</code> containing role/method/path/status and sanitized response keys.</td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T3</td><td>Combined MR / K6.2; old A22, A24</td><td>Settings and scheduling are inaccessible to Showrunner/LT roles.</td><td>Developer.<br>Needs access: DevTools and K62 role sessions.</td><td>Repeat for designation-only Showrunner, Showrunner + extended-lt and LT granted only <code>/showrunner</code>. Open <code>https://staging.letsdoitsmartly.com/qa-test/settings</code> and its app-linked nested settings page: 307 to <code>/login?error=AccessDenied</code>. GET <code>/api/chapters/QA_ID/settings</code> and <code>/scheduling</code>: 403 for LT cases, 401 anonymously; CA/SA scheduling read 200. Probe settings PATCH with <code>{}</code> only as denied actors; expect 403, including revoked old-cookie access.</td><td><code>T3_settings-statuses.json</code>; <code>T3_settings-redirect.png</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T4</td><td>Combined MR / K6.2; old A22</td><td>Billing pages and commerce operations refuse Showrunner/LT access.</td><td>Developer.<br>Needs access: DevTools and role sessions.</td><td>Open <code>https://staging.letsdoitsmartly.com/qa-test/billing</code> and <code>https://staging.letsdoitsmartly.com/account/renew</code>; retain actual redirect chains, without calling NextAuth rejection an assumed 401/403. POST <code>{}</code> to <code>/api/chapters/QA_ID/renew</code> and <code>/purchase-quote</code>: denied LT/Showrunner/revoked actors 403; anonymous 401. No valid commerce data or payment.</td><td><code>T4_billing-statuses.json</code>; <code>T4_billing-redirects.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T5</td><td>Combined MR / K6.2; old A24</td><td>Account routes reject unauthorized actors before validation or writes.</td><td>Developer.<br>Needs access: DevTools, Showrunner/revoked sessions and synthetic QA target ID.</td><td>GET/POST <code>/api/chapters/QA_ID/lt-users</code>; GET/PATCH/DELETE its <code>/USER_ID</code> route; POST <code>/USER_ID/reset-password</code>. Showrunner/revoked requests must return 403; anonymous 401. Use invalid bodies only. Stop mutation probes on any unexpected status; 400 is NOT OK. Copy the K62 probe below, replacing only CHAPTER_ID:
<pre><code>const response = await fetch('/api/chapters/CHAPTER_ID/lt-users', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
});
console.log({ method: 'POST', surface: 'lt-users', status: response.status });</code></pre>
</td><td><code>T5_lt-users-statuses.json</code>; never save account bodies.</td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T6</td><td>Combined MR / K6.2; old A24</td><td>BNI operations remain protected and do no work for denied actors.</td><td>Developer.<br>Needs access: DevTools and role sessions.</td><td>Under <code>/api/chapters/QA_ID</code>, GET <code>/bni-credentials</code>, <code>/bni-credentials/status</code>, <code>/bni-schedule</code>, <code>/bni-fetch/status</code>, <code>/bni-fetch/history</code>; POST <code>{}</code> to <code>/bni-fetch/commands</code> and <code>/bni-fetch</code>. Showrunner/wrong-role/revoked old-cookie requests 403; anonymous 401. Stop on unexpected mutation status. Do not supply BNI credentials or trigger a valid fetch.</td><td><code>T6_bni-statuses.json</code>, method/path/status only.</td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T7</td><td>Combined MR / K6.2; old A22</td><td>Chapter GET retains safe presentation metadata without sensitive fields.</td><td>Developer.<br>Needs access: DevTools and prepared role sessions.</td><td>GET <code>/api/chapters/QA_ID</code> as all three Showrunner cases, plain LT and LT with revoked presentation permission/inactive or unlinked member. An otherwise active account retaining chapter access may receive metadata 200: identity, layout, meetingDay, timezone and slipCutoffTimeOfDay; no users/counts, raw settings/PIN, billing or credentials. Inactive account 403; anonymous 401. Do not treat presentation-grant revocation alone as requiring metadata 403.</td><td><code>T7_chapter-response-keys.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T8</td><td>Combined MR / K6.2; old A25</td><td>Narrow scoreboard sharing does not expose the full settings record.</td><td>Developer after owner’s LT PIN-sharing decision.<br>Needs access: DevTools; Traffic Lights LT and denied sessions.</td><td>GET <code>/api/chapters/QA_ID/public-scoreboard-share</code>: entitled LT 200 with only <code>data.chapterName/publicPath/publicPin</code>; actual header <code>Cache-Control: private, no-store</code>. No configured PIN means null. Anonymous 401; no chapter access or Traffic Lights capability/module 403. Recheck full chapter GET omits PIN. Use existing QA settings; redact the PIN.</td><td><code>T8_share-redacted.json</code>; <code>T8_share-headers.txt</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T9</td><td>Combined MR; old A19</td><td>Incomplete initial reads or interrupted refresh cannot enable unsafe layout editing/saving.</td><td>Developer.<br>Needs access: DevTools and QA mutation interval.</td><td>At <code>https://staging.letsdoitsmartly.com/qa-test/slide-manager</code>, disable browser cache, throttle reads and cold-load. Editing must wait for metadata plus layout revision. Then save a reversible order change while blocking only the subsequent GET refresh—not the layout POST—to <code>/api/chapters/QA_ID/slide-definitions/layout</code> or its metadata request. Confirm draft retained, Save disabled and Reload offered. Unblock, click Reload, verify committed list, restore baseline and read back. Code: <code>src/hooks/useSlideLayoutSave.ts</code>.</td><td><code>T9_cold-load-refresh.mp4</code>; <code>T9_layout-requests.json</code>; <code>T9_restored.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T10</td><td>Combined MR / K5.1; old A28</td><td>Brief connectivity loss and resume retain the real job.</td><td>Developer.<br>Needs access: DevTools and reserved QA generation interval.</td><td>For Slide Manager, Header, Meeting Build and both PPT Builder modes, start a real RUNNING job. F12 Network → Offline for exactly 20 seconds, then Online. Expect “Reconnecting...” without false failure; navigate away/back and refresh once, reopening Header when applicable. Same job/date/elapsed time; Builder mode restored; no new generation POST. Capture both themes.</td><td><code>T10_offline-resume_&lt;flow&gt;_&lt;theme&gt;.mp4</code>; <code>T10_job-requests.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T11</td><td>Combined MR / K5.1; old A30 — SIMULATED when overridden</td><td>Long-run card appears without fabricated percentages.</td><td>Developer.<br>Needs access: DevTools and a real QA job.</td><td>Repeat all five flows/both themes. Observe actual RUNNING beyond 325 seconds, or label SIMULATED and Local Override only <code>startedAt</code> to current UTC minus 326 seconds in that job’s GET response. Expect “Taking Longer Than Usual”, elapsed above 5:25 and no percentage. Save original JSON; remove override. Distinguish actual waiting from simulated elapsed time.</td><td><code>T11_&lt;REAL-or-SIMULATED&gt;_&lt;flow&gt;_&lt;theme&gt;.png</code>; <code>T11_response-binding.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T12</td><td>Combined MR / K5.1; old A29</td><td>An actual failed job and retry behave correctly.</td><td>Developer with coordinator lease.<br>Needs access: DevTools; QA slide configuration and generation access.</td><td>K51 “Force failure on QA Test”: preserve enabled slides and draft revision; disable slides through authorized UI, attempt generation in each flow, retain actual admission/status, then restore and verify baseline. Only server FAILED with RENDER_FAILED proves this failure case. Validation rejection or empty-deck success leaves failure NOT SHOWN. On an actual failure, Try Again must admit a new job for the same chapter/date/flow.</td><td><code>T12_real-failure_&lt;flow&gt;.json</code>; <code>T12_retry_&lt;flow&gt;.mp4</code>; <code>T12_restored.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T13</td><td>Combined MR / K5.1; old A29–A30 — SIMULATED</td><td>Forced-failure UI hides raw diagnostics and offers retry.</td><td>Developer.<br>Needs access: DevTools Local Overrides and a real QA job.</td><td>Save original job JSON. Override only its GET response: <code>status:"FAILED"</code>, <code>phase:"failed"</code>, valid current ISO <code>completedAt</code>; filename/artifactSize/etag/expiresAt/slidesCount null; slideKeys []; error <code>{code:"RENDER_FAILED",message:"synthetic failure",diagnosticId:"11111111-1111-4111-8111-111111111111"}</code>. Capture “We Couldn't Finish Your Deck” and safe reference in all flows/both themes. Remove override BEFORE Try Again; save actual admission/deduplicated flag and original eventual result. Deduplication is possible; this cannot prove real failure or a new server job.</td><td><code>T13_SIMULATED_&lt;flow&gt;_&lt;theme&gt;.png</code>; <code>T13_retry-admissions.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T14</td><td>Combined MR / K5.1; old A30 — SIMULATED HTTP 429</td><td>Retry-After controls the retry button.</td><td>Developer.<br>Needs access: DevTools Console and exact QA job status URL.</td><td>Use the unchanged K51 fetch-interception snippet below; fill the exact QA status path from Network. Repeat all flows/both themes. Expect “Three decks are already waiting. Try again in 7 seconds (button enables itself).” Try Again disabled before seven seconds, then enabled. Restore fetch BEFORE retry and retain actual admission. This does not prove queue saturation.
<pre><code>const k51SavedFetch = window.fetch;
const k51StatusPath = '/api/ppt/jobs/&lt;jobId&gt;?chapterId=&lt;qaTestId&gt;';
const k51HttpStatus = 429; // repeat with 502, 503, 504 as needed
window.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input.url ?? String(input), location.origin);
  if (url.pathname + url.search === k51StatusPath &amp;&amp; (!init?.method || init.method === 'GET')) {
    return new Response('{"error":"SIMULATED K51 HTTP failure"}', {
      status: k51HttpStatus,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '7' },
    });
  }
  return k51SavedFetch.call(window, input, init);
};
// After the screenshot/recording, BEFORE retrying:
// window.fetch = k51SavedFetch;</code></pre>
</td><td><code>T14_SIMULATED_429_&lt;flow&gt;_&lt;theme&gt;.mp4</code>; <code>T14_retry-admissions.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T15</td><td>Combined MR / K5.1; old A30 — SIMULATED HTTP 502</td><td>Transient gateway errors reconnect before exhausting recovery.</td><td>Developer.<br>Needs access: DevTools Console.</td><td>Use T14’s exact snippet with status 502; use a fresh page/Console context to avoid const redeclaration. Initially “Reconnecting...” without alert; after 13 consecutive failed polls expect “We Couldn't Finish Your Deck” / “The deck service is temporarily unavailable. Try Again in a minute.” Repeat all flows/both themes. Restore fetch before retry; retain actual response.</td><td><code>T15_SIMULATED_502_&lt;flow&gt;_&lt;theme&gt;.mp4</code>; <code>T15_retry-admissions.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T16</td><td>Combined MR / K5.1; old A30 — SIMULATED HTTP 503</td><td>503 uses the same bounded recovery and safe failure copy.</td><td>Developer.<br>Needs access: DevTools Console.</td><td>Repeat T15 with T14’s snippet set to 503, in a fresh page context; capture brief reconnect and failure after 13 consecutive failed polls across all flows/both themes. Restore fetch before retry. No backend-outage claim.</td><td><code>T16_SIMULATED_503_&lt;flow&gt;_&lt;theme&gt;.mp4</code>; <code>T16_retry-admissions.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T17</td><td>Combined MR / K5.1; old A30 — SIMULATED HTTP 504</td><td>504 uses the same bounded recovery and safe failure copy.</td><td>Developer.<br>Needs access: DevTools Console.</td><td>Repeat T15 with T14’s snippet set to 504, in a fresh page context; capture brief reconnect and failure after 13 consecutive failed polls across all flows/both themes. Restore fetch before retry. No backend-outage claim.</td><td><code>T17_SIMULATED_504_&lt;flow&gt;_&lt;theme&gt;.mp4</code>; <code>T17_retry-admissions.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T18</td><td>Combined MR; old A31</td><td>Both tools attest the actual staging database identity.</td><td>Authorized database operator/developer.<br>Needs access: PowerShell, approved Node 24/Python, reviewed checkout and existing secure staging DB route.</td><td>Dry run only; no APPLY, no tunnel. Reserve a separate no-edit/no-generation interval for each dry run. Set <code>$chapterSlug</code> to verified <code>qa-test</code>, <code>$expectedDbHost</code> to independently verified staging hostname and <code>$proofDirectory</code> to an existing private directory; securely supply credentials to the process. Run the identity section first and review before continuing to T19/T20. Unchanged old-list block:
<pre><code># A31: identity only; record each safe summary before proceeding.
node --experimental-strip-types scripts/ppt/convert-clones-to-linked.ts --identity
node --experimental-strip-types scripts/ppt/tidy-saved-decks.ts --identity
$expectedDbIdentity = Read-Host "Paste dbIdentity recorded ON STAGING"

# A32: copy report only.
node --experimental-strip-types scripts/ppt/convert-clones-to-linked.ts --chapter $chapterSlug --expect-host $expectedDbHost --expect-db-identity $expectedDbIdentity --dry-run --output "$proofDirectory/k15-report.json"

# A33: tidy report only, in its separate interval.
node --experimental-strip-types scripts/ppt/tidy-saved-decks.ts --chapter $chapterSlug --expect-host $expectedDbHost --expect-db-identity $expectedDbIdentity --dry-run</code></pre>
</td><td><code>T18_identity-redacted.txt</code>, including unavailable identity fields and runtime/source identity.</td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T19</td><td>Combined MR; old A32</td><td>Copy conversion candidates satisfy conservative eligibility without database writes.</td><td>Same authorized operator.<br>Needs access: T18 access and fresh private report path.</td><td>After identity agreement, run only A32 from T18. Review every pair/group: identical eligible non-stats pairs only; leadership report-only; differing/ambiguous layouts and protected stats, including numeric-suffix keys, excluded. Use a fresh <code>k15-report.json</code>; keep private JSON local and attach only a redacted summary.</td><td>Private <code>k15-report.json</code>; shareable <code>T19_copy-summary.txt</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T20</td><td>Combined MR; old A33</td><td>Tidy proposes ordering only and preserves membership/configuration.</td><td>Same authorized operator.<br>Needs access: T18 access and separate chapter interval.</td><td>Run only A33 from T18. Review every deck ID, before/after order, counts and planHash. Membership, disabled IDs and archived/removed positions remain; stats untouched. Tool dry run creates no database writes, backup or output file; save its console transcript separately.</td><td><code>T20_tidy-console.txt</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T21</td><td>Combined MR / K6.1 !478; old A12</td><td>Stats archive and restore each commit matching history.</td><td>QA driver plus database reader.<br>Needs access: QA mutation lease, DevTools and database read-only role.</td><td>Coordinate with the manual archive/restore check. Read <code>public."StatsChangeHistory"</code> for the exact QA chapter/slide before and after each operation. Retain operationRef, before/after revisions, snapshot hashes and archive-state changes. One matching history row per successful operation; restored config exact. Never delete history.</td><td><code>T21_archive-restore-history.json</code>; <code>T21_restoration-readback.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T22</td><td>Combined MR / K6.1 !478; old A9</td><td>A rejected stats conflict creates no history.</td><td>QA driver plus database reader.<br>Needs access: two authorized sessions, exclusive interval and database read-only role.</td><td>Load the same revision in two sessions; save distinct edits sequentially. Repeat centrally and in chapter stats. Retain first success and second <code>409 STATS_VERSION_CONFLICT</code>, preserved losing draft and scoped history readouts before/after: exactly one success row, none for rejected save. Restore through the current revision; distinguish restoration’s own history row.</td><td><code>T22_conflict-responses.json</code>; <code>T22_history-readouts.json</code>; <code>T22_restored.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T23</td><td>Combined MR / K6.1 !478; old A10</td><td>Central edits and exact restoration have committed history.</td><td>SA QA driver plus database reader.<br>Needs access: exclusive global interval, DevTools and database read-only role.</td><td>At <code>https://staging.letsdoitsmartly.com/admin/central-stats</code>, bind original Global/India strings/order/revision; coordinate reversible changes and inheriting/override deck proof. Read central-scope <code>StatsChangeHistory</code> rows and committed revisions after changes and restoration. Restore with the NEW CURRENT expected revision. Unexpected intervening revision stops dependent proof; no overwrite.</td><td><code>T23_central-history.json</code>; <code>T23_baseline-restored.json</code>; <code>T23_deck-bindings.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T24</td><td>K6.1 !478 + combined MR</td><td>Census classifies every stored stats root/copy/card without changing data.</td><td>Authorized developer/database reader.<br>Needs access: secure read-only PostgreSQL profile, Node and reviewed K61 evidence scripts.</td><td>K61 section 8 and “Before-merge census commands”: run <code>psql -X -q -v ON_ERROR_STOP=1 --file=.k61-evidence/CENSUS.sql</code>; privately export with <code>psql -X -qAt -v ON_ERROR_STOP=1 --file=.k61-evidence/census-export.sql</code> to <code>PRIVATE_EXPORT.json</code>; run <code>node .k61-evidence/census-resolve.cjs PRIVATE_EXPORT.json PRIVATE_FIT_INPUT.json</code> to <code>census-classification.json</code>. Use the prescribed repeatable read-only transaction; retain raw projection hashes before parsing. Collect available pre-merge evidence and repeat after migration. Missing pre-!478 evidence is CANNOT TELL. Exit 1 records exceptions, never permission to repair.</td><td><code>T24_census-console.txt</code>; <code>census-classification.json</code>; private <code>PRIVATE_EXPORT.json</code> and <code>PRIVATE_FIT_INPUT.json</code>.</td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T25</td><td>K6.1 !478 + combined MR</td><td>Every resolved configuration fits its actual layout/theme and preserves strings.</td><td>Authorized renderer operator/developer.<br>Needs access: matching ppt-service image, private census inputs and authorized generation contexts.</td><td>Following K61 census steps 4–6, bind exact per-chapter renderer contexts/revisions, including disabled/archived layouts and CENTRAL’s reserved QA context; materialize assets read-only. Inside the matching image run <code>python /work/.k61-evidence/census-fit.py PRIVATE_FIT_INPUT.json PRIVATE_CONTEXTS.json</code>. Retain exit/hash/output. Missing context is NOT_RUN_CONTEXT_REQUIRED. Record all malformed/copy/oversize/fit exceptions with owner, repair and generation/save consequence; any card stats require K6.1b follow-up. No bulk rewrite.</td><td><code>T25_census-fit.txt</code>; <code>T25_exceptions.json</code>; private <code>PRIVATE_CONTEXTS.json</code>.</td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T26</td><td>K6.1 !478 + combined MR</td><td>Actual runtime privileges support—or defeat—history protection.</td><td>Authorized host/database operator; Sasha decides disposition.<br>Needs access: app/worker runtime identity receipts and PostgreSQL role/ownership catalogs.</td><td>Read <code>C:/CodexWorkspaces/gogreen-k61-20261018/k61/.k61-evidence/OWNER-RUNTIME-ROLE.md</code>. Inspect actual app/worker login identities, inherited/assumable roles, superuser/BYPASSRLS, schema/table ownership, trigger-disable capability and migration identity. Link existing effective-role atomic-save/history/refusal receipts; read-only catalog inspection alone does not prove enforcement. Owner decision remains OPEN: separate runtime/migration ownership, or record <code>append-only under the runtime role: NOT PROVEN</code> plus the defeating privilege. No grants or host changes here.</td><td><code>T26_runtime-role-redacted.json</code>; <code>T26_owner-disposition.md</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T27</td><td>K6.1 !478 + combined MR</td><td>Migration receipts match the deployed code and compatible readers.</td><td>Release coordinator/database reader.<br>Needs access: GitLab deployment logs, database read-only migration records and image identities.</td><td>Read existing deployment/migration receipts and <code>_prisma_migrations</code> for <code>20261017120000_k6_1_central_stats</code> and <code>20261020000100_k6_1_stats_revision</code>; compare checksums with reviewed migration.sql files and record completion/rollback state. Bind compatible app/worker/renderer versions. Check required down.sql documentation; never execute it or apply migrations for this check. Missing receipt or runtime-role disposition stays unproven.</td><td><code>T27_migration-receipts.json</code>; <code>T27_reader-image-bindings.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T28</td><td>K4.1 !464, !471</td><td>Public R&amp;T PIN is checked server-side and its session cookie is protected.</td><td>Developer.<br>Needs access: DevTools, current private QA public link/PIN.</td><td>In clean sessions inspect POST <code>/api/public/TOKEN/verify-pin</code>: wrong PIN 401, correct PIN 200. F12 Network/Application: cookie HttpOnly, Secure, SameSite=Lax; redact its value. With no valid cookie, GET <code>/api/public/TOKEN/rnt/status</code>, POST <code>/rnt/upload</code> and GET an existing <code>/rnt/download/ID</code> must return 401. Use the app-supplied QA token; do not publish it.</td><td><code>T28_cookie-flags-redacted.png</code>; <code>T28_rnt-unauthenticated.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T29</td><td>K4.3 !464</td><td>R&amp;T lock enforcement, upload validation, swap response and durable log agree.</td><td>Developer plus database reader.<br>Needs access: DevTools, valid QA PIN session, read-only upload-log access and existing approved synthetic-lock receipt.</td><td>Before lock, GET <code>/api/public/TOKEN/rnt/status</code> and POST <code>/rnt/upload</code>: retain opening time and upload 409. Only after an already approved synthetic run, inspect fresh PPTX upload 200, meetingDate/lockedAt/swapped/notFound/unchanged/duplicates/slidesSkipped/downloadId; correlate <code>RntUploadLog</code> and download 200/hash. PDF renamed .pptx must return 400 after lock. Link locked-number receipts to manual three-member F5 proof. Without approved lock evidence, post-lock criteria stay NOT SHOWN; do not run a lock/APPLY command.</td><td><code>T29_rnt-responses-redacted.json</code>; <code>T29_upload-log-redacted.json</code>; <code>T29_download-binding.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T30</td><td>S1.1 !450</td><td>CI cancellation/deployment behavior has actual pipeline evidence.</td><td>Release coordinator or developer.<br>Needs access: GitLab pipeline/deploy logs and owner screenshot.</td><td>Read existing MR and next pipeline lists and deploy-next logs. Evidence must cover obsolete MR cancellation, completed deployments and three timeout-free next pipelines; retain URLs, IDs, commit SHAs, job results and printed <code>STAGING_SHA</code>. Match the applicable current deployment to staging health. No pushes, merges or new pipelines for this check.</td><td><code>T30_pipeline-matrix.md</code>; <code>T30_deploy-logs.txt</code>; <code>T30_owner-pipelines.png</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T31</td><td>S1.3 !450</td><td>Shared proof-tool offline gate works on Khushi’s Windows PC.</td><td>Khushi in developer role.<br>Needs access: PowerShell, Python/Node dependencies and reviewed checkout.</td><td>From the reviewed checkout run <code>python -I scripts/acceptance/run_gate.py</code>; retain output and exit code. Exit 0 proves the offline gate only. Separately link actual repo-tool staging generation/read/native-render receipts bound to deployed SHA/run/hash. Never target production to demonstrate a guard.</td><td><code>T31_run-gate.txt</code>; <code>T31_windows-result.png</code>; <code>T31_live-receipt-links.md</code></td><td>☐ OK / ☐ NOT OK</td></tr>
<tr><td>T32</td><td>S4.3 !464</td><td>Upload handling rejects SVG content, including disguised SVG.</td><td>Developer.<br>Needs access: DevTools, authorized synthetic QA member upload and configuration lease.</td><td>Identify the exact app request in Network; preserve QA upload/profile settings. Through that SAME member-photo/logo surface upload SVG, SVG renamed .jpg, real JPEG and real PNG. Expect 400,400,200,200 respectively; save response bodies and file MIME/hash. Verified handlers include <code>/api/profile/upload</code> and <code>/api/public/TOKEN/upload</code>; record which was actually exercised. Keep email delivery disabled and restore any temporary OTP/settings change. Missing usable surface/access is NOT OK.</td><td><code>T32_upload-responses-redacted.json</code>; <code>T32_fixture-hashes.txt</code>; <code>T32_settings-restored.json</code></td><td>☐ OK / ☐ NOT OK</td></tr>
</tbody>
</table>

**Who needs what**

- **Server/container terminal:** T1, T25–T27 need an authorized operator. Khushi’s staging Super Admin login does not establish host access.
- **Database read-only role:** T18–T27 and T29 need an approved secure connection and appropriate read permissions; actual runtime-role enforcement also needs operator-supplied receipts.
- **DevTools:** T2–T17, T21–T23, T28–T29 and T32 are developer work Khushi can perform with the required private role sessions and reserved QA intervals.
- **PowerShell:** T18–T20 and T31 need the reviewed checkout, approved runtimes/dependencies and private evidence storage; database tools additionally require the existing staging route.
- **GitLab:** T27 and T30 need pipeline and deploy-log access.
- **Owner/coordinator inputs:** runtime-role disposition, LT PIN-sharing decision, missing role logins, mutation leases, existing approved synthetic-lock receipt and pipeline spot-check evidence. These are not supplied by Super Admin access alone.
