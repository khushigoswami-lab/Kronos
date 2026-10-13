# Pathway K: Khushi with Antigravity: slides and PPT (Wed 14 Oct to Thu 15 Oct 22:00 IST)

For: Khushi, running Antigravity agents. Read `docs/plans/2026-10-14-shared-rules-wed-fri.md` first: merge windows, migrations, the two proofs, labels and reviews apply to every task below.

**Scope:** everything that changes what the deck or the Slide Manager shows, plus the public R&T page.
**Not yours:** imports, worker, security outside the PIN, members, billing, CI (pathway S, owner with Codex). If a task needs a file that pathway S owns, ask in the MR and wait.

---

## 1. How to run Antigravity for this pathway

**Setup (Wed, before the first task, about 30 min):**
1. `git fetch gitlab && git checkout next && git pull`.
2. One git worktree per lane: `git worktree add .worktrees/k1 -b k1-work gitlab/next` (same for k2–k5). Each Antigravity agent works in **one** worktree only.
3. In Agent Manager, open one agent per lane (K1–K5), at most **4 running at once** (the CI runner takes about 4 jobs; more agents only queue).
4. Give each agent: this file's section for its lane, the shared rules file, and `CLAUDE.md`. Tell it: "Do one task at a time, in order. Stop after each task and show me the diff, the gate output and the proof plan."

**Your role (orchestrator):**
- You review each agent's plan before it codes, and its diff before it pushes.
- You run or check the pre-commit gate: `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run build`, plus `docker compose run --rm ppt-service pytest` when `ppt-service/` changed.
- You push the branch, open the MR with the task ID and labels, ask a second agent to review it, and merge in a merge window.
- You do the manual proof on **Windows** (PowerPoint F5 for decks).

**Agents must never:** push to `next` or `main`, merge, run manual CI jobs, touch production, delete staging data outside the `Test` chapter, or claim a PASS without the proof files.

**Lessons from last week (do not repeat):** LibreOffice screenshots were presented as PowerPoint; "works" was claimed without files; a large MR was self-merged 20 minutes after opening without review. Every claim needs a file or a link.

---

## 2. Order and timing

| When | K1 Slide Manager | K2 Slide drawing | K3 Who is on slides | K4 Public R&T page | K5 Loader |
|---|---|---|---|---|---|
| Wed after meeting – 14:00 | K1.1 | K2.1 | K3.1 | K4.1 | (wait) |
| Wed 14:00 – 18:00 | K1.1 proof, K1.2 | K2.2, K2.3 | K3.2, K3.3 | K4.2 | K5.1 start |
| Wed 18:00 – 22:00 | K1.3 | K2.4, K2.5 | K3.4, K3.5 | K4.3 | K5.1 |
| Thu 09:00 – 14:00 | K1.4 | K2.6, K2.7 | buffer | K4.3 proof | K5.1 proof |
| Thu 14:00 – 22:00 | K1.5 | buffer | buffer | K4.4 end-to-end | buffer |
| **FRIDAY** | K6.1, K6.2 (large) | | | | |

If a lane falls behind, cut in this order: K2.6, K2.5, K2.4, K1.5, K3.4. Never cut K1.1, K1.2, K3.1, K4.1–K4.4.

---

## 3. Lane K1: Slide Manager and deck order

