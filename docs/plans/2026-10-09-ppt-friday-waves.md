# PPT must-haves: Friday waves (9 Oct 2026)

> **Start here for today.** This is the working sheet for the Friday build. The detail behind every task (files, tests, code facts) is in [2026-10-09-ppt-task-triage.md](2026-10-09-ppt-task-triage.md), sections B and C ("Saturday set v3").
> **Who:** Khushi builds with Antigravity agent lanes and does the manual verification after every merge. Sasha releases to production.
> **Start:** Khushi 10:00 IST, Fri 9 Oct.

## 1. How the day works

1. **Each lane starts with "check before building".** Before changing code, the agent reads the task here and in the triage plan, checks the current code on `next`, and writes down what it will change, which files, and how it will prove it. Khushi reads it and corrects the lane if it misread what the task must achieve (section 3).
2. **The lane builds with tests first**, opens an MR to `next`, and attaches its evidence: test output, and for slide changes a generated deck plus screenshots.
3. **Merge one MR at a time:** rebase on current `next`, pipeline green on that exact commit, merge, wait for the staging deploy (a `next` pipeline takes about 12 minutes; a full merge cycle about 17). If `next` goes red, revert that merge before anything else merges.
4. **Manual verification right after each merge is deployed** (staging.letsdoitsmartly.com): test as a real user, and open the deck in **real PowerPoint**. Record PASS or FAIL in the tracking issue (section 5). A FAIL goes back to the lane as a fix MR.
5. **A task is PASS only with all three:** (a) the lane's tests and evidence, (b) the staging check, (c) the PowerPoint check.
6. **Sasha releases** by fast-forwarding `main` to a green `next` commit. Production deploys on its own.

## 2. Lanes

Suggested split into six lanes. Each lane owns its files. A few files are needed by two lanes (`auto-generate/route.ts`, `full_generation.py`, `slide_templates.py`, the Slide Manager panel files, `schema.prisma`); the triage plan section C lists who owns each, and the merge order below settles them.

| Lane | Tasks, in order | Must-have |
|---|---|---|
| **L1 Data safety** | G50 roster guard → I02 hand-added member + W5-A auto-seating → F02 fetch ramp → F07 MR 1 sponsor import scoring | deadline items + deck data |
| **L2 Pipeline and date** | CI-PYTEST → N09 Wednesday date → N02 one download | deadline items |
| **L3 Slide copies** | K04-EARLY: exact copies + conversion report | 1 |
| **L4 Photo text and photos** | J06-LITE under-photo fields (+ Showrunner permission) → L01.2/L01.3 photo size audit and fixes | 2, 4 |
| **L5 Skip safely** | rebase !374 → N01 skip a failing slide + visible warning on every path (one bundle) | reliability |
| **L6 Champions and stats** | L08 even champions → N04-LITE last-minute stats → F10 Green Smiley | 3, 5 + deck data |

## 2a. Timeline (IST, targets)

| Time | What |
|---|---|
| 10:00–10:30 | Read this sheet; start all six lanes on "check before building" |
| 10:30–12:00 | G50, CI-PYTEST, N09 merged and verified |
| by 13:00 | I02 + W5-A merged and verified |
| 13:30 | **Release R1** (Sasha): G50, I02 + W5-A, N09, CI-PYTEST |
| by 14:30 | F02 merged and verified on staging; Sasha checks Deepak is flagged in production |
| 15:00 | **Release R1b** (Sasha): F02 |
| 13:30–18:30 | Must-haves merged one at a time, each verified right after its deploy. **Merge order for the whole day:** G50 → CI-PYTEST → N09 → I02+W5-A (R1) → L08 → F02 → N04 (R1b) → N01 → F10 → J06 fields → F07 → K04 copies → N02 → L01 photo audit |
| 19:00 | **Freeze:** one `next` commit recorded in the issue; nothing else merges tonight unless it fixes a FAIL |
| 19:00–21:00 | Full-deck walkthrough in PowerPoint on the frozen commit |
| Sat 10 Oct | Users check slides and software on staging; fixes the same day |
| Fri about 21:30 | **Release R2** (Sasha): everything on the frozen commit, **if every item is PASS** |
| Sat 10 Oct, by 14:00 latest | If anything was not PASS on Friday: fix, verify, then release R2. **No later than 14:00 Saturday** |
| Saturday | Users check slides and software (production if R2 went out Friday, otherwise staging) |

## 3. Every task: what it achieves and how it is checked

### Wave 1: safety and deadline items (staging 10:30–13:00; release R1 13:30)

| # | Task | What it achieves | (a) Lane evidence | (b)+(c) Manual checks after merge |
|---|---|---|---|---|
| 1 | **G50** roster guard (L1) | A half-empty BNI report never marks members inactive, on every import path | Tests: a report matching 40% of members deactivates nobody; Upload never deactivates | Read the test output in the MR |
| 2 | **I02 + W5-A** hand-added member (L1) | A member added by hand (Deepak) stays active while BNI does not list him, and appears in Weekly and R&T without manual seating | Tests for both import loops and for auto-seating | Staging: add a test member by hand, generate; PowerPoint: the member is in Weekly and R&T in seating order |
| 3 | **CI-PYTEST** (L2) | Python slide-code tests run in CI and the staging deploy waits for them | A pipeline showing the pytest job and `deploy-next` depending on it; the deselect list is short and explained | Look at one `next` pipeline: pytest job present and green before deploy |
| 4 | **N09** Wednesday date (L2) | Generate defaults to the coming Wednesday's meeting, on the Showrunner page too | Tests for the date rule | Staging as Chapter Admin and as Showrunner: the date shows the coming Wednesday |

