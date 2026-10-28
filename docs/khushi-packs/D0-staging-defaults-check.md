# Pack D0: staging check of the default setup (look only, no code)

Target: see 00-INDEX.md.

## Why
Before we change the default setup for new chapters, we need to see what staging has today: which role-defaults
version is live, what a new-style chapter (QA Test) got, whether a new chapter has layouts, and what a deck looks like
for a chapter with no role holders. You have Super Admin on staging, so this is a short look-only check. Layout
availability (C3 step 4) and the empty-holder deck (C5) are reported BLOCKED, because looking would write data.

## Rules
- Staging only: `https://staging.letsdoitsmartly.com`. Never production.
- Look only. Do not create, delete, save, publish or reorder anything. If a screen asks you to save, close it.
- Capture the staging address bar and relevant evidence; exclude clocks and dates.

## How to report
Open a GitLab **issue** in `tds/kronos` titled `D0 staging defaults check` with the label `status::ready-to-merge`.
Put one heading per check (C1-C5), paste the screenshots under it, and write the numbers asked for. That's all; there
is no branch and no MR for this pack. Then start the next READY pack.

## The checks (C1-C5)

Do not create or delete anything. Look only. Capture the staging address bar and relevant evidence; exclude clocks and dates.

C1. What defaults will a new chapter get?
1. Log in. In the left menu choose Admin (or open `https://staging.letsdoitsmartly.com/admin/global-settings`).
2. Scroll to the card titled "Role defaults for future chapters".
3. Write down: the "Version N" badge, and the line "X roles, Y enabled, Z slide links", and the line "Initial source: Kronos" or "Source: Published platform defaults".
PROOF: screenshot of that card. Record version, source and all three counts. Frozen V1 has 67/67/52; counts alone cannot identify a version or prove the approved 27 names. Unconfigured means NOT CONFIGURED.
Optional: type "test" in "Search default roles"; if roles such as testnewrole, test-designation, assign-test appear with a tick, they will be copied to new chapters.

Continue only if the owner has already confirmed QA Test contains slide definitions. Otherwise mark C2–C4 BLOCKED without opening these pages.

C2. What does an existing new-style chapter look like (QA Test)?
1. Open `https://staging.letsdoitsmartly.com/qa-test/assignments`. Click the "Manage" tab.
2. Count the roles listed. Compare with the 27 names in `KHUSHI-STAGING-CHECKLIST.md` line 72.
PROOF: Include the approved 27-name list; capture overlapping screenshots covering every role. Report missing, duplicate and extra names; 34 alone proves nothing.

C3. Which slide controls are visible (slide order, on/off and layout per slide)?
Inspect visible controls only. Do not reserve, drag, toggle individual slides, select layouts, save or publish. Only "Show disabled" changes the view.
1. Open `https://staging.letsdoitsmartly.com/qa-test/slide-manager`.
2. Confirm Slide Manager, Meeting Slides and Add Slide. Save Changes and Discard appear only after edits; do not trigger them.
3. Record the "active" count. The starter baseline is 78; QA Test may differ.
4. Do not open the layout picker or Layouts page. Report BLOCKED: opening the picker can create layouts; layout availability is unverified. (If layout availability is ever confirmed later, an empty layout list means "no managed layouts for this chapter", not blank slides: a slide with no layout renders on the base Kronos theme with the BNI header and footer, `ppt-service/theme.py:517-521`.)
PROOF: screenshot of the slide list.

C4. Is there any export or print of assignments?
1. On the Assignments page look for any button named Export, Print, Download or CSV.
PROOF: screenshot of the top of the page. For C4 report only "No export control visible".

C5: BLOCKED under LOOK-ONLY. Do not generate a deck. Empty-holder deck behaviour remains unverified.
