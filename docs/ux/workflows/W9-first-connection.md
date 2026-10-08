# W9 New chapter's first connection: fetch order and waiting experience
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-160052-council-ux-w9-first-connection-be79, tie-break First-Timer). Covers tasks: E01-E08, F02, F03, F06, F07, D05 (onboarding path only). Code read at gitlab/next 5d8a794a.

Boundary: starts at signup (for hop counting), ends when useful data is on screen. Payment detail belongs to the D-series.

## 1. Users, roles, device
- Chapter Admin of a new chapter, who holds the BNI Connect login. Only Chapter Admin and Super Admin hold `chapter.manage`, which every credential, fetch and command API needs (`src/lib/authorization/chapter-action.ts`). LT members get 403.
- Super Admin helps (operator script `scripts/queue-bni-chapter-fetch.ts`).
- Device: desktop assumed (not verified).

## 2. Jobs
A new chapter admin wants to connect the BNI Connect account once, so that members, scores and history appear without more work. While data loads, they want to know what is happening, how long it takes, and that they may leave. They want something useful within about 5 minutes (E05), then 12 months of history (E06).

## 3. Today's path (straight line)
1. `/signup` (`SignupWizard.tsx`): 4 screens: band; chapter name + email; meeting day; name + password. No membership fee asked (F06).
2. HOP `/onboarding/purchase?chapterId=` (`PurchaseStub.tsx`): tick modules, optional voucher, "Continue to payment".
3. HOP hosted checkout (external); HOP `/onboarding/payment/return`: "Purchase confirmed. Sign in".
4. HOP `/login`. If PPT was bought and setup is not done, middleware sends the user to `/onboarding/ppt-setup` (`src/lib/auth.config.ts` ~l.276). Chapters without PPT get no wizard.
5. HOP `/onboarding/ppt-setup` (`PptSetupWizard.tsx`): BNI username, password, BNI chapter name; "Connect & Finish" or "Skip". Credentials are saved as PENDING_VALIDATION only; nothing is validated or fetched (`api/chapters/[chapterId]/bni-credentials/route.ts`).
6. HOP `/{slug}/traffic-lights`, empty. Banner on every page (`BniConnectBanner.tsx`): "Validate BNI credentials in Settings...".
7. HOP `/{slug}/settings`. The banner link has no tab, so "Chapter Profile" opens; click tab "BNI Automation".
8. Click "Validate Credentials" (`CredentialForm.tsx`). It polls every second: Initializing, Logging, Verifying, Success. The worker reads one current-month Sponsor report as a test.
9. Click "Enable scheduled fetches" (`FetchStatusCard.tsx`, shown only after validation).
10. Click "Start initial sync" (shown only after enable). No toast (`src/lib/bni-automation/commands.ts`).
11. Wait. Banner: "N of 3 reports ready". Status card: one job line. No time estimate, no "you can close this window" (E03 not in code).
12. Reload `/{slug}/traffic-lights` (no auto-refresh). Members appear with company and category "TBD".

Totals: 12 steps, 7 page hops (plus 1 tab click), about 9 decisions (band, meeting day, modules, voucher, BNI chapter name, validate, enable, start, connect or skip).

### What the initial sync fetches (`commands.ts`, `worker/src/queue/processor.ts`)
Six jobs, one browser, one job at a time across all chapters. Each job logs in again.

| Order | Job (priority) | Reads, in order |
|---|---|---|
| 0 | VALIDATION (100) | Sponsor, current month (test) |
| 1 | CONNECT_INITIAL_FETCH (100) | PALMS current, Sponsor current, Slips Audit, Chapter Roster, Member Training |
| 2-6 | CONNECT_BACKFILL (90) | months M-1 to M-5: PALMS, then Sponsor |

That is 15 reads: 6 PALMS, 6 Sponsor, 1 Slips Audit, 1 Roster, 1 Training. Order among the five backfill jobs is not verified (same `scheduledFor`). Visitor is not included; history is 6 months (`BACKFILL_MONTHS = 5`), not 12. Enabling the schedule also queues a normal job (PALMS, Sponsor, Visitor, Slips Audit) that runs last (`scheduler.ts`). Per-report time: not measured (live session expired); owner estimate 10-15 minutes.