### Wave 1b: fetch schedule (release R1b 15:00, after Sasha confirms Deepak is flagged)

| # | Task | What it achieves | (a) Lane evidence | (b)+(c) Manual checks after merge |
|---|---|---|---|---|
| 5 | **F02** fetch ramp (L1) | BNI data is fetched more often as the meeting nears (every 12, 6, 4, then 2 hours) and locks at 21:30, instead of "next fetch in 5 days" | Tests for the ramp; a staging read of the computed next fetch time | Read the evidence; Sasha checks production after release |

### Wave 2: the five must-haves (merged one by one 13:30–18:30; frozen on staging 19:00)

| # | Task | What it achieves | (a) Lane evidence | (b)+(c) Manual checks after merge |
|---|---|---|---|---|
| 6 | **Must-have 3: L08** even champions (L6) | Champions are spread evenly, at most 8 per slide: 9 gives 5 + 4, 18 gives 6 + 6 + 6, never 8 + 1. Covers Most Visitors too | Tests; a seed script for a 9-way tie month | Staging: load the test month, generate. PowerPoint: 5 + 4, no single-person slide |
| 7 | **Must-have 5: N04-LITE** last-minute stats (L6) | Closing the stats editor with unsaved changes asks first; "Saved" time shows; a direct link opens Global and India stats | Tests for the close guard and the link | Staging as Showrunner: open the link, change a number, close (asked), save (Saved shown), generate. PowerPoint: the new number is on the slide. Note how long it took |
| 8 | **N01** skip a bad slide safely (L5) | If one slide fails, the deck still downloads and the screen names every slide left out: Generate panel, header Download, switched-off slides, missing attachments | Tests per path; a staging data fixture that makes one slide fail (a deleted layout document; triage section C) | Staging: break one slide, download both ways. The deck arrives and the warning names the slide |
| 9 | **Must-have 2: J06-LITE** under-photo text (L4) | Name always; then **either** Role/Assignment Title **or** Category and/or Company. Max 3 lines, photos exactly as today. The settings screen cannot make a 4th line. Showrunner can change these settings without other admin powers. Roles nobody changes keep an identical slide | Renderer tests for all counts and combinations, old-format slides unchanged, Node and Python in one MR | Staging as Showrunner: President = Name + Role; a group role = Name + Category + Company; generate. PowerPoint: counts 1, 2, 3, 4, 5, 8 — each field on its own line, photos not moved, long names in full |
| 10 | **Must-have 4: L01.2/L01.3** photo size and alignment (L4) | Every member photo uses the standard size for its count and lines up. Measured first; only slides that are off get fixed | Before/after measurement table | PowerPoint: page through for odd sizes, overlaps, text under the footer |
| 11 | **Must-have 1: K04-EARLY** exact copies (L3) | One slide per role. Repeats (President 13, Gold Sponsor 2, Title Sponsor 2, Welcome Visitors 2–3) are exact copies of the first. Edit the first, all copies follow. Copies cannot be edited; Assignments shows one slide per role | Tests; a **read-only report** listing any copy that differs from its original (those go to Sasha, never overwritten automatically); before/after deck comparison | Staging: edit the original President slide, generate, all copies change; editing a copy is blocked with "Edit original"; deleting the original is blocked. PowerPoint: every copy in its own position with the right text |
| 12 | **N02** one download (L2) | Generate gives one clear Download, no duplicate or confusing buttons | Tests | Staging: generate and download once as Showrunner |
| 13 | **F10** Green Smiley (L6) | Green Smiley shows members who were green in each of the last 3 calendar months, using complete history, active members only | Tests for the 3-month rule; a fixture month | Staging: generate; PowerPoint: the Green Smiley slide lists the expected members for the fixture |
| 14 | **F07 MR 1** sponsor import scoring (L1) | A sponsor import recalculates scores once, so sponsor points are no longer 0 for everyone; a failed import says why. The Clubs and Recognition slides then show the right members | Tests: import then scores updated; a failing row gives a reason | Staging: run the sponsor import with the sample file, check scores, generate; PowerPoint: Clubs and Recognition slides show members |

## 4. After the freeze

| When | What |
|---|---|
| Fri 19:00 | Candidate frozen on staging (one `next` commit, recorded in the issue) |
| Fri 19:00–21:00 | Full-deck PowerPoint walkthrough of items 6–14 on the frozen commit; fails go back to lanes |
| Fri about 21:30 | Sasha releases R2 if every item is PASS |
| Sat by 14:00 | Otherwise: fixes, re-verify, release R2 no later than 14:00 |
| Until after Wed 14 Oct | UX and rebuild work stays OFF `next` (separate branches), so a hotfix release cannot carry unfinished work |
| Monday onwards | UX and rebuild work on staging only; data sweeps (sponsor import, PALMS upload, Green Smiley) |

**Khushi's time on Friday:** about 8 hours of the 10:00–21:00 window (lane reports, merging, checks after each merge, full-deck walkthrough), with about 2.5 hours of slack. If the day slips, cut from the end of the merge order, never G50, I02, N09 or F02.

## 5. Tracking

One GitLab issue, **"PPT Friday waves (9 Oct)"**, holds a checklist of items 1–14 with three ticks each (a / b / c), the MR link per item, and the frozen candidate commit. PASS or FAIL is recorded there with a one-line note or a screenshot.

## 6. House rules (bind every task)

- Never cut text on a slide; shrink the font instead.
- Title case everywhere.
- Weekly and R&T follow seating order, not alphabetical.
- Member names match exactly, no fuzzy matching.
- Pin dependency versions; `npm ci`, not `npm install`.
- No manual approval gates in CI/CD.
