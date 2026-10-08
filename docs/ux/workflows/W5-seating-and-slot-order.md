# W5 Seating to Weekly/R&T order and Power Slot placement
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-160528-council-ux-w5-seating-9ae0, tie-break First-Timer). Covers tasks: I01, I03, M06, M07, M08. Code read at gitlab/next 5d8a794a.

## 1. Users, roles, device
- Edit seating: SUPER_ADMIN, CHAPTER_ADMIN, and LT members with the Showrunner designation (`seating/page.tsx`, `src/lib/seating/seating-access.ts`, `src/lib/authorization/chapter-action.ts`). President, VP and ST can only view.
- Device: desktop only. On a small screen the chart is read-only ("Edit on desktop").

## 2. Jobs
A showrunner wants the chapter's seat order to decide who presents first, so that the Weekly and R&T slides follow the room without anyone re-typing names. They also want Power Slots and Fastest Finger First (FFF) slides spread evenly through those slides, so that the meeting has breathing points. They want to see the order before the meeting.

## 3. Today's path (straight line)
1. Log in. The app opens `/{chapterSlug}/traffic-lights` (`src/lib/auth.config.ts`). Click Seating in the sidebar: `/{chapterSlug}/seating`.
2. If nothing exists: empty state "No seating arrangement yet", button "Start new seating". If a published order exists: "New draft" copies it. History panel can restore an older order as a draft.
3. Place members. Click a seat, pick from the alphabetical list (`SeatEditor.tsx`, `seat-editor-logic.ts`). An occupied target swaps, an empty one moves. Seats can be dragged. The lock icon locks a seat to a person.
4. Alternative A: "Import File" (xlsx/csv), preview, resolve unmatched names, apply (`ImportCsvDialog.tsx`, `import-reconciliation.ts`).
5. Alternative B: "Shuffle Seating", confirm dialog, then a review bar with Undo and Shuffle again. Locked seats and Keep Apart pairs are respected (`randomize.ts`).
6. Right rail: layout (head table, rings), up to 3 "Showrunner" seats, Keep Apart pairs (`SidePanel.tsx`, `LayoutConfig.tsx`).
7. Click Publish, confirm "Publish seating?" (`publish/route.ts` checks every seated member is active).
8. HOP 1: `/{chapterSlug}/slide-manager`. In the Weekly Presentation section open "Power Slot Media", pencil, add slots (title + media), save (`PowerSlotsField.tsx`). Position is not chosen.
9. HOP 2: `/{chapterSlug}/assignments`. Assign members to the role "Fastest Finger First" (slug `fastest-finger-first`). Page flow: see W4.
10. HOP 3: `/{chapterSlug}/showrunner` or Slide Manager, generate the deck (W6).
11. Behind the scenes (`seating-members.ts`, `generators/rules-based.ts`): Weekly and R&T use the latest PUBLISHED order by seat number; else the latest DRAFT; else an uploaded legacy list; else all active members. Power Slots are spliced into Weekly, FFF members into R&T (`interleave-positions.mjs`).
12. Download, open in PowerPoint, and check the order by eye. There is no on-screen order preview for the real user. (`/ppt-builder` shows a list but is super-admin only.)

Count: 12 steps, 3 page hops, about 9 decisions (create/copy draft, fill method, layout, showrunner seats, pairs, publish, slot count/titles/media, FFF members, which deck).

## 4. Reduction questions per step
All entries are PROPOSAL.

| Step | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | - | Land showrunners on their next job | - | - |
| 2 | - | Auto-create next draft from last published | - | Yes |
| 3 | - | Pre-fill from last published | Locks only when needed | - |
| 4 | - | - | Only if the chapter keeps a file | - |
| 5 | - | - | - | - |
| 6 | Showrunner seats duplicate the Showrunner role | Keep last values | Layout rarely changes | - |
| 7 | Confirm dialog (undo instead) | - | - | Warn on unseated members |
| 8 | Positions never chosen | Even spacing | Media upload can wait | - |
| 9 | - | - | - | Offer from the same panel |
| 10 | - | - | - | - |
| 11 | - | Seat order | - | - |
| 12 | Yes, if order preview exists | - | - | - |

## 5. Unhappy paths
- First run/empty: step 2 has an empty state. With no seating at all, Weekly/R&T fall back to active members with no sort (`buildChapterGeneratedSlides` queries members without `orderBy`). Not alphabetical, despite the comments.
- Zero results: `zeroReason` text exists in `seating-members.ts` and is shown by slide health. Nothing warns "seating has 31 people, chapter has 33 active".
- Errors: stale draft gives 409 "Seating changed since it was loaded. Refresh". Empty or invalid locks block publish and shuffle with a clear message. Import conflicts block Apply.
- No permission: view-only users see the chart without buttons. API returns 403.
- Silent loss: an active member who is not seated is left out of Weekly and R&T whenever any seating exists. A member who left after publishing stays in (`loadSeatingOrderMembers` has no status filter).

