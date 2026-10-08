# W6 Weekly deck prep
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-153648-council-ux-w6-deck-prep-638a, tie-break Power User). Covers tasks: N01, N02, N03, N04, N08, N09, M09, M10, F01. Code read at gitlab/next 5d8a794a.

## 1. Users, roles, device
- Generate and edit slides: SUPER_ADMIN, CHAPTER_ADMIN, and LT members with a Showrunner grant (`src/lib/authorization/chapter-action.ts`). The Showrunner page shows for Showrunner and President designations (`src/constants/routes.ts`). A President without the grant cannot generate (not verified live). `/ppt-builder` is super-admin only.
- M10 users: not decided (see questions).
- Device: laptop; output is a ZIP opened in PowerPoint.

## 2. Jobs
A showrunner wants a correct deck the evening before or morning of the meeting, including last-minute number changes, so that nothing is fixed by hand in PowerPoint. They want to know the deck is sound before downloading, and to download once. The R&T presenter wants the locked numbers dropped into their own PPT.

## 3. Today's path (straight line)
1. Open `/{chapterSlug}/slide-manager` or `/{chapterSlug}/showrunner` (HOP from wherever the user was).
2. Last-minute stats: Slide Manager, section "Stats & Education", slide "Global Stats - Last 12 Months" (or India, Average Value of a Seat, Ahmedabad). Click the pencil (`SlideContentPanel.tsx`). Edit Value and Label rows (max 5, `StatListField.tsx`). Save is immediate, separate from the page's "unsaved changes" bar.
3. Optional: preview one slide (`SlidePreviewPanel.tsx`).
4. "Check deck": scan the status pills on slide rows (`SlideHealthPill.tsx`). The summary banner is super-admin only. Stats slides are never flagged, even when empty (`slide-health.mjs`).
5. Generate strip (`GenerateDeckPanel.tsx`): meeting date (default `nextWednesday(today)`), "Saved deck" (only if some exist), "Theme" (only if others exist).
6. Click "Auto Generate PPT". A popup opens at once with Slips Audit status and a progress bar.
7. Wait. The browser polls the job (`usePptGenerationJob.ts`) and downloads the ZIP by itself when ready.
8. The popup also offers "Download PPT (ZIP)" and the page shows "Download ZIP". Another click gives a second copy.
9. Unzip, open the PPTX and `presentations/`, check by eye.
10. Mistake found: back to step 2 and regenerate everything.

Showrunner variant: the "Meeting Build" box has "Start build" and "Generate deck". They generate with no deck or theme choice and mark the build Ready, then Reviewed. The same page also has the full Generate strip: two generate buttons that behave differently. "Review presentation" links to `/slide-manager` (HOP).

Count: 10 steps, 1-2 page hops, about 6 decisions (stats, date, deck, theme, which button, re-run).

## 4. Reduction questions per step
All entries are PROPOSAL.

| Step | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | Second home page | Showrunner | - | - |
| 2 | - | Last meeting's values | - | Shared Global/India source |
| 3 | If edit shows preview | - | - | - |
| 4 | Manual scan | - | - | Checks before generate |
| 5 | - | Chapter's next meeting day | Pickers under "Options" | - |
| 6 | Popup before job | - | - | - |
| 7 | - | - | - | - |
| 8 | Duplicate downloads | One download | - | - |
| 9 | Part (checks) | - | - | - |
| 10 | - | - | - | Partial rerun |

## 5. Unhappy paths
- First run: a new chapter has no stats (`defaults: []`). Stats slides render a title only, with no warning (`build_stats_slide`).
- Zero results: no Slips Audit shows "Not Fetched"; generation goes ahead.
- Errors (N01): any exception in a slide builder aborts the whole deck (`slide_templates.py` has no try/except around builders; it also raises when a linked layout is missing). The user sees only "Presentation generation failed." (`ppt_jobs/manager.py`). The only plain warning is the champions page cap. Missing PPTX files are skipped; other bad values are not isolated.
- No permission: API 403, shown as a toast.
- Slow: phases shown; a closed tab can resume. No time estimate.
- Locked data (F01): once an effective R&T lock exists the deck uses its completion time as cutoff (`cutoff.ts`). The user is not told. The popup always says "Slide Manager has compiled the presentation with this Slips Audit data".

