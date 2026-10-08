# W7 Profile review approval to media in deck
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-160528-council-ux-w7-profile-review-f87e, tie-break Power User). Covers tasks: H01, H04, C02, M02, H13. Code read at gitlab/next 5d8a794a.

## 1. Users, roles, device
- Approver. Chapter admin and Super Admin always can. A leadership member (LT_MEMBER) can only if the chapter policy lists their role. Default policy is VP only. The admin ticks "Vice President" and/or "Showrunner" in the "Profile review authority" card on `/{slug}/roles` (`src/components/roles/ProfileReviewPermissionCard.tsx`, `src/lib/authorization/profile-review-policy.ts`). Unticking both means admin only.
- Showrunner. Builds the deck from approved data. Cannot approve unless the admin ticks Showrunner (C02).
- Page access has three separate gates (section 6). The pages need the "ppt" plan and, for an LT member with a page list, `/profile-reviews` in that list (`src/lib/auth.config.ts`).
- Device: desktop first; mobile not verified. Bursts after a form campaign, then a few a week.

## 2. Jobs
An approver wants to see what a member submitted and approve or reject it quickly, so that the data and media go live. The admin wants to choose who approves. The showrunner wants approved photos and videos in the weekly deck, in the right size and timing, without opening each file. No one should lose a member's earlier data.

## 3. Today's path (straight line)
1. A member submits (W8). The member gets a confirmation email. A second email goes to one fixed address (env `PROFILE_SUBMISSION_NOTIFY_EMAIL`, default a developer address), not to the approver. Only for a new submission, not a re-submit (`src/lib/email.ts`, `src/app/api/public/[token]/members/[memberId]/profile/route.ts`). The approver learns of it only by opening the app.
2. Approver signs in, clicks "Profile Reviews" in the sidebar. HOP 1 to `/{chapterSlug}/profile-reviews` (`src/app/(dashboard)/[chapterSlug]/profile-reviews/page.tsx`). Root `/profile-reviews` only redirects here.
3. List shows all submissions, newest first. Filter buttons: All (default), Pending, Approved, Rejected. Badge "N pending". API `GET /api/chapters/{id}/profile-submissions`.
4. Click a row. HOP 2 to `/{slug}/profile-reviews/{id}` (`SubmissionReview.tsx`). Root `/profile-reviews/{id}` redirects.
5. Read a table: Field, Current, Submitted, changed rows highlighted. Photos are 80 px thumbnails. The video is a plain link. For an approved item, "Current" is the saved copy from before approval.
6. Click "Approve" (one click, no confirm) or "Reject" (type a reason, click Confirm). Whole profile only. `PUT /api/chapters/{id}/profile-submissions/{id}`.
7. On approve the server (`.../profile-submissions/[id]/route.ts`) saves a snapshot, writes only the member's profile (never the BNI member row), auto-rejects the member's other pending items, and drops unreadable uploaded files with a warning. The page does not show warnings. On failure an error line appears under the buttons.
8. Click "Back". HOP 3. Repeat steps 3 to 7 for each member (2 more hops each).
9. Showrunner later goes to `/{slug}/showrunner` or `/{slug}/slide-manager` (HOP 4) and generates the deck. Only the approved profile feeds it (`src/lib/ppt/approved-weekly-media.ts`, `src/lib/ppt/generators/rules-based.ts`). Video wins over photos. `ppt-service/member_intro_media.py` cuts the video to the timer (30 s Weekly, 15 s R&T) or builds a 1 to 8 photo slideshow ending at the timer, fitted without stretching.
10. Open the .pptx and look for each member's media. A missing or unreadable file is skipped silently; the slide is built without it (`ppt-service/ppt_jobs/assets.py`, logs only).

**Count: 10 steps, 4 page hops for the first member (plus 2 per extra member), 2 decisions per submission (approve or reject; reason on reject). Who approves is set once.**

## 4. Reduction questions per step
All entries are PROPOSAL.

| # | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | - | Send to chosen approvers | - | Email approvers with a direct link |
| 2 | Link skips the menu | Open on Pending | - | Sidebar count |
| 3 | List, if one pending | Filter = Pending | Approved and Rejected history | - |
| 4 | Merge list and detail | Oldest pending first | - | Auto-open next |
| 5 | Unchanged rows | Changed items first | Full table on demand | Flag invalid or unreadable items |
| 6 | Reason box until needed | Preset reasons | - | Email member the result |
| 7 | - | - | - | Show warnings inline |
| 8 | Back click | Stay in queue | - | Auto-advance |
| 9 | Hop to deck page | - | Media check until deck time | Warn on missing media |
| 10 | Manual search in PowerPoint | - | - | List members with no media |

## 5. Unhappy paths
- First run or empty: "No submissions found / No profile submissions yet". No hint what to do next, though "Copy Public Form Link" sits in the header.
- Zero results for a filter: "No pending submissions" and similar. Load error: "Failed to load submissions", no retry button.
- Approve fails: shows the server text, or "Review returned an empty or invalid response (HTTP n)". A second approve shows "Submission not found or already reviewed".
- No permission: "View-only mode ... requires Vice President or Chapter Admin access". Server refusal is a plain 403.
- Slow: only a spinner. Approve reads files from disk and, if one is missing locally, makes an HTTP request to the app's own address (`src/lib/profile-submission-media.ts`) with no timeout I could find. Hypothesis for H01, not verified.
- Deck: a bad or oversized media file makes ffmpeg fail (180 s limit). The slide is built without media; only the server log says so. One bad file does not stop the deck.
- Approving after the deck was made: the old deck keeps the old media. No "deck is out of date" notice found (not verified).

## 6. Known defects affecting this flow
Task list:
- H01: approve must never fail; "Unexpected end of JSON input" on Dolly's approval. The client now guards empty replies (`src/hooks/useProfileSubmissions.ts`). Root cause of the empty reply not verified.
- H04: submissions appear from the database, but the detail table omits some fields (below).
- C02: policy storage exists; the screens do not follow it (below).
- M02: video, slideshow, timer cut and no stretching are all in code; not verified live. A video shorter than the timer is not padded or looped.
- H13: approve snapshots and writes revisions in one transaction. The admin edit route does not (below).

Found in code review, not yet verified live:
- The Approve button is hard-coded to admin or VP (`SubmissionReview.tsx`, `canApproveReject`). If the admin ticks Showrunner, the server allows it but the button is hidden.
- Showrunner's default page list has no `/profile-reviews` (`src/components/roles/role-page-options.ts`), so the page is out of reach.
- The detail table lacks gender, children flag and photo crop (`FIELD_LABELS`), so the reviewer cannot see photo framing. A video shows as a link.
- Server warnings after approve are dropped by the UI.
- Approval honours a submitted "clear" (null video, empty photos), so it can remove approved media (conflicts with H05). It cannot be undone in the UI.
- The member popup says "Your name has been approved" and "The VP ...", though the whole profile is reviewed and a Showrunner may approve (`ReviewDecisionDialog.tsx`).
- `PUT /api/chapters/{id}/members/{id}/profile` edits display names and photo URL with no OTP, snapshot or history. No screen calls it. Check against H13 and C03.
- The dashboard card "Pending profile reviews" is a number, not a link (`src/components/showrunner/MeetingOverview.tsx`).

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. One shared pending queue serves every allowed approver. Whole-profile approval stays.
1. A member submits (W8). The people who may approve are notified with a direct link: admins, plus VP and/or Showrunner when the admin has ticked them. Several approver roles are allowed. Notifications are consolidated while a queue notification is still outstanding, and the sidebar shows a current pending count. The admin setting is renamed "Who can approve member profiles" and summarises the current choice; admin authority is always on and Showrunner is unticked by default. Page access, buttons and the server all follow the same authority, and a remaining restriction is explained with the real policy. Opening a link while signed out keeps the destination through sign-in.
2. The link opens the remaining pending work, oldest first. If the referenced item was already decided, a brief named result is shown and the queue continues. A first run, a finished queue, a filtered-out list and a load failure are told apart, with "Copy Public Form Link" on a first run and Retry on a failure.
3. The comparison labels the currently approved version separately from historical snapshots and the submitted version. Changes are marked in text, changed or problem fields come first, and the complete unchanged values stay available. Required-field blockers are told apart from optional fields that will be skipped, including server warnings. Photos show framing, order and file facts. Media is static by default, with keyboard-operable playback, scrubbing, enlargement and slideshow inspection; watching to the end is not required. A typo is not fixed here: admin, VP and Showrunner edits need the member's OTP (C03); otherwise reject with a precise reason and the member resubmits.
4. One decision per submission. Approve is a single action. For Reject, an applicable preset reason, activated on purpose, submits with no second Confirm; custom detail is optional and the reason is labelled as member-visible. A preselected reason alone never submits. Repeat activation is disabled, progress is announced and the screen advances only after the server confirms. Photo and logo preservation is enforced on the server (a replacement only; an empty value never removes). Clearing a video is explained and its history kept. The save is atomic. After a lost response, the real status is checked before any retry.
5. After a confirmed decision the screen announces the named outcome, moves focus to the next member's heading and shows progress. Undo stays available on the completed item and in history, names the member and the previous approved version, and protects newer work from a stale approval or restore. An authorised approver may approve their own profile; it is logged and labelled as the reviewer's own.
6. The member is emailed the result after the decision is committed, with independent, de-duplicated delivery retries.
7. Deck: Generate and Download in W6. A stale-deck notice sits beside Generate when approvals or reversions came after the last generation. After generation, the actual omitted assets and reasons are reported; checks before generation cannot promise the cut will succeed. Warnings are information only, there is no acknowledgement, and Download stays available. A video shorter than the timer plays once; there is no per-member playback choice.