### K1.1 Fix C: the deck follows the Slide Manager order, and slide numbers update
- **Source:** owner request 12 Oct (moves do not save in one go; numbers do not change), `artifacts/ppt-tuesday-20261013/inputs/slide-manager-test.md` section 5 "Fix C". Fix A and B are already on `next`.
- **What:** generation uses the live Slide Manager order (`SlideDefinition.displayOrder`) unless the user explicitly picks a saved deck. The "Slide N" numbers show as out of date after any move, until the next generation. Section order renumbers slides.
- **Files:** `src/app/api/ppt/auto-generate/route.ts` (~492–512: stop applying the default saved deck when `sequenceId` is omitted), `GenerateDeckPanel.tsx` (~90–94: preselect "Current slide order"), `resolveSlideRangeDisplay.ts:59` (wrong tooltip), slide-definitions GET (add `numberingStale`), `section-flatten.ts`, `group-slides-by-section.ts`, `slide-sections/route.ts` (~180–192).
- **Before coding:** on staging, record the differences between the default saved deck and the Slide Manager order (7 slides on 12 Oct). Write them in the MR. The owner decides whether staging's default deck should be updated to match.
- **Success criteria:**
  - SC1: with no saved deck chosen, the generated deck's slide order equals the Slide Manager order, slide by slide.
  - SC2: choosing a saved deck explicitly still generates that saved order.
  - SC3: after a move and Save, the numbers show "Out of date, generate to refresh". After the next generation they match the deck.
  - SC4: moving a whole section renumbers its slides.
  - SC5: a move survives a page reload (Fix A behaviour unchanged).
- **Auto proof:** unit tests for the route and helpers. Playwright on staging (model: `artifacts/ppt-tuesday-20261013/inputs/sm-scripts/`): move one slide down, Save, reload, generate, then `pptx_facts.py` comparing the deck's title order with `GET slide-definitions`. Restore the original order at the end.
- **Manual proof:** on Windows, move slide X below slide Y, Save, generate, open in PowerPoint: X is after Y, and the number shown in the Slide Manager matches PowerPoint's slide number. Screen recording of the move.
- **Size:** M (6–10 h). **Depends:** none.

### K1.2 Header "Download PPT" works for every role that can see it
- **Source:** staging proof 13 Oct (`CLAUDE-LANE-STATUS.md`, "Defects found"): `PptDownloadHeaderButton` shows the button to every LT_MEMBER, but `POST /api/ppt/auto-generate` (`authorizePptChapterAction`) returns 403 for an LT member without designations. The user sees "You do not have access to this PPT job."
- **What:** one rule for both. The button is shown exactly to the users the server lets generate. Recommendation: server rule stays, button follows it (a shared helper used by both).
- **Success criteria:**
  - SC1: LT member without generate rights: no button.
  - SC2: Chapter Admin and Showrunner: button shows and generation works.
  - SC3: a unit test proves the button rule and the server rule come from the same helper.
- **Auto proof:** tests. Playwright with the three staging test accounts (CA, LT, SR), screenshots of the header for each.
- **Manual proof:** Khushi logs in as an LT member and as a Chapter Admin: screenshots.
- **Size:** S (2–3 h).

### K1.3 Slide Manager shows the linked role for custom slides
- **Source:** K03; open MR !373 (stale, does not merge).
- **What:** custom slides linked to a role show that role, not "no role linked". Redo it small on top of current `next`, then close !373.
- **Success criteria:**
  - SC1: a custom slide linked to a role shows the role name in the Slide Manager and in slide health.
  - SC2: an unlinked custom slide still shows "no role linked".
  - SC3: no change to the generated deck.
- **Auto proof:** tests and a Playwright screenshot. **Manual proof:** screenshot on staging.
- **Size:** S (2–3 h).

### K1.4 Slide copies: delete all copies with Undo
- **Source:** K04 rest (Track B "K04-UI"). Copies follow their original. Deleting an original with copies is refused (HAS_COPIES). There is no "delete all copies" and no Undo.
- **What:** on an original with copies, "Delete this slide and its N copies" with a confirm dialog naming them. An Undo restores all of them for 30 days (hide and archive, never hard-delete, per the 8 Oct decision).
- **Success criteria:**
  - SC1: delete-all hides the original and its copies from the Slide Manager and the deck.
  - SC2: Undo brings back all of them with their order and settings.
  - SC3: nothing is hard-deleted (database rows stay, marked archived).
  - SC4: the existing 409 rules still hold for single deletes.