## 6. Known defects affecting this flow
- N01: generic failure, no per-slide isolation. Cause seen in code; no live repro.
- N02: three download paths (hook auto-download, "Download ZIP" link, popup button). On Showrunner two hook instances can each auto-download. Hypothesis, not verified live.
- N03: Global/India stats have no source and no icon control. The renderer draws an icon only if `icon` is set (`templates_content.py`); the editor has no icon field, so rows entered in the UI show no icons. Code review, not verified live.
- N04: possible today in 6 steps; nothing reminds the user.
- N08: video embedding exists (`_add_slot_movie`); this is a live test.
- M09: the red object is not identified (execution plan B05). Candidates: the "Weekly Presentation" title slide or the "Did We Skip Anyone" subtitle; not verified.
- F01: lock logic is in code (worker RT_LOCK job, `rt-lock-guard.ts`, `cutoff.ts`). No evidence yet. No lock status in Settings or the generate strip (F02).
- M10: no upload or swap code exists. Reusable: chapter PIN (`settings.publicPin`), `/api/public/[token]/verify-pin`, `findEffectiveRtLock`. Caution: the PIN gate hides content in the browser only (`PublicPinGate.tsx`), the PIN is plain text, and there is no rate limit. A new page must check the PIN on the server.
- Code review, not verified live: the date default is a fixed Wednesday and, on a Wednesday, skips to next week, which changes the lock lookup.

Saved deck versus current order: a saved deck (`PptSequence`) is a frozen list and order, made by "Save current order". The UI cannot update it. Slides not in it are left out. "Current slide order" is the live order of all enabled slides. Reordering in Slide Manager does not change a saved deck, so a chapter with a default deck can reorder and see nothing change.

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. Showrunner is the weekly home. There is one Generate and one Download.
1. Open Showrunner. Readiness checks run by themselves. Passing checks collapse; only exceptions show, each with a direct fix link: seating published, R&T report available (with its cutoff), stats missing or invalid, slides with problems, missing media, Slips Audit fetched or not. The meeting date the build will use is shown beside Generate, not under Options.
2. Only if something is flagged: fix it in place, with no hop. Global and India stats are entered centrally and carried forward; a chapter edits only its exceptions. The editor shows the actual values and a source hint, validates fields, shows Saved or Failed, and offers Undo. Generate uses completed edits only.
3. Press "Generate deck" once. It uses the live Slide Manager order and the chapter theme. There is no Saved deck, no "Start build" and no manual Ready or Reviewed step; build status follows from the job. On a Wednesday morning the date is today's meeting.
4. Progress is kept on the server. Leaving and returning restores the same job and its result, and a repeat press does not start a second job. A bad slide is left out and the build carries on. A plain warning stays beside the result and names each omitted slide, the reason, what it changes, the slide count and the actual report cutoff. There is no placeholder slide and no approval step.
5. Press "Download" once on the persistent result. There is no automatic download. The result is labelled with the meeting date and generation time, and says the ZIP contains the PPTX. An earlier successful result stays available until a newer one succeeds.

M10 (public flow): open the R&T link and enter the chapter PIN, which the server checks. Before a usable locked report exists the page says "Opens [day, date, time zone]"; afterwards it says "Numbers ready", with the frozen cutoff. Anyone with the PIN chooses "Upload your PPT". The app validates the file and swaps 1-2-1s, Referrals and CEUs by exact member name only. It then shows the counts swapped, the names left unchanged and any field-level failures, with one "Download PPT". There is no confirmation step and no guessing. The original is kept, and the page says uploads are logged.

Target for an unchanged week: 3 app actions (open, Generate, Download), 2 clicks after arrival, 0 hops, 0 configuration decisions. Today: 10 steps, 1-2 hops, about 6 decisions. Unzipping, opening PowerPoint and editing are counted separately and are not yet measured.