## 4. Reduction questions per step
All entries are PROPOSAL.

| # | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | - | BNI chapter name = chapter name | - | - |
| 2 | - | Modules preselected | Voucher behind a link | - |
| 3 | Return page | - | - | Auto sign-in |
| 4 | - | - | - | Land on Connect BNI |
| 5 | - | Chapter name prefilled | - | Validate on save |
| 6 | Yes | - | - | - |
| 7 | Yes | - | - | - |
| 8 | Merge into 5 | - | - | Validate on save |
| 9 | Yes | Schedule on | - | After validation |
| 10 | Yes | - | - | After validation |
| 11 | - | - | - | Live progress panel |
| 12 | - | - | - | Open at first useful data |

## 5. Unhappy paths
- **First run/empty:** "No members found with score data for this period." (`TrafficLightsTable.tsx`). Banner: "waiting for first report fetch". Nothing teaches the next click.
- **Wrong password:** validation shows "Failed" with generic copy (`operator-error.ts`). Worker retries 3 times (1 and 3 minutes apart).
- **Wrong BNI chapter name:** validation still passes (it only needs a login). Every PALMS/Sponsor import is then refused ("Chapter name in report ... does not match", `lib/import/validator.ts`), but the user sees only "This fetch did not complete. Retry it". Cause hidden.
- **Unreadable or empty report:** up to 3 tries (finished reads skipped), then FAILED. Banner: "One or more reports failed - check Settings to retry". No per-report retry.
- **Slow:** the status API stops showing a job as active 15 minutes after creation (`bni-fetch-job-cleanup.ts`); a six-job queue can outlast that, so the spinner stops while the worker is busy. A later manual fetch fails jobs older than 15 minutes.
- **R&T lock window:** while a lock exists, the worker silently drops PALMS and Slips Audit from non-lock jobs, backfill months included (`worker/src/queue/rt-lock.ts`). Not verified live.
- **Seat limit:** auto-created members above band + 3 redirect the admin to `/account/seat-limit` after the first fetch.
- **No permission:** 403 on all calls. **Closing the window:** safe (jobs live in the database); nothing says so. Other chapters' jobs share the same queue.

## 6. Known defects affecting this flow
- E03 no waiting message. E04 speed: 7 logins plus human-like delays. E05 no staging. E06 6 months only. E07 no gap detection. E08 no pre-joining source.
- F02 Visitor fails daily. Found in code review, not verified live: the worker sends VISITOR but `api/internal/bni-fetch/submit` accepts only PALMS, SPONSOR, SLIPS_AUDIT (`rt-lock.ts` l.47: "VISITOR cannot be submitted"; `processVisitorHtml` is never called). The manual Fetch button ticks Visitor by default.
- F03 looks fixed in code: status routes are read-only; Enable, Reconnect, Start are explicit commands. Verify live.
- F06: fee defaults to 0; a Chapter Admin who sends `membershipFee` gets 403 (`api/chapters/[chapterId]/route.ts`); only Super Admin can set it.
- F07: Sponsor writes only update existing monthly rows (`updateMany`), so a Sponsor read before members exist stores nothing (the validation read always does this).
- D05: a later-bought module gets no wizard (only PPT triggers it).
- Found in code review, not verified live: status card shows the newest active job (the last backfill), not the running one. Banner counts 3 reports, not 15. Past-month PALMS reads can flip member status (no guard on PALMS). Auto-created members get a fake email `first.last@kronos.bni` (same domain for every chapter).

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. Connecting is one resumable command. The wait is used to collect the membership fee and the presentation role setup.
1. Signup at `/signup` (as today). The member band is an explained numeric choice that discloses what happens above band plus three. No membership fee is asked here.
2. HOP Purchase (as today).
3. HOP Pay at the hosted checkout, then HOP back: the return lands the user signed in, straight in the Connect setup. If auto sign-in fails, a purchase-preserving sign-in fallback is offered.
4. Connect BNI, one setup wizard per bought module that reuses any step already completed. It explains which account credentials are needed. The BNI username and password are entered and the BNI chapter name is prefilled. One button, "Connect and fetch my chapter's data", saves, checks the login and the exact chapter name against a required report, enables the schedule and starts or resumes fetching. A duplicate press returns the same operation. A wrong password or chapter name stops here with a plain message tied to the field, keeps the other inputs and does not retry futilely. A clearly explained do-it-later or hand-off path exists for an admin who does not hold the BNI login, with a direct way back.
5. HOP Traffic Lights opens with the progress panel beside the member table. It shows the exact text "This will take 10-15 mins, meanwhile you can wait or close the window", and discloses queue delays separately. During the wait the panel asks for the chapter membership fee (editable, with currency, period and its scoring purpose explained) and for the presentation role setup. Fetching goes ahead without the fee, but scores stay hidden until a valid non-zero fee is entered. A Chapter Admin can correct the fee without an operator. Progress is durable and returns whenever the user does. Data fills in without moving focus or scroll, and updates can be paused. Stage 1 is current PALMS, Roster and Training, enough for members, details and scores. Stage 2 is Slips Audit and the current Sponsor. Stage 3 is history, PALMS then Sponsor, newest month first. Visitor is left out until its submission and fetch paths are verified, then runs last without undoing earlier success. PALMS runs before the reports that depend on it; recoverable failures retry within bounds and successes are kept.
6. One automatic email goes to the existing signup address when the work completes, or when it fails and needs action, with a direct return link. The in-app status stays authoritative if the email is not delivered.

