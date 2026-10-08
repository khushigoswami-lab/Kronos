# W10 Member lifecycle: join, link to BNI, leave
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-154337-council-ux-w10-member-lifecycle-b081, tie-break First-Timer). Covers tasks: I02, I04, F09 (merge duplicates), H09, Q04. Code read at gitlab/next 5d8a794a.

## 1. Users, roles, device
- Chapter Admin and Super Admin: the only roles with `chapter.manage`, needed to create or change a member (`api/chapters/[chapterId]/members/route.ts`, `[id]/route.ts`).
- LT members read the Members list (`member.read`). If their linked member turns INACTIVE they lose designation-based rights (`chapter-action.ts`).
- The BNI worker also creates and deactivates members on every import.
- Device: desktop assumed (not verified).

## 2. Jobs
A chapter admin wants a new member to appear everywhere (seat, slides, assignments, photo, profile) from the day they join, even before BNI lists them, so the deck is right on Wednesday. When BNI lists them, the two records should join with no duplicate. When someone leaves, they should vanish from every list and slide at once while past scores and decks stay safe. If a person has two records, they want one, with history kept.

## 3. Today's path (straight line)
**Join (a person BNI does not list yet)**
1. Admin cannot add a member in the app. `/{slug}/members` has search, a status filter and "view" only (`members/page.tsx`). `POST /api/chapters/:id/members` exists but no screen calls it (`useCreateMember` is unused). It needs first name, last name, a valid email, company, category and join date. So today this is a developer or API job. How Deepak was created is not verified.
2. The record is ACTIVE by default, so it shows in assignment pickers, the seating pool and the deck (all filter `status: "ACTIVE"`: `seating/import-csv/route.ts`, `ppt/auto-generate/route.ts`).
3. Photo and profile: the member uses the OTP profile link, which emails `Member.email` (`public/[token]/otp/send/route.ts`). An admin photo/name API exists (`PUT .../members/:id/profile`); no UI call found (not exhaustively verified).
4. HOP `/{slug}/seating`: seat the person. Seating import needs an exact roster name match ("No exact eligible member match", `seating/import-reconciliation.ts`).
5. The next BNI fetch deactivates them. PALMS sets every ACTIVE member missing from the report to INACTIVE, unguarded; Slips Audit does the same unless under half of active members match (`api/internal/bni-fetch/submit/route.ts`; the 50% guard is Slips only). The person leaves seating, pickers and deck.

**Link when BNI lists them (the hard problem)**
6. The importer matches names only: lower-case, titles (Dr, Mr, Jr) removed, then first + last name equal (`lib/import/member-matcher.ts`, `fuzzy-match.ts`; middle names are ignored by the score). All members, any status, are candidates.
   - Names match: the record flips back to ACTIVE. Photo, profile, seat survive. Nothing is stored to mark the link (`bniConnectId` exists but no import uses it).
   - Names differ ("Deepak" vs "Deepak Kumar", spelling): the importer creates a second record: company "TBD", category "TBD", email `first.last@kronos.bni`, ACTIVE. The hand-added one stays INACTIVE with the photo and seat. This is the Dr. Ronak Patel and Jinal Shah pattern (Q04, F09).
   - Safety net: if the hand-added record already has that exact generated email, the importer adopts it ("adopt-by-email").
7. Roster/training reports update profile data by email, then exact full name; unknown or ambiguous names are skipped silently (`submit-profile/route.ts`).

**Leave**
8. BNI stops listing the person: the next import sets INACTIVE. `droppedAt` is not set by imports (only by the PATCH/DELETE API), so the drop-off report misses them (`drop-tracking.ts`, `api/chapters/[id]/drop-off`). If BNI lists an ON_LEAVE or INACTIVE member again, the import sets ACTIVE.
9. The Members list shows INACTIVE people by default ("All Status"). There is no hide, archive or undo. `DELETE` is a soft delete (INACTIVE + `droppedAt`). A hard delete would cascade to scores, raw data and profile (`onDelete: Cascade` in `schema.prisma`).