- **Auto proof:** API tests and a Playwright run on the staging `Test` chapter. **Manual proof:** screen recording on the `Test` chapter.
- **Size:** M (4–6 h). Touches a migration only if no archived flag exists. Check first and follow shared rules section 4.

### K1.5 Convert existing copies on staging to linked copies
- **Source:** K04 conversion (ledger P32). Production is later and not in scope.
- **What:** run the existing tool `scripts/ppt/convert-clones-to-linked.ts` on **staging** Kronos: dry run, review, apply, undo test, apply again.
- **Success criteria:**
  - SC1: dry-run report lists every pair, and only identical pairs are converted.
  - SC2: after apply, editing an original changes its copies in the next deck.
  - SC3: undo restores the pre-conversion state exactly (row compare).
- **Auto proof:** the tool's JSON receipts and a deck read by `pptx_facts.py` before and after. **Manual proof:** edit the President Announcement original on staging, generate, check all copies in PowerPoint.
- **Size:** S–M (3 h).

---

## 4. Lane K2: slide drawing and media (`ppt-service/`)

### K2.1 Text is never silently cut
- **Source:** N05 (gap spec 6.6). Silent limits: Speaker Rotation keeps only 4 slots (`templates_misc.py` ~357–367), stats keep `[:4]` (`templates_content.py` ~432).
- **What:** an all-template guard test, and no silent drops. More than 4 Speaker Rotation dates or stats produce a second slide, or shrink to fit (choose one, write it in the MR), never a drop.
- **Success criteria:**
  - SC1: guard test renders every template with long values. No text box overflows its shape and no text is cut.
  - SC2: 6 Speaker Rotation dates all appear.
  - SC3: 6 stats all appear.
  - SC4: title case is kept.
- **Auto proof:** pytest guard. Staging deck with 6 dates, PNGs from `render_slides.py`. **Manual proof:** PowerPoint screenshots of the Speaker Rotation and stats slides.
- **Size:** M (4–6 h).

### K2.2 Embedded presentations upload and launch
- **Source:** K02 (gap spec 6.5).
- **What:** uploads keep a `.pptx` extension, there is no silent dead "Start Presentation" button, and the ZIP contract is tested.
- **Success criteria:**
  - SC1: a slide with an uploaded .pptx launches it in slideshow from the extracted ZIP.
  - SC2: a slide with nothing uploaded shows a clear "No presentation uploaded" and a deck warning, not a dead button.
  - SC3: a `test_external_pptx_zip_contract.py` test exists and passes.
- **Auto proof:** pytest, staging ZIP listing. **Manual proof:** click "Start Presentation" in PowerPoint on Windows (screen recording).
- **Size:** M (3–5 h).

### K2.3 Birthday slide passes the photo crop
- **Source:** L06. `birthdays.mjs` drops `photo_crop_x/y/zoom`.
- **Success criteria:** SC1: a birthday member with a crop set appears cropped the same way as on the Weekly slide. SC2: test fixture added.
- **Auto proof:** unit test plus a staging deck with a test birthday on the `Test` chapter. **Manual proof:** screenshot.
- **Size:** S (1–2 h).

### K2.4 Photo-made product video uses the slide background colour
- **Source:** M04.
- **What:** the padding colour of photo-made intro videos follows the layout/theme background. Bump the intro media cache version.
- **Success criteria:**
  - SC1: no black or white bars that differ from the slide background.
  - SC2: the render time increase is measured and written in the MR.
- **Auto proof:** pytest and a frame grab. **Manual proof:** PowerPoint slideshow screenshot.
- **Size:** M (3–4 h). **Cut first if late.**

### K2.5 Media guard tests (videos, posters, LT20 keep-out)
- **Source:** J07, J11 (fixture `lt20_keepout.json` missing), N07-N08, SA-GUARD.
- **Success criteria:**
  - SC1: tests prove videos sit clear of header and footer for all video layouts.
  - SC2: a Weekly video without a readable poster falls back to a still image.
  - SC3: the keep-out fixture exists and is used.