```mermaid
flowchart TD
  A["Open Showrunner: weekly home"] --> B["Automatic readiness checks"]
  B --> C{"Any exception?"}
  C -->|"Yes"| D["Fix in place from the exception link"]
  D --> B
  C -->|"No"| E["Generate deck: meeting date shown"]
  E --> F["Progress is kept: return any time"]
  F --> G["Result with omitted-slide list and report cutoff"]
  G --> H["Download once"]
  G --> I["Fix the source and Generate again: earlier result kept"]
  J["Open public R&T page"] --> K["Enter chapter PIN: checked on the server"]
  K --> L{"Locked report available?"}
  L -->|"No"| M["Opens day, date, time zone"]
  L -->|"Yes"| N["Upload your PPT: file validated"]
  N --> O["Exact-name swap of 1-2-1s, Referrals, CEUs"]
  O --> P["Counts, unchanged names, field-level misses"]
  P --> Q["Download PPT"]
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. Who uses the M10 link: the R&T presenter, any member, or only the Showrunner? (M10) Default: anyone with the PIN.
2. Match the uploaded deck by exact member name on each R&T slide? If a name does not match, swap the rest and list it? (M10) Default: yes to both.
3. Reuse the chapter PIN or use a separate R&T PIN? (M10) Default: reuse.
4. Global and India stats: can the platform owner enter them once for all chapters? (N03, N04) Default: yes, with chapter override.
5. A bad slide: leave it out, or put a blank slide with its name? (N01) Default: leave out, with a warning.
6. Which generate button stays on Showrunner? (N02) Default: one, and build status follows from it.
7. Rename "Saved deck" and "Current slide order"? (Q8: no script yet.) Default: "Saved deck" and "All enabled slides".

## 9. UX-council brief (ready to paste)
Users: Showrunner (LT member), Chapter Admin, Super Admin; for M10 an R&T presenter or member with a PIN.
Job: Produce a correct final deck before the meeting, with last-minute number edits, and download it once. R&T presenters get their own PPT with locked numbers.
Device: laptop; output ZIP opened in PowerPoint.
Proposed steps: 1. Open Showrunner and read the checklist. 2. Fix stats in place. 3. Press Generate (defaults hidden). 4. Watch progress and read plain warnings. 5. Download once. M10: link, PIN, locked or ready, Upload your PPT, Download PPT.
Constraints: The 21:30 IST fetch the evening before always locks that meeting's R&T data; later fetches never change it (F01). The public link is PIN-protected, uploads are logged, it opens after the lock, uses the locked report, and swaps only 1-2-1s, Referrals and CEUs (Q7). Never truncate text. Exact-match names. No manual approval gates. One bad slide must not stop the deck (N01).
Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-153648-council-ux-w6-deck-prep-638a`. Tie-break persona: Power User. All 5 critics answered and the judge completed.

### Target counts
- Today: 10 stages, 1-2 hops, about 6 decisions. Exact clicks were not recorded; the pencil and Generate are 2 known clicks after arrival.
- Draft: 5 stages, 0 hops, about 1 decision, 2 known app clicks plus editing.
- Approved target for an unchanged week: 3 app actions (open, Generate, Download), 2 clicks after arrival, 0 hops, 0 configuration decisions. Unzipping, opening PowerPoint and exception work are counted separately and must be measured before a total is claimed.
- Not adopted: a two-step "Open / Download ready deck" target. Build triggering and last-minute edits are not settled, so the measurable Generate and Download target stays.

### Top 5 changes
1. One Generate action that shows its meeting date, uses the live Slide Manager order and defaults to the chapter theme. Remove Saved deck, Start build and manual Ready and Reviewed. Make Showrunner the weekly landing page. (Impact high, effort low.)
2. One explicit Download on a persistent result. No automatic or duplicate download. Restore the existing job and result on return, prevent double submission, and label results by meeting date and generation time. (High, medium.)
3. Automatic readiness checks that collapse when passing and show exceptions with direct fixes. After generation, a persistent text list of omitted slides, reasons, consequences, slide counts and the actual report cutoff. Bad slides are omitted with no approval gate. (High, high.)
4. Global and India stats supplied centrally with a persistent chapter override. Carry forward local values, show real values and source hints, validate, give Undo and a clear Saved or Failed state. (Medium, medium.)
5. Anyone with the chapter PIN can use the public R&T page once a usable locked report exists. Exact-name swap of 1-2-1s, Referrals and CEUs, with results shown before one Download PPT. (Medium, high.)

### Where the critics disagreed, and how it was resolved
- Bad slides: Distracted User and Error Magnet wanted a placeholder slide. Accessibility Auditor questioned showing placeholders to the room. Power User wanted the slide omitted. Resolved for omission, with a prominent, accessible warning and exact fix links. The dissent stands: an omitted slide can go unnoticed if the warning is missed, which is why the warning must persist right before Download.
- Acknowledging warnings and matching: Distracted User wanted warnings acknowledged and wanted dropdown or confirmation matching for public discrepancies. Power User wanted automatic exact matches, a consolidated exception list and no approval gate. Resolved for Power User and the fixed constraints: no required acknowledgement, no manual matching gate, no fuzzy matching.
- Unchanged stats: First-Timer would flag stats unchanged since the last meeting. Distracted User wanted a verified checklist checkpoint. Power User wanted values kept until changed, with no extra confirmation. Resolved for Power User: flag missing, invalid or failed-save values only; unchanged values are not stale by themselves.
- Click target: Distracted User proposed a two-step Open / Download-ready-deck target. Power User kept Generate and Download and separated clicks from stages and file handling. Resolved for Power User: 2 app clicks after arrival, with opening, extraction, PowerPoint and exception work counted separately.
- Background persistence: Distracted User said it is missing. Power User and Error Magnet said returning already resumes. Resolved on the supplied evidence: make the existing resumption visible and verify recovery. It is not treated as absent.
- Meeting-date rollover: Distracted User specified a noon rollover; First-Timer said after the meeting; Error Magnet put the locked report's meeting first. Resolved for Power User's rule: Wednesday morning selects today's meeting and shows it. No noon cutoff is assumed, and an older report must not silently choose the wrong meeting.
- Regeneration: First-Timer wanted the new file to replace the old one. Error Magnet wanted the old version kept until the new one succeeds. Resolved: keep the earlier successful result available and label the new one by meeting and generation time.