**Merge**
10. No merge tool. Precedent: one-off SQL `scripts/one-off/2026-04-20-merge-ronak.sql`. H09 uses an immutable `ProfileConsolidationLink`, for profiles only (`lib/profile-consolidation.ts`).

Totals: 10 steps, 1 page hop in the app (Members to Seating) plus developer/API work outside the UI, 6 field decisions at step 1, and 1 outcome the admin cannot control (step 5).

## 4. Reduction questions per step
All entries are PROPOSAL.

| # | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | Developer hop | company/category "To be added"; join date today | Email, phone | - |
| 2 | - | New member "Waiting for BNI" | - | - |
| 3 | - | - | Photo until the member sends it | Profile link |
| 4 | - | - | - | Seat from the list |
| 5 | Auto-deactivation of waiting members | - | - | Skip them in sync |
| 6 | Duplicate creation | Exact name links | - | Link and mark |
| 7 | - | - | - | - |
| 8 | - | Set droppedAt | - | Hide at once |
| 9 | Hard delete | Hide, keep history | Archive after a grace period | Archive |
| 10 | SQL | - | - | One-click merge |

## 5. Unhappy paths
- **First run/empty:** no members until the first PALMS import (W9); Members shows "No members found" and no add button.
- **Bad report:** PALMS has no 50% guard, so a report naming few members would deactivate the rest (error-like names are skipped, nothing more). Code review, not verified live.
- **Error:** two members with the same first and last name collapse into one match key; profile sync counts them as "ambiguous" with no screen.
- **No permission:** LT members can view but not add, edit or remove (403).
- **Seat limit:** each auto-created duplicate counts toward the band + 3 limit and can lock the chapter out (`seat-limit.ts`).
- **Silent change:** the effect arrives at the next scheduled fetch, so a member added Monday can vanish Tuesday with no notice.
- **Past months:** backfill PALMS reads also run the roster sync, so status can reflect an older roster until the next current read. Not verified live.

## 6. Known defects affecting this flow
- I02 new members not yet in BNI; I04 removing old members safely; F09 Jinal Shah merge (inactive record is the old one; keep history); Q04 Dr. Ronak Patel shows "Tbd" and has two records; H09 fold test-kronos and Kronos1 into Kronos (copy 3 approved reviews, redirect old links, never hard-delete while links depend on it).
- Found in code review, not verified live:
  - Imports change status without `droppedAt`: leavers are missing from drop-off numbers; a returning member keeps a stale one.
  - Auto-created members get `@kronos.bni` emails in every chapter, so OTP emails go nowhere (`profile-otp-policy.ts`) until fixed by API.
  - Member `company` and `category` stay "TBD": the profile sync writes only the profile row.

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. Normal departure and unique exact linking need zero admin actions.
1. Members page, "Add new member": first and last name only. The join date defaults to today. The form explains that the official name lets BNI link the record automatically, and warns if a matching name already exists without assuming it is the same person. Saved as "Waiting for BNI". A double click or a retry returns one record. Appearing in the seating pool is never described as having a seat.
2. From the success state, the admin can seat the person inline (no trip to the seating page) and "Send profile link". The link asks for the email now, prefilled only when a usable address is stored, and the unsent state and other gaps stay visible. The person is in seating, pickers and every slide at once. Sync never touches a Waiting member. Edits to a profile still need the member's OTP (C03).
3. When BNI lists the person, the importer links automatically only if exactly one eligible record and exactly one BNI row in the chapter share the exact name. The link is stored and "Waiting" is cleared. Otherwise "Needs review" opens, available beyond the Members page, with source, names and whatever is known about company, category, photo, join date and seat. Neither answer is preselected. The admin chooses Yes, No or Decide later; a rejected pair is remembered, unresolved reviews carry over between imports, and a decision can be reversed. No fuzzy matching.
4. Leaving: every importer applies the 50% guard before deactivating anyone, protects Waiting members, and never lets a historical backfill change current membership. When BNI genuinely stops listing someone, the person is hidden from every list, picker and slide at once and the drop date is recorded. "Recently removed" lists them for 30 days with Undo, and the Undo survives another import of the same evidence. After 30 days the record is archived. History is kept forever. A member is never hard-deleted, including after an export. If the member returns, the linked record is reused, the drop date is cleared and the departure history stays.
5. Duplicates: "Merge into current record" is the default direction, into the active record, labelled "Keep (current)". The preview shows counts of retained history and the real outcome for photo, profile, seat and role, and asks only about genuine conflicts. It reflows to one column at phone width. One confirmation names the kept record. The merge is atomic and repeatable without harm, keeps redirects from old links and an audit trail, and has a tested way back before it is switched on.
6. At 45 days still Waiting, one non-blocking prompt: "Still not in BNI. Keep waiting?" Keep waiting is the default and is remembered. Ignoring the prompt never deactivates anyone, and there is no weekly confirmation.