Target: about N + 4 clicks for N approvals through Generate and Download (today about 3N + 4), zero navigation between members, and no completion or pre-flight acknowledgement. Approval takes one disposition decision; a rejection adds a reason decision unless an applicable preset supplies it. Counts exclude authentication, media inspection and rejection-specific interactions. Today: 10 described steps, 4 first-member hops plus 2 per extra member. Draft: 7 steps, 1 review-entry hop.

```mermaid
flowchart TD
  A["Member submits profile"] --> B["Approvers notified with a link: several roles allowed, one shared queue"]
  B --> C["Open remaining pending work, oldest first"]
  C --> D["Review: approved, history and submitted versions labelled, changes in text"]
  D --> E{"Decision"}
  E -->|"Approve"| F["Whole profile goes live: photos and logos only replaced"]
  E -->|"Reject: preset reason or detail"| G["Member emailed with reason after commit"]
  F --> H["Named outcome, focus on next member, Undo kept"]
  G --> H
  H -->|"None left"| I["Queue complete"]
  F --> J["Stale-deck notice beside Generate"]
  J --> K["Generate and Download in W6: omitted assets listed"]
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. Can the admin pick several approvers (VP and Showrunner together) or exactly one? Affects C02. Default: keep the checkboxes; admin always can.
2. May a Showrunner approve their own submission? Affects C02. Default: yes, logged.
3. Whole-profile approval only, or per item (text yes, photo no)? Affects H04. Default: whole profile.
4. Should an approval be revertible from the review screen? Affects H13. Default: yes, one step back to the saved copy.
5. Email the member on approve and reject? Default: yes.
6. A video shorter than 30 s: play once, loop, or hold the last frame? Affects M02. Default: play once.
7. May an approver fix a typo before approving? Conflicts with C03. Default: no.

## 9. UX-council brief (ready to paste)
Users: chapter admin, VP, Showrunner (as chosen by admin), Super Admin. Non-technical, in an Indian BNI chapter. The Showrunner builds the weekly deck.

Job: review a member's profile submission and approve or reject it in seconds, so the details, photo, logo and product video or photos go live and appear correctly in the weekly deck.

Device: desktop mostly; mobile unverified.

Proposed steps:
1. Approver is notified with a link.
2. Link opens the oldest pending item.
3. Changed items first, with media preview and inline warnings.
4. Approve or Reject (preset reasons), with a revert instead of a confirm.
5. Next pending item opens automatically.
6. Member is emailed the result.
7. Deck pre-flight lists missing media.

Constraints: Admin chooses the approver (self, VP or Showrunner). Photos and logos can be replaced but never removed. Approval never overwrites BNI member data. Never lose profile data: every change keeps history. Video wins over photos; video is cut to the timer; portrait never stretched. Only approved data reaches the deck. OTP is a later switch. No visual design here.

Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-160528-council-ux-w7-profile-review-f87e`. Tie-break persona: Power User. All 5 critics answered and the judge completed.