Target (provisional): 6 steps, 4 hops and at most 5 decisions within the draft's scope, with the fee and the required role inputs then counted explicitly on top. Today: 12 steps, 7 hops plus a tab click, about 9 decisions. Draft: 7 steps, 5 hops, 5 decisions. Total clicks are not established and must be measured. The 10 to 15 minute text and the 5 minute first-result target are not treated as reliable until the expanded workload is measured.

```mermaid
flowchart TD
  A["Signup 4 screens"] --> B["Purchase modules"]
  B --> C["Pay: return lands signed in on Connect"]
  C --> D["Connect BNI: login, chapter name checked against a report"]
  D --> E{"Login and chapter ok?"}
  E -->|"No"| F["Plain message on the field: inputs kept"]
  F --> D
  E -->|"Yes"| G["One button: save, validate, enable, start or resume"]
  G --> H["Progress beside member table: fee and role setup during the wait"]
  H --> I["Stage 1 members, details, scores: shown once a non-zero fee is entered"]
  I --> J["Stage 2 slips and sponsors"]
  J --> K["Stage 3 history, newest month first"]
  K --> L["Visitors last, once verified"]
  L --> M["One completion or action-needed email"]
  H --> N{"Report failed?"}
  N -->|"Yes"| O["Reason, bounded retry, dependants wait"]
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. One button that validates, enables and starts the sync? Default yes (E01, E05, F03).
2. Show Stage 1 early and fill 12-month history in the background? Default yes (E06).
3. Email when done? Default on-screen only (E03).
4. Ask the membership fee at signup or on the Connect screen? Default Connect screen, required (F06).
5. Add Visitor to the first sync only after the F02 fix? Default yes (F02).
6. Members who joined mid-window: count from join date and label "incomplete"? Default yes (E07, E08).
7. Connecting during the R&T lock window: queue and say current-week data arrives after the meeting? Default yes.

## 9. UX-council brief (ready to paste)
**Users:** new Chapter Admin (chapter leader, not technical), first session after paying. Super Admin as helper.
**Job:** connect the BNI Connect account once and see members, scores and history, knowing what is happening while it loads.
**Device:** desktop first; phone-width must work.
**Proposed steps:** 1 Signup. 2 Purchase. 3 Pay and return. 4 Connect BNI screen. 5 One button connects and starts the fetch. 6 Progress panel with stages and "you can close this window". 7 Traffic Lights opens at first useful data.
**Constraints:** Owner decisions: plan the first-fetch order and waiting UX (Q5); 12 months of history (E06); chapter membership fee required (Q6); no purchase is fully free (Q3); fully automated pipeline, no manual approval gates; exact-match member names, no fuzzy matching. Technical: one browser worker, one job at a time; reports cannot run in parallel; Visitor cannot be submitted today; PALMS must run before Roster, Training and Sponsor because they need members to exist.
Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-160052-council-ux-w9-first-connection-be79`. Tie-break persona: First-Timer. All 5 critics answered and the judge completed.