Target for creating a member: 2 clicks (Add and Save) after 2 name fields, no status, date or merge-direction decision, and no seating page hop. Sending the email, choosing a seat and the member's OTP work are conditional and are measured separately before any total onboarding claim.

```mermaid
flowchart TD
  A["Admin adds first and last name"] --> B["Waiting for BNI"]
  B --> C["Seat inline, profile link, slides"]
  B --> D{"45 days still Waiting?"}
  D -->|"Yes"| E["One prompt: Keep waiting is the default and is remembered"]
  C --> F{"BNI lists the exact name?"}
  F -->|"One record and one BNI row"| G["Linked automatically"]
  F -->|"Not unique or unknown name"| H["Needs review: evidence shown, no preselected answer"]
  H -->|"Same person"| G
  H -->|"Different"| I["New BNI member: pair remembered"]
  H -->|"Decide later"| H
  G --> J["Current member"]
  J --> K{"BNI stops listing? 50% guard applies"}
  K -->|"Yes"| L["Hidden at once: Recently removed with Undo"]
  L --> M["Archived after 30 days: history kept, never hard-deleted"]
  J --> N["Duplicate found"]
  N --> O["Merge into current record: preview, one confirmation"]
  O --> J
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. Exact removal rule: hide at once when BNI stops listing, archive after how many days? Default 30 (I04).
2. How long may a "Waiting for BNI" person stay before we ask "still not in BNI, keep?" Default 45 days (I02).
3. Link rule: auto-link on exact name, otherwise ask the admin? Default yes, consistent with the no-fuzzy rule (I02).
4. Who may add, archive and merge: Chapter Admin only, or Showrunner too? Default Chapter Admin only (I02, I04, F09).
5. Is hard delete ever allowed? Default no; Super Admin only with an export (I04).
6. At add time, ask only the name and ask email later? Default yes (I02, C03).
7. Reuse the consolidation link for same-chapter merges (Jinal, Ronak)? Default yes (F09, H09, Q04).

## 9. UX-council brief (ready to paste)
**Users:** Chapter Admin (weekly, practical), Super Admin; LT members read only; the BNI importer acts in the background.
**Job:** keep the member list true to who is in the room: add newcomers before BNI lists them, link them without duplicates, remove leavers safely, merge doubles.
**Device:** desktop first; phone-width must work.
**Proposed steps:** 1 Add new member (name only), shown as Waiting for BNI. 2 Appears in seating and slides at once; sync leaves them alone. 3 Send profile link when the email is known. 4 BNI lists them: exact name links automatically, otherwise Needs review. 5 Leaving: hidden at once with Undo, archived after a grace period. 6 Merge duplicates with a preview.
**Constraints:** Owner decisions: new members get photo, profile, seat and appear on every slide until BNI lists them (I02); old members are removed once inactive, protecting hand-added members and past scores, Evolution and decks (I04); Jinal Shah is one person, the inactive record is the old one (Q6); a Showrunner edits a profile only with the member's OTP (Q4). Exact-match names, no fuzzy matching. Active/inactive stays auto-synced with the 50% guard. Technical: a member row has many cascading relations, so no hard delete; imports match by name only today.
Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-154337-council-ux-w10-member-lifecycle-b081`. Tie-break persona: First-Timer. All 5 critics answered and the judge completed.