### Target counts
- Today: 10 described steps, 4 hops for the first member plus 2 per extra member, about 3N + 4 clicks for N approvals through Generate and Download.
- Draft: 7 steps, 1 review-entry hop, about N + 4 clicks.
- Approved target: keep about N + 4 clicks, zero navigation between members and no completion or pre-flight acknowledgement. Approval needs one disposition decision. A rejection adds a reason decision unless validation supplies an applicable default. Counts exclude authentication, media inspection and rejection-specific interactions.
- Not adopted: zero decisions through bulk approval. Fewer screens are not proof of fewer decisions.

### Top 5 changes
1. Reliable, recoverable review outcomes: preserve approved photos and logos, save atomically, prevent duplicate actions, reconcile uncertain responses, persistent member-specific Undo. (Impact high, effort high.)
2. The configured approval authority controls review access and actions everywhere, with actionable explanations for remaining restrictions. (High, medium.)
3. One continuous pending queue with consolidated notifications, clear progress, accessible auto-advance and fewer rejection actions. (High, medium.)
4. Deck freshness and the actual omission report inside the existing Generate and Download workflow. (Medium, medium.)
5. A comparison that is understandable and accessible, with explicit save and skip consequences and static media previews. (Medium, high.)

### Where the critics disagreed, and how it was resolved
- Multiple approvers: Error Magnet preferred one primary role. Power User, First-Timer and Distracted User preferred several. Resolved for Power User: keep both checkboxes with admin always allowed, a shared queue, version checks and de-duplicated notifications.
- Self-approval: Error Magnet preferred routing to another reviewer. Power User, First-Timer and Distracted User allowed it. Resolved for Power User: allow authorised self-approval, log it and label the profile as the reviewer's own.
- Short videos: Error Magnet recommended holding the last frame. Power User, First-Timer and Distracted User recommended play once. Resolved for Power User: play once, fixed, with the timing visible in the preview.
- Reject confirmation: First-Timer and Error Magnet kept a Confirm action. Power User removed it. Resolved for Power User: explicitly activating a clearly labelled preset submits, with optional custom detail and accessible recovery. A preselected reason alone must not submit.
- Undo duration: Distracted User suggested a 30-second banner and First-Timer a brief immediate action. Accessibility Auditor rejected an expiring safety mechanism. Power User required recovery after advancing. Resolved: persistent, member-specific recovery on the completed item and in history, with a confirmation beside the next item. A timed banner can never be the only Undo.
- Approval failures: Distracted User specified a five-second hard timeout and a modal. First-Timer proposed telling the user nothing changed. Power User and Error Magnet required authoritative reconciliation. Resolved for Power User: bound the operations, keep context and check the saved outcome before a safe retry. Neither a universal five-second threshold nor an unverified "nothing changed" message is adopted.
- Stale email links: Error Magnet preferred showing the referenced item's result. Power User preferred the remaining pending work. Resolved for Power User: a brief named result, then continue into remaining work, keeping history reachable and showing completion when none remains.
- Result emails: Accessibility Auditor questioned immediate result emails. Power User supported automatic delivery after a successful decision. Resolved for Power User: send after commit, retry independently, and define member communication for later reversions, with no reviewer send step.
- Pending counts: Accessibility Auditor suggested updating navigation counts only on page load. Power User required current counts and refresh for concurrent review. Resolved for Power User on freshness, with announcements limited to relevant review transitions.
- Media removal: Error Magnet extended automatic keep-current behaviour to video. First-Timer proposed explaining removal consequences. Power User enforced the fixed photo and logo rule. Resolved: enforce the photo and logo rule without a confirmation; keep video history and explain video-clear effects; do not silently extend the replacement-only policy to video.
- Counts: Distracted User suggested zero decisions through bulk approval. Power User and Error Magnet separated approval from rejection effort. Resolved for Power User: one human disposition per submission, rejection reasons counted separately.