## 6. Known defects affecting this flow
- I01: swap/move, lock, shuffle, import and alphabetical lists are present in code. Not verified live. "No skipped rows" on import not verified.
- I03: all four write routes check chapter-active members (`power-team`, `avoidance-pairs`, `layout-defaults`). Found in code review, not yet verified live.
- M06: the 1-2-1s, Referrals, CEUs order is swapped in code for the new layout (`templates_weekly.py` ~771) and legacy (~1664), but the field and slot names elsewhere still list Referrals first (`meeting_config.py`, `templates_weekly.py:188`). Needs a deck check, including custom layouts.
- M07: spacing is `ceil(members / (slots+1))` (`interleave-positions.mjs`), not the owner formula; no per-chapter setting, no way to use other slides. Power Slots obey the slide's enabled switch; FFF ignores it (rules-based.ts queries designations directly).
- M08: timers are set on every member card (`show_timer: true`). I found no code tying timers to slide order. Whether they vanish in "Current slide order" is not verified; it may depend on the layout's timer element.
- New (code review, not verified live): `/ppt-builder` says new members are "automatically included", but they are not if unseated. Its "Limit slides" box passes a name list that overrides seating order. "Power team" API and chart marker exist but nothing in the page uses them. "Power Team" (seating) and "Power Slot" (slides) are different things with similar names.

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. Seating stays separate from deck generation. Publish sets the slide order; Generate stays its own action.
1. Open Seating. A published order is shown with its status. An existing draft is reused. If neither exists, an unpublished starting order is prepared, with fixed seats respected, and it says clearly that it is unpublished. Opening Seating never creates a Publish task, and an unchanged copy is told apart from pending changes. Active members who have no seat are appended automatically, their seat numbers are shown and announced, and an active-member coverage count is visible. A member who leaves drops out of effective seating and slides at once, with history kept. Hand-added members stay through a refresh and a later BNI link.
2. Change seats by click, drag, import or shuffle. The chart works by keyboard and assistive technology: named seat controls, one tab stop with movement in seat-number order, a picker that is complete by keyboard, and separately labelled lock toggles. Changes autosave, with progress, failures and pending state shown. A stale-version conflict keeps the edits and offers recovery in place.
3. A numbered "Weekly and R&T order" list sits beside the chart. It uses the same effective order as generation: extras and their destinations, timers, and R&T's 1-2-1s, Referrals, CEUs sequence. It refreshes when membership, seating, extras or live layouts change. Omitted bad slides are listed with persistent, specific warnings. "Referrals" and "Testimonials" are spelled out once.
4. Publish. It is idempotent, has no confirm and blocks duplicate submissions. A persistent, timestamped result shows an accessible Undo, and the history panel is a permanent second route back. The page says that Publish sets the slide order and links directly to the single Generate action (W6). The published order stays until replaced, with no republishing if nothing changed.
5. Extras (Power Slots, Fastest Finger First and any other enabled slide) stay on this page. Short summaries sit under the order list, with inline media editing and FFF assignment, and detail controls open only when needed. New extras default to enabled and to both Weekly and R&T. Each extra stores Weekly, R&T or both, and the choice is remembered. Spacing is calculated automatically by nearest rounding and never puts an extra after the last member; positions are shown as results. An incomplete extra is flagged, omitted with a warning and offered a direct fix. Any enabled slide can be chosen through an advanced chooser. The unused Power team marker is removed. The Showrunner designation comes from Assignments.
6. Generate and Download (W6).

Small screens stay read-only with a readable order and a clear explanation. Desktop editing is tested at 200 to 400 percent zoom, so a narrow zoomed viewport does not wrongly trigger "Edit on desktop".

Target: an unchanged week is Generate and Download only, with zero seating or extras decisions. A changed week adds the necessary edits plus Publish. At most one direct transition into the separate generation workflow. Today: 12 steps, 3 hops, about 9 decisions. Draft: 6 steps, 1 hop, about 4 decisions. Total clicks are not established; login, navigation, seat edits and file-dialog actions are measured separately.