### Owner decisions, 8 Oct 2026 (binding)
- Accepted all council recommendations: one Generate and one persistent Download (no automatic download); Showrunner is the weekly home; the deck uses the live Slide Manager order; saved decks are removed (first check staging whether any chapter has a saved deck set as default); a bad slide is left out with a plain warning (no placeholder); automatic readiness checks; Global and India stats are entered centrally with a chapter override; a public R&T page for anyone with the chapter PIN (checked on the server) with an exact-name swap of 1-2-1s, Referrals and CEUs and a list of misses.
- The Wednesday-morning date default bug moves into Phase 1 as a bug fix.

### Answers to the open questions in section 8
1. Who uses the M10 link: ANSWERED. Anyone with the chapter PIN.
2. Exact member name match, swap the rest and list the misses: ANSWERED. Yes to both.
3. Reuse the chapter PIN: ANSWERED. Reuse it; the server checks it. B11 must land first. Remembered PIN access and tokenized reminder links are deferred until credential lifetime and revocation are defined.
4. Global and India stats entered once centrally: ANSWERED. Yes, with a persistent chapter override.
5. A bad slide: ANSWERED. Leave it out with a plain warning; no placeholder.
6. Which generate button stays: ANSWERED. One Generate and one persistent Download; build status follows from the job.
7. Rename "Saved deck" and "Current slide order": ANSWERED as moot. Saved decks are removed, so only the live Slide Manager order remains.

Still open or to do:
- Before removing saved decks, check staging for any chapter with a saved deck set as default.
- The exact time on Wednesday morning when the default moves on to next week is not defined (set it in the Phase 1 bug fix).
- Measure real click totals, including editing, extraction and PowerPoint, on the same task.
- Deferred: automatic Average Value of a Seat (the formula and source data are not established), a direct PPTX instead of a ZIP, desktop notifications, and accessibility of the output PPTX (alt text, reading order).
- Verify the existing job resumption, and the claim that stats slides are not flagged when empty, on staging.

## 11. Unhappy paths added by the council
- First run: missing chapter stats, photos, theme or earlier build. Separate usable defaults, optional omissions and data that needs correction.
- Which meeting: Wednesday morning, a different meeting chosen on purpose, a cancelled meeting or a holiday. Show which meeting and which report the build will use.
- Data availability: before 21:30, a failed scheduled fetch, no locked report, zero report rows, or a Slips Audit "Not Fetched". Say what data exists and the result's cutoff. Never open the public page only because the scheduled time passed. Submissions after the lock do not change the frozen numbers, and the page says so.
- Stats edits: save pending, invalid, failed or denied when Generate is pressed; accidental clearing, blank labels, overlong text, a sixth row. Keep recoverable edits and show field errors. A pending or failed save must never quietly produce an older deck.
- Slow or interrupted generation: a stall, failed polling, lost connection, laptop sleep, a closed tab, returning from another browser or device. Restore the right job and say its state.
- Access: session expiry, a role handover or a 403 before or during editing or generation. Keep context and show how to get access back.
- Duplicates and races: repeated Generate clicks, two users or tabs, source edits during a build. Say which inputs each result contains; no competing submissions.
- Failures in the build: several bad slides, missing media, every slide failing, or the whole job failing. Report omissions and give a clear zero-content or failure result with recovery.
- Download problems: blocked, interrupted, corrupt or empty ZIP; a missing file; a PPTX PowerPoint cannot open. Recover the existing result without regenerating.
- After download: a mistake found, or a failed regeneration. Keep the successful result and give a direct path to fix the source and regenerate.
- Public page access: before availability, a wrong or changed PIN, repeated failures, expired links. Messages stay on screen, are tied to the field, and give timing where it applies.
- Public upload: a PDF, wrong meeting or chapter, corrupt, password-protected, oversized or unsupported PPTX, missing target slides, renamed placeholders. Say the specific correction.
- Public matching: partial matches, none, duplicate exact names, missing target fields, a long miss list. Report what changed and what stayed untouched; never guess. An interrupted upload or swap, a repeat after an unclear timeout, or concurrent uploads must keep the original and not create conflicting outputs or duplicate logs.
- Access needs: keyboard and screen-reader use through editing, file choice, progress and completion; many warnings; keyboard-only reordering; named controls, lasting messages, predictable focus. The main flow works at 200-400% zoom, in forced colours and with reduced motion, and progress is understandable without colour.