### Owner decisions, 8 Oct 2026 (binding)
- Accepted as the council proposed (Power User tie-break, all 5 critics).
- More than one approver role is allowed. The queue is shared, with protection against two people acting on the same profile.
- Approving your own profile is allowed. It is logged and labelled.

### Answers to the open questions in section 8
1. Several approvers or exactly one: ANSWERED. Several. The VP and Showrunner checkboxes stay, admin authority is always on, Showrunner is unticked by default, and the setting is renamed "Who can approve member profiles".
2. May a Showrunner approve their own submission: ANSWERED. Yes, for an authorised approver; logged and labelled as the reviewer's own profile.
3. Whole profile or per item: ANSWERED. Whole profile only. Per-item approval and inline typo fixes without the member's OTP are rejected.
4. Revertible from the review screen: ANSWERED. Yes. A persistent, member-specific Undo on the completed item and in history, naming the member and the previous approved version.
5. Email the member on approve and reject: ANSWERED. Yes, after commit, with independent retries.
6. A video shorter than 30 seconds: ANSWERED. Play once, as a fixed default.
7. May an approver fix a typo first: ANSWERED. No. Edits by admin, VP or Showrunner need the member's OTP; otherwise reject with a precise reason and the member resubmits.

Still open or to do:
- Verify the H01 failure cause ("Unexpected end of JSON input") and bound the media retrieval. The 180 second figure is a processing limit, not an established maximum video length. Exact upload limits and timeout thresholds are deferred until verified.
- Verify the reported mismatch between the Approve button and server authority, and align both.
- Define the member communication for a later reversion.
- A non-disposition Skip for an oldest item that keeps failing, so later work stays reachable.
- Whether the W4 Showrunner permissions change this: they do not cover profile approval, so a Showrunner approves only if the admin ticks Showrunner here (interpretation, to confirm).
- Deferred: generated-deck alt text and any new media description or caption collection, and dedicated mobile certification (narrow-screen and high-zoom behaviour stay in the accessibility work).
- Rejected: "Approve All Pre-Validated Clean Submissions", mandatory full playback, separate pre-flight screens and warning acknowledgements.

## 11. Unhappy paths added by the council
- Queue states: first run, a completed queue, filtered-out results and a load failure, each with its own message ("Copy Public Form Link" on a first run, Retry on a failure).
- Links and access: signed-out, expired-session, malformed, expired or wrong-chapter links keep a valid destination; authority revoked mid-review is explained.
- Races: simultaneous opposite decisions, double-clicks, key-repeat, browser Back and refresh are settled by the authoritative outcome, with no duplicate result emails. A resubmission arriving while an older item is open says which version is applied and which pending submissions it supersedes.
- Lost responses: timeout, empty response, lost connection or a commit that succeeded before the response was lost. Keep context and reconcile before retrying or advancing.
- Validation: an invalid required field gets a precise correction path; optional fields that are skipped are told apart and the warnings stay after approval.
- Media: absent, unreadable, unsupported, oversized or over processing limits. Tell a preview failure from an unavailable original, and a file that disappears after preview. Empty photo or logo values never remove media. Video-clear consequences are explicit and history is kept. Media that passes review but fails deck processing keeps its omission warning through Download.
- Reversals: accidental approval, rejection or a wrong reason; Undo after advancing, a refresh, a newer submission, a delivered email or a generated deck.
- People: self-review; a submitter who has left (history kept, hidden from the active queue). A way to leave an oldest item that keeps failing without making a decision.
- Drafts: keep rejection drafts and the review position through an interruption, refresh or session expiry.
- Email: delayed, failed or duplicated result emails are handled apart from the committed review.
- Deck timing: approvals or reversions after generation or download; short videos ending before the timer play once, with an accurate preview.
- Access needs: keyboard navigation, focus after auto-advance and completion, announced errors and warnings, recovery when the focused control disappears; forced colours, reduced motion, 400 percent zoom and narrow phone layouts; media controls with fallback descriptions; navigation through long warning lists.