```mermaid
flowchart TD
  A["Open Seating: published order, or an unpublished starting order"] --> B["Unseated active members appended automatically: coverage count shown"]
  B --> C["Edit seats: click, drag, import or shuffle, with autosave"]
  C --> D["Order list uses the same order as generation: extras, timers, R&T sequence"]
  D --> E["Publish: no confirm, timestamped result, Undo and history"]
  E --> F["Direct link to Generate"]
  D --> G["Extras on this page: summaries, media, FFF, spacing calculated"]
  G --> D
  F --> H["Generate and Download in W6"]
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. Is seating monthly or per meeting? (I01) Default: one published order stays until replaced.
2. An active member is not seated: add at the end with a warning, or leave out? (I01, I02) Default: add at the end and warn.
3. Spacing rounding: round to nearest, never after the last member? (M07) Default: yes.
4. "Optional and able to use other slides": which slides can be spread, and is the switch per slide group? (M07) Default: any enabled slide, chosen in the extras panel.
5. Should FFF also spread through Weekly, or only R&T? (M07) Default: each extra says which part it joins.
6. Keep the seating "Power team" marker, or remove it? (I03) Default: remove until it has a purpose.
7. Showrunner seats on the chart and the Showrunner role in Assignments: keep both? (I01) Default: derive one from the other.

## 9. UX-council brief (ready to paste)
Users: Showrunner (LT member), Chapter Admin, Super Admin. View-only: President, VP, ST.
Job: Turn the seating into the Weekly and R&T order, and place Power Slots and FFF evenly, with no re-typing.
Device: desktop browser; editing blocked on phones.
Proposed steps: 1. Open Seating (draft pre-filled). 2. Change seats. 3. Check the live Weekly/R&T order list and fix unseated members. 4. Publish with undo. 5. Review Power Slots and FFF placement. 6. Generate the deck.
Constraints: Occupied seat swaps, empty seat moves. Only explicit locks; import adds none. Shuffle includes all active members. VISITOR and Vacant Category get no seat. Seats 1 and 2 are fixed. Weekly and R&T follow seating order, not alphabetical. Power Slot and FFF spacing is members divided by (slots + 1). Weekly and R&T keep timers in every order. Hand-added members appear on every slide (I02). Never truncate text.
Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-160528-council-ux-w5-seating-9ae0`. Tie-break persona: First-Timer. All 5 critics answered and the judge completed.

### Target counts
- Today: 12 stages, 3 hops, about 9 decisions.
- Draft: 6 stages, 1 hop, about 4 decisions.
- Approved target: unchanged weeks need Generate and Download only, with zero seating or extras decisions. Changed weeks need the necessary edits plus Publish, Generate and Download. At most one direct transition into the generation workflow.
- Not adopted: a three-step, zero-hop, one-decision target (it depends on merging Publish and Generate), and exact whole-job click claims drawn from stage counts. Measure login, navigation, seat edits and file-dialog actions separately.

### Top 5 changes
1. Reconcile seating with active membership automatically, including after publication. (Impact high, effort medium.)
2. Persistent, clear draft, publication and recovery states, with a direct route to Generate. (High, high.)
3. The whole seating and extras workflow works by keyboard and assistive technology, including on a zoomed desktop. (High, high.)
4. One authoritative slide-order preview that stays in step with generation. (High, high.)
5. Keep extras on Seating, remember their configuration and expose only the changes the user needs. (Medium, medium.)

### Where the critics disagreed, and how it was resolved
- Draft on opening: First-Timer wanted a prepared draft on opening. Power User and Error Magnet wanted it created only on the first edit. Resolved for First-Timer: prepare a clearly labelled draft when none exists, reuse existing work, and distinguish an unchanged copy from pending changes so opening Seating creates no Publish task.
- Publish and Generate: Distracted User wanted an automatic or combined Publish and Generate. First-Timer wanted a clear route to Generate after Publish. Resolved for First-Timer and the fixed separate-generation constraint: two actions with a persistent link. The three-step target was rejected because it depends on merging them.
- Extra destinations: First-Timer and Error Magnet wanted new extras to default to both sections. Distracted User wanted hard-coded destinations per type. Power User wanted existing type-specific destinations preserved at first. Resolved for First-Timer: both for new extras, existing explicit choices preserved, Weekly, R&T or both per extra. Hard-coding would break the decided scope.
- Default on: First-Timer wanted extras on by default. Power User and Error Magnet stressed retaining saved states. Resolved: default for new extras only, saved choices kept, incomplete enabled extras visibly marked instead of generating broken slides.
- Upload and customisation: Distracted User asked for both always-visible dropzones and a collapsed panel. Power User preferred optional detail. First-Timer wanted a panel under the preview. Resolved with a visible summary and warnings plus inline editing when needed, with no extra page hop.
- Positions: Accessibility Auditor proposed manual per-extra position inputs. First-Timer, Power User and Error Magnet favoured calculated spacing. Resolved for First-Timer: positions shown as results, chapter-level spacing configuration kept, no routine per-extra entry.
- First run: Accessibility Auditor suggested a "Start new seating" action. First-Timer wanted active members pre-seated. Resolved for First-Timer: no start decision, and the prepared unpublished state is accessible.
- Undo: Distracted User and Accessibility Auditor wanted the timed Undo removed. First-Timer allowed a transient Undo alongside history restoration. Resolved: recovery is persistent and accessible, history is the second route, and any transient notice is information only.
- Showrunner seats: Distracted User proposed assigning and locking seats 1 and 2 to Showrunners. First-Timer wanted the designation derived from Assignments. Power User questioned whether the chart setting is a separate physical constraint. Resolved: derive the designation; do not assume who occupies fixed seats. Automatic placement into seats 1 and 2 was rejected.
- Phones: Distracted User raised emergency editing on a phone. The owner fixed small-screen editing as read-only. Resolved: keep it, show current status and order, and make sure desktop zoom does not trigger it (Accessibility Auditor).