### Target counts
- Today: 12 steps, 7 hops plus one tab click, about 9 decisions.
- Draft: 7 steps, 5 hops, 5 decisions. It leaves out the fee and the required presentation roles.
- Approved target (provisional): 6 steps, 4 hops and at most 5 decisions within the draft's scope (Power User's provisional target), then the fee and the required role inputs added and counted explicitly. Total clicks are not established.
- Not adopted: the draft's five decisions, or any critic's exact click reduction (Distracted User: 4 steps, 3 hops, 2 decisions; Error Magnet: 5 steps, 4 hops, 4 discretionary decisions), as a verified whole-job count. Signup submissions, fee, roles and recovery are not fully counted.

### Top 5 changes
1. One resumable Connect command with real chapter validation and actionable recovery. (Impact high, effort high.)
2. Collect the required fee during the wait, and make every module wizard reuse completed chapter setup. (High, medium.)
3. Durable, accessible progress beside the member table, restored whenever the user returns. (High, high.)
4. A trustworthy first useful result, with partial success preserved through history loading and lock-window recovery. (High, high.)
5. One automatic completion email, or an actionable failure email, to the existing signup address. (Medium, low.)

### Where the critics disagreed, and how it was resolved
- Fee timing: Distracted User proposed a regional or zero default. Power User and Error Magnet preferred a valid fee before submission. First-Timer preferred collecting it during the wait. Resolved for First-Timer: collect it during progress, require a valid non-zero fee before scores display, and reject unsupported fee defaults.
- Presentation roles: Distracted User wanted the role wizard deferred to first opening Presentation. First-Timer placed it in the wait. Power User kept required module setup. Resolved for First-Timer and the owner constraint: guided role setup during the wait, reusing existing assignments.
- Email: Distracted User wanted Stage 1 and Stage 3 emails. Error Magnet wanted Stage 1 and action-required emails. First-Timer wanted one completion-or-failure email. Resolved for First-Timer: no extra milestone emails by default.
- Results navigation: Accessibility Auditor proposed an explicit "View your members" action. First-Timer favoured automatic refresh, Power User combined results with progress, and Error Magnet proposed automatic navigation. Resolved for First-Timer: data appears automatically in the existing destination, with focus and scroll kept and a Pause updates control. A separate mandatory action and page changes during reading were rejected.
- Signup defaults: Distracted User proposed a standard band and automatic meeting-day discovery. First-Timer required an understandable band choice with disclosed overage consequences. Resolved for First-Timer: an explained numeric choice, because reliable defaults and report-based meeting-day discovery are not established.
- Targets: Distracted User claimed 4 steps, 3 hops, 2 decisions. Error Magnet targeted 5 steps, 4 hops, 4 discretionary decisions. Power User targeted 6 steps and 4 hops while acknowledging missing inputs. First-Timer pointed to the omitted fee and role setup. Resolved: the conservative provisional target, measured across the complete flow including those inputs.

### Owner decisions, 8 Oct 2026 (binding)
- Accepted as the council proposed (First-Timer tie-break, all 5 critics).
- The membership fee is asked on the progress panel during the 10 to 15 minute wait. Scores stay hidden until a non-zero fee is entered.
- One button connects: it saves, validates, enables scheduling and starts or resumes fetching.
- Presentation role setup is part of the wait, and every module wizard reuses completed setup.