### Target counts
- Today: 10 described stages, 1 stated page hop plus developer work, 6 initial field decisions.
- Draft: 6 stages, 1 stated hop, a claimed 2 decisions. Actual clicks and exception work were not given.
- Approved target: 2 creation clicks (Add and Save) after 2 name fields; no status, date or merge-direction decision; 0 seating page hops through an inline action. Email entry and sending, seat selection and the member's OTP work are conditional and must be measured before any claim about total onboarding. Join, link, departure and merge are measured separately. The draft's "six steps, two decisions" is not accepted as a verified total.

### Top 5 changes
1. Make automatic departure safe, recoverable and consistent across later imports: protect Waiting members, apply the 50% guard in every relevant importer, stop backfills changing current membership, hide on a valid current absence, archive after 30 days, keep history, give a lasting "Recently removed" with Undo. (Impact high, effort high.)
2. Auto-link only unique exact matches; make exceptional identity reviews informed, lasting and reversible. (High, medium.)
3. Safe name-only creation, with immediate access to the remaining photo, profile and seating work. (High, medium.)
4. Merge duplicates into the active record by default, and show only genuine conflicts in a recoverable preview. (Medium, high.)
5. Replace ambiguous lifecycle labels and repeated checking with short explanations and remembered exceptions. (Medium, low.)

### Where the critics disagreed, and how it was resolved
- Email timing: Distracted User proposed an optional email and automatic sending at creation. First-Timer, Power User, Error Magnet and Accessibility Auditor wanted the email at the send action. Resolved for First-Timer: name-only creation, sending within immediate reach afterwards, and an "unsent" cue.
- Match defaults: Distracted User proposed smart suggestions and a preselected Yes based on surname, initial or email. Error Magnet rejected any preselection. First-Timer required enough evidence to avoid guessing. Resolved for First-Timer: show comparative evidence, preselect neither answer, and keep the ban on fuzzy matching.
- Comparison layout: First-Timer asked for side-by-side records. Accessibility Auditor recommended one single-column merge summary. First-Timer's comparison stays, with explicit labels and a layout that stacks at phone width or high zoom; position and colour never carry meaning alone.
- Showrunner permissions: Distracted User suggested letting Showrunners add members and send links. Power User and Error Magnet opposed widening identity controls. First-Timer did not settle the role policy. The fixed constraint applies: Chapter Admin and Super Admin change members; Showrunner permissions are not widened; a clear route to an authorised admin is shown.
- Hard deletion: Distracted User left a Super Admin export exception unclear. Power User and Error Magnet rejected it. First-Timer offered nothing against. The history-preservation constraint applies: no hard delete, even after an export.
- Merge confirmation: Distracted User and Power User wanted one confirmation on the preview. Error Magnet wanted stronger confirmation of the kept record. Resolved for First-Timer: one explicit confirmation that names the active survivor, with extra decisions only for real conflicts and a defined recovery path.
- Seating: First-Timer suggested an automatic free seat or an inline choice. Accessibility Auditor suggested a focused link to the seating page. Power User asked whether a safe assignment rule exists. Resolved for First-Timer: inline seat selection; an automatic seat only if an established rule supports it.
- Status detail: Distracted User wanted day counters and several progress chips. First-Timer wanted fewer membership states. Resolved for First-Timer: simple membership words, with profile progress or an overdue task shown only where actionable, in text rather than colour alone.

### Owner decisions, 8 Oct 2026 (binding)
- Accepted the council verdict.
- A member who leaves is hidden now, archived after 30 days, and their history is kept forever. A member is never hard-deleted.
- "Recently removed" allows undo during the 30 days.