- **Auto proof:** pytest only (test-only MR). **Manual proof:** none needed beyond the review.
- **Size:** M (3–4 h).

### K2.6 Deck size and speed: measure only
- **Source:** FB-7 (163–315 MB, about 45 s to 3.5 min).
- **What:** measure, do not change the output. Timings per stage from the ppt-service log on staging for 3 generations, and the size by media type in the ZIP.
- **Success criteria:** SC1: a short report in the MR: top 5 contributors to size and to time, plus 2–3 options with expected gains.
- **Auto proof:** the script and its output. **Size:** S (2 h). **Cut first if late.**

### K2.7 Skipped-slide warnings name the report cutoff
- **Source:** N01.
- **Success criteria:**
  - SC1: when a slide is skipped, the warning in the generate panel names the slide and the report cutoff date.
  - SC2: a renderer exception on one slide skips that slide and the rest of the deck is built (proved with a fixture).
- **Auto proof:** pytest and API test. **Manual proof:** screenshot of the warning on staging (force it with a slide missing media on the `Test` chapter).
- **Size:** S–M (2–4 h).

---

## 5. Lane K3: who appears on the slides (`rules-based.ts`, designation code, Assignments)

### K3.1 Assignments: a departed role holder no longer blocks the page (MR !404)
- **Source:** K07, MR !404 (Draft, head `541e14aa`, Codex's fallback was reverted on 13 Oct).
- **What:** rebase !404 on `next`, finish it, and add its tests S1–S3 from `docs/plans/2026-10-12-hotfix-final-plan.md` section 5.
- **Success criteria:**
  - SC1: with a role held by an inactive member, the Assignments page loads and saves other roles.
  - SC2: the inactive holder is shown as "Inactive in BNI" and can be removed or replaced.
  - SC3: no error "Every assignment member must belong…" for unrelated saves.
- **Auto proof:** tests and Playwright on the staging `Test` chapter (make a test member inactive, assign, save). **Manual proof:** screen recording.
- **Size:** M (4–6 h).

### K3.2 Role, sponsor slides and slide numbering use ACTIVE members only
- **Source:** FB-2.
- **Files:** `src/lib/ppt/generators/designation-core.mjs`, `src/lib/ppt/slide-numbering.ts`.
- **Success criteria:**
  - SC1: an inactive role holder never appears on a role slide or a sponsor slide.
  - SC2: slide numbering skips them consistently with the generator.
- **Auto proof:** tests and a staging `Test` chapter deck read by `pptx_facts.py`. **Manual proof:** PowerPoint screenshot.
- **Size:** S–M (2–4 h). **Depends:** K3.1.

### K3.3 Club slides: active members only, names only, A→Z
- **Source:** FP-H-C, owner decision 12 Oct ("photos as now, no company names, sorted A→Z"). The V1 deck still showed company names on Silver Club.
- **Success criteria:**
  - SC1: departed members never appear on Silver/Gold/Vilfredo/Double Diamond/Four Diamonds/Green Smiley.
  - SC2: each club slide is sorted A→Z by the displayed name.
  - SC3: photos plus names only, no company line.
- **Auto proof:** tests and a staging deck read by `pptx_facts.py` (order and absence of company text). **Manual proof:** PowerPoint screenshots of all club slides.
- **Size:** S (2–3 h).

### K3.4 Champions pages balanced for role slides
- **Source:** FB-1 part (the !406 follow-up).
- **Success criteria:** SC1: designation/role slides with several people split evenly (4 = 2+2, 7 = 4+3, 8 = 4+4) with the same photo size, as Champions already does.
- **Auto proof:** tests with 1–8 people. **Manual proof:** screenshots.
- **Size:** S–M (2–3 h).

### K3.5 Tenure: final look and R&T check
- **Source:** reconciliation 13 Oct. `next` has Khushi's !423 (fixed-position "N Years In BNI"). The approved mock-up was !420 (centred between timer and footer, `claude-lane/E2/mockup/A-centred-closeups.png`).
- **What:** generate a staging deck and compare !423 with the mock-up on 5 Weekly and 5 R&T slides (1, 5, 10 years, and someone under 1 year). The owner picks. Close the MR not chosen. Make sure R&T shows tenure too.
- **Success criteria:**
  - SC1: tenure on Weekly **and** R&T member slides, none for under 1 year.
  - SC2: it never overlaps the timer or the footer artwork (PNG check).
  - SC3: the owner's choice is written in the MR.
- **Auto proof:** `pptx_facts.py` (shape bounds versus timer and footer) and PNGs. **Manual proof:** PowerPoint screenshots.
- **Size:** S (1–2 h).

---

## 6. Lane K4: public R&T page (spec: `docs/plans/2026-10-09-ppt-gap-specs.md` section 6.13)

Owner decisions: anyone with the chapter PIN may use it. The uploaded file is the app's own deck with edits. Admins can still see the PIN (store encrypted, not hashed). Exact member names only.

### K4.1 PIN checked on the server (B11, all public pages)
- **What:** `verify-pin` compares with `crypto.timingSafeEqual`. Limit 5 wrong tries per IP and token per 10 minutes. On success, set a signed httpOnly SameSite=Lax cookie per chapter for 12 hours. A helper `requirePublicPin()` protects **every** public data route, not only the new ones. Store the PIN encrypted at rest with the app secret, so the Traffic Lights page can still show it.
- **Files:** `src/app/api/public/[token]/verify-pin/route.ts`, new `src/lib/public-pin.ts`, `src/app/public/[token]/layout.tsx`, the public data routes, chapter settings read and write.
- **Success criteria:**
  - SC1: wrong PIN gives 401. The sixth wrong try in 10 minutes gives 429.
  - SC2: right PIN sets the cookie, and data routes work.
  - SC3: no data route returns member data without the cookie (test every public route).
  - SC4: a tampered cookie is refused.
  - SC5: admins still see the PIN in Traffic Lights.
  - SC6: existing public pages still work for members with the PIN.
- **Auto proof:** route tests and a Playwright run on staging (wrong ×6, right, data visible, cookie removed, data refused). **Manual proof:** Khushi tries the public page on staging from a phone and a PC.
- **Size:** M (4–6 h). **The coordinator Claude session reviews this MR before merge (security).**

### K4.2 Swap engine
- **What:** `ppt-service/rnt_swap.py` and `POST /rnt-swap`. It takes a deck plus `{exactName: {oneToOnes, referrals, ceus}}` and replaces only the three numbers on each R&T member slide, keeping fonts. It returns `swapped`, `notFound`, `unchanged`, `duplicates`, `slidesSkipped`.
- **Test file:** a staging-generated deck. Its R&T slides have the same structure as V1: three stat boxes "1-2-1s", "Referrals", "CEUs".
- **Success criteria:**
  - SC1: numbers change on matched slides only.
  - SC2: a misspelled name is listed in `notFound` and not changed.
  - SC3: a name appearing twice goes to `duplicates` and is not changed.
  - SC4: fonts, sizes and positions are unchanged (shape-by-shape compare).
  - SC5: the timer video and tenure stay intact.
- **Auto proof:** pytest `test_rnt_swap.py` on a real generated deck. **Manual proof:** open the swapped deck in PowerPoint and check 3 members against the input numbers.
- **Size:** M (4–5 h).

### K4.3 Page, upload, download, log
- **What:**
  - `src/app/public/[token]/rnt/page.tsx`: after the PIN, opens only after the effective R&T lock for the next meeting (`rt-lock.ts` `findEffectiveRtLock`); before that it says when it opens.
  - `POST …/rnt/upload`: PIN helper, 100 MB cap, real .pptx check, numbers from the **locked** report (same lookup as the deck's cutoff), calls `/rnt-swap`, keeps the result 24 h, writes a log row.
  - `GET …/rnt/download/[id]`.
  - Migration: one table `RntUploadLog` (shared rules section 4).
- **Success criteria:**
  - SC1: before the lock, the page shows the opening time and refuses uploads (409).
  - SC2: after the lock, upload returns swapped/missed lists and a Download button.
  - SC3: a PDF renamed to .pptx is refused with a clear message.
  - SC4: each upload writes a log row (time, IP, file name, counts).
  - SC5: the downloaded deck has the locked numbers.
  - SC6: the results screen shows the meeting date and the lock time.
- **Auto proof:** route tests and Playwright on staging. **Manual proof:** Khushi uploads a staging deck as a PIN holder, downloads, and checks 3 members in PowerPoint.
- **Size:** M (5–7 h). **Depends:** K4.1, K4.2.

### K4.4 End-to-end on staging with a copied lock
- **What:** with a copied lock row for a test meeting on staging, the whole flow: PIN, upload a staging-generated deck edited by hand, download, check.
- **Success criteria:**
  - SC1: the full flow works for 2 different decks.
  - SC2: the misses list matches deliberate misspellings.
  - SC3: the timers, photos and tenure in the downloaded deck are untouched (PowerPoint F5).
- **Auto proof:** a Playwright script with recording. **Manual proof:** screen recording on Windows.
- **Size:** S (2 h).

---

## 7. Lane K5: generation loader Level 1

### K5.1 Real progress for deck generation on all four screens
- **Source:** `docs/plans/2026-10-12-ppt-generation-loader-spec.md` sections 3 and 4.2 (L0 is already on `next`).
- **What:** one shared loader component and hook used by Slide Manager, Showrunner, the header dialog and PPT Builder. It shows plain stages (Queued, Building slides, Packaging, Ready), elapsed time, and the failure state with Try Again, as in spec 3.2. No fake percentages.
- **Success criteria:**
  - SC1: all four screens use the same component.
  - SC2: each state from spec 3.2 appears with the exact copy.
  - SC3: a network blip does not show a false error.
  - SC4: leaving the page and coming back shows the running job.
  - SC5: light and dark contrast pass (spec 3.4).
  - SC6: the existing tests that mock the progress object are updated, not deleted.
- **Auto proof:** tests and Playwright screenshots of every state on staging (force failure on the `Test` chapter). **Manual proof:** Khushi generates once from each of the four screens.
- **Size:** M (7–10 h).

---

## 8. FRIDAY (large, start Fri; not due Thursday)

### K6.1 Central Global/India stats with chapter override (N03)
- One shared set entered by Super Admin, with an optional per-chapter override. The stats slides read it. Needs a migration. The entry screen design is UX and out of scope: use a plain form.
- **Success criteria:**
  - SC1: Super Admin edits once, and all chapters' decks show it.
  - SC2: a chapter override wins for that chapter only.
  - SC3: today's hand-edited values are migrated as overrides, so nothing changes until removed.

### K6.2 Showrunner = Chapter Admin for presentation work (C02/C03)
- Owner decision (13 Oct): all presentation work; not settings, users, billing or BNI login. The owner creates a Showrunner login for Kronos, and it is used for the role tests.
- **Success criteria:**
  - SC1: the Showrunner can do every presentation action a Chapter Admin can.
  - SC2: the Showrunner still cannot open settings, users, billing or the BNI login.
  - SC3: role tests for both.

---

## 9. Daily wrap-up (Khushi, 21:45 Wed and Thu)
Comment on a pinned MR or send the owner: the tasks DONE with evidence links, tasks merged but not proven, blocked tasks and why, and the plan for the next morning.