### Answers to the open questions in section 8
1. One button that validates, enables and starts the sync: ANSWERED. Yes (Q1). Validation compares the exact chapter name with a required report, not just the login.
2. Show Stage 1 early and fill history in the background: ANSWERED, conditionally (Q2). Stage 1 is useful when current PALMS, Roster and Training give usable members, details and scores, subject to the fee rule. Explain unavailable scores instead of showing an empty page.
3. Email when done: ANSWERED, changing the draft default (Q3). One automatic completion or action-needed email to the existing signup address, with no preference decision and a direct return link. In-app status stays authoritative if delivery fails.
4. Where the membership fee is asked: ANSWERED (Q4). On the progress panel during the wait, editable, scores blocked until a valid non-zero fee. A Chapter Admin gets an authorised correction path.
5. Visitor in the first sync: ANSWERED (Q5). Omit it until its submission and fetch paths are verified (F02), then run it last.
6. Members who joined mid-window: ANSWERED (Q6). Use a reliable join date as the expected coverage boundary. Distinguish unavailable pre-joining history from missing expected months; do not ask admins to reconstruct it, and never substitute zero.
7. Connecting during the R&T lock window: ANSWERED (Q7). Protect the locked week's numbers, queue affected work explicitly and resume it automatically. Verify the reported silent drops and continue eligible historical work.

Still open or to do:
- Measure the 10 to 15 minute text and the 5 minute first-result target against the expanded workload before treating them as reliable.
- Outbound email capability is not established. The completion email depends on it.
- The source of a reliable join date, and where pre-joining history comes from (E08, "needs discussion").
- Fee details: currency, period, unit, and who may edit it after setup, including how the F06 restriction (only Super Admin can set it) changes.
- Verify live: the status-polling and schedule behaviour (F03), the silent drops during the lock window, and that the worker really needs PALMS before Roster, Training and Sponsor.
- Handling of seat overage within the progress view, so progress is not lost to a redirect.
- A chapter that buys only non-presentation modules: which wizard it sees and which roles it is asked about.
- Deferred: signup consolidation and automatic band or meeting-day choice, extra milestone emails, dynamic tab titles, collapsed voucher entry, and a checkout-provider accessibility check.

## 11. Unhappy paths added by the council
- Credentials: a wrong, expired or changed BNI password; a locked or flagged account; extra authentication. Separate what the user must fix from recoverable source failures, and avoid futile retries.
- Chapter name: a valid login with a wrong exact chapter name, including a trusted but wrong prefill. Show the mismatch and keep the unrelated fields.
- Repeats and interruptions during Connect: double-click, Back, refresh, timeout or partial completion. Return the existing operation and resume only unfinished work.
- Reports: malformed, unreadable, empty or unavailable. Tell a genuine zero from a failed import and explain exhausted retries. If PALMS fails while Roster, Training or Sponsor depend on it, show dependants as waiting and continue them automatically after recovery.
- Queue: other chapters occupy the worker, a scheduled or lock job overlaps the first fetch, or the work passes 15 minutes. Keep queued and running status accurate.
- Returning: browser closed, lost connection, stale polling, session expiry or return in another session. Fetching continues and status is restored without starting another sync.
- Lock window: connecting during the evening lock. Keep locked values, say what current-week work is deferred, and do not silently drop eligible history.
- Capacity: a first fetch above the purchased band plus three. Keep imported data and progress, explain the capacity and give a way back after it is resolved.
- Empty results: Stage 1 with no members or no score rows. Give an actionable explanation distinct from loading, failure and genuine zero activity.
- Fee: missing, zero, malformed, entered in the wrong unit or not reachable by the Chapter Admin. Explain the scoring block and give a correction route.
- Permissions and hand-off: a leadership member without permission, or a Chapter Admin without the BNI login. Say who can complete setup and give a hand-off and resume path. A skipped or abandoned Connect is restored through a direct entry point with no second purchase or duplicate wizard.
- Checkout: cancelled, failed, late or repeated; payment succeeded but auto sign-in fails; a reused return link. Keep the purchase and offer recovery.
- Other modules: a chapter that buys only non-presentation modules, or buys another module later, gets the right wizard and reuses shared setup.
- History: months or pre-joining records unavailable, or no reliable join date. State the coverage and never substitute zero. Visitor unsupported or failing after introduction: omit unsupported work and keep earlier results.
- Email: delivery fails or the signup address is wrong. The restored in-app progress remains usable.
- Access needs: keyboard, screen reader, magnifier and phone width. Errors and retries reachable, stable focus during updates, readable missing-data states, reduced motion, reflow at 320 CSS px and 400 percent zoom.