### Answers to the open questions in section 8
1. Exact removal rule: ANSWERED. Hide at once, archive after 30 days, keep history forever.
2. How long may a Waiting person stay: ANSWERED. One non-blocking check at 45 days, default Keep waiting, remembered. Nobody is deactivated because the prompt was ignored. What happens after a later reminder is not specified.
3. Link rule: ANSWERED. Auto-link only a unique exact match (one eligible record and one BNI row in the chapter). Otherwise an informed review with no preselected answer. No fuzzy matching.
4. Who may add, archive and merge: ANSWERED. Chapter Admin and Super Admin only. Showrunner permissions are not widened.
5. Is hard delete ever allowed: ANSWERED. No, not even for a Super Admin after an export.
6. Name only at add time: ANSWERED. Yes. Email is asked at the send action.
7. Reuse the consolidation link for same-chapter merges: STILL OPEN. Only after checking that it keeps all member relations and history, not just the profile, and after retries, redirects and conflicts are tested. Recovery must be tested before merge is enabled.

Still open or to do:
- Define the guard: what the 50% is measured against, how an empty report is handled, and a partial report above the threshold (the cited 55% case).
- Define candidate selection for reviews without fuzzy matching and without repeated all-pairs questions, and how unresolved rows avoid duplicate slides and seat-limit use.
- A 30-day Undo for merges, and restoring an archived member after the 30 days, are not promised until their recovery is defined.
- Deferred: a direct-access email link and a fixed 24-hour OTP expiry (must fit the member-code requirement and the current authentication flow), an automatic next-free-seat rule, a live preview of the normalised name, deck alt text and reading order.
- Existing "TBD" records, placeholder emails that cannot be delivered, and seat-limit lockout caused by duplicates are inherited at launch and need a clean-up plan.

## 11. Unhappy paths added by the council
- Empty and first run: before the first import, a filtered zero-result list, or an admin trying to hand-add the whole roster. Tell an empty chapter from a search with no results, and say when the first import runs.
- Creating: blank or mistyped names; a person already active, Waiting, inactive or archived; the wrong person added; a double-clicked Save; a timeout after the server saved.
- Interrupted onboarding: the record is created but the email, photo, profile or actual seat is still missing; a member added after Tuesday's 21:30 numbers lock.
- Email and OTP: a placeholder, mistyped, wrong-recipient or bounced email; repeated sends; a delayed, expired or reused OTP; pasted codes; an interrupted profile save.
- Linking: two current members with the same exact name, several Waiting records or BNI rows, no matching row, and wrong names that block a link indefinitely.
- Reviews: unresolved reviews across imports, a rejected pair that comes back, an accidental Yes or No, two admins deciding at once, and duplicate slides or seat-limit use while a review is pending.
- Import failure: it stops between linking, clearing Waiting and updating details. Retries must keep one consistent identity.
- Bad reports: empty or partial reports that fail the 50% guard or pass it despite omissions (the 55% case). Define the treatment of Waiting members, the retained state, a visible failure and the retry.
- Removal: a historical backfill tries to overwrite current status; the removal banner is missed; Undo fails; a repeat fetch reverses an Undo; a mistake is found after the 30 days.
- Return: an archived member comes back. Reuse the identity and history, clear the drop date and restore applicable access consistently.
- Access: a leader loses a role-derived access mid-session, or an unauthorised Showrunner or leader tries an action. Explain why and point to an authorised admin.
- Waiting too long: a Waiting person never appears in BNI, the 45-day prompt is ignored or Keep is chosen, or a visitor or mistaken addition needs the approved recovery or archive path.
- Merge: a mistaken or interrupted merge, conflicting seats, roles, profiles or history, concurrent imports, old links that point to the absorbed record, and a merge picker with no eligible target.
- Stale views: stale tabs and pickers after background changes, offline or interrupted forms, concurrent edits, and doubt whether a save, review or merge went through.
- Access needs: keyboard and screen-reader use; focus after a row is removed; announced status and result counts; phone width and 200-400% zoom; touch targets; reduced motion.
- Inherited data: existing "TBD" records, undeliverable placeholder emails, and duplicate-driven seat-limit lockout.