### Owner decisions, 8 Oct 2026 (binding)
- Accepted as the council proposed (First-Timer tie-break, all 5 critics).
- Active members are appended automatically and departed members leave effective seating at once. The "Seat now" action is not needed.
- The published order stays until replaced. Publish is a separate, idempotent action from Generate, with persistent status, Undo and permanent history restoration.
- Extras stay on Seating with remembered settings, calculated spacing and a per-extra Weekly, R&T or both choice. The unused Power team marker is removed. Showrunner designation comes from Assignments.

### Answers to the open questions in section 8
1. Monthly or per meeting: ANSWERED. One published order stays until replaced, and nothing needs republishing when it is unchanged.
2. An active member is not seated: ANSWERED. Append automatically with a visible seat number and a warning. No required "Seat now" action.
3. Spacing rounding: ANSWERED. Nearest rounding, calculated automatically, never after the last member.
4. Which slides can be spread: ANSWERED. Any enabled slide, through an advanced chooser.
5. FFF in Weekly or R&T: ANSWERED. Each extra stores Weekly, R&T or both; new extras default to both.
6. Power team marker: ANSWERED. Remove the unused marker.
7. Showrunner seats versus the Showrunner role: ANSWERED. Derive the designation from Assignments; keep a separate physical constraint only if it has its own purpose. Do not assume who sits in seats 1 and 2.

Still open or to do:
- The rule for the prepared first-run order (it must be deterministic and respect fixed seats) is not specified.
- Whether the chart's Showrunner-seat setting serves a separate physical purpose is not settled.
- How membership changes after publication or after the 21:30 lock, or between preview and generation, are reported is not defined. The lock covers R&T numbers only.
- Undo duration and the exact history behaviour are not defined.
- Verify on staging: M06 (1-2-1s, Referrals, CEUs order in the real deck, including custom layouts) and M08 (timers in every order).
- Deferred: a landing-page task card, removal of the shuffle confirmation and layout-help refinements, projected-deck font floors, wrapping and theme contrast (the owner's no-truncation rule stands), and general automatic conflict merging.
- Import and shuffle recovery cases are kept as acceptance cases. Exact-name matching is unchanged; suggested matches never become automatic fuzzy matches.

## 11. Unhappy paths added by the council
- Start and volume: first run with no published order or draft; zero eligible members; active membership larger than the available valid seats; zero or one member; more extras than usable gaps; duplicate rounded boundaries; an extra placed after the last member.
- Draft lifecycle: leaving an unpublished draft, returning after an interruption, mistaking Publish for deck generation, accidental Publish, a double submit, a disconnect or an unclear result. Undo that expires, fails or is used after navigation; a failed history restoration.
- Membership changes: a member joins or leaves after publication or after the 21:30 lock, or between preview and generation. A hand-added member later links to BNI and the exact link fails or would duplicate. Removing a member invalidates a lock or a fixed-seat occupant. A restored history version contains inactive, missing or newly linked members.
- Concurrency and loss: two users or tabs editing or publishing (stale-draft recovery must keep edits and focus, not demand a blind refresh); autosave failure or an interrupted move; session timeout or logout during editing.
- Import: wrong file or type, a cancelled chooser, unmatched exact names, duplicates, fixed-seat conflicts, no applicable rows, or an interrupted, timed-out or partly applied import. Keep corrections and prevent a corrupted draft.
- Shuffle: cannot satisfy locks and Keep Apart rules, is clicked twice, or needs reversal after its review notice disappears.
- Access: a viewer or unauthorised user opens Seating; permission is revoked mid-edit; a phone user resumes work begun on desktop. Desktop zoom wrongly triggers the read-only state.
- Operability: keyboard, switch or touch users cannot operate seats, pickers, locks or extras; focus is hidden or lost; many live updates overwhelm announcements; errors are visual only; shuffle and other animation ignore reduced motion.
- Extras: Power Slot title or media missing or invalid; upload fails or is interrupted (retry keeps existing metadata); FFF has no assigned members or an assigned member is inactive; no extras exist; an enabled slide cannot be inserted or becomes invalid.
- Preview and generation: preview and generation use different seating, extras, membership or layout states; generation is double-submitted, disconnects, fails partly or omits bad slides (keep a stable result and show specific, accessible warnings); download is tried before completion or fetches an older result.
