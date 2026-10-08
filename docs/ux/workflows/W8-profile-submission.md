# W8 Member profile submission and resubmission
Status: Gate 1 APPROVED by owner 8 Oct 2026 (UX council run 20261008-160528-council-ux-w8-profile-submission-7bca, tie-break First-Timer; council 4 of 5 critics + accessibility critic folded in separately). Covers tasks: H02, H03, H05, H06, H07, H08, H10, C03. Code read at gitlab/next 5d8a794a.

## 1. Users, roles, device
- Member. Any active member, no login. Opens a public link `/profile/{slug}` or `/profile/{slug}/{memberId}` (`src/app/profile/[token]/...`). Today anyone with the link can open any member's form, because OTP is off by default (`src/lib/profile-otp-policy.ts`: only an explicit `requireProfileOtp: true` turns it on).
- Admin or leader. Hands out links (WhatsApp, outside the app). Turns OTP on or off in Settings, "Member profile verification" (`src/components/settings/ProfileOtpCard.tsx`, admin only).
- Showrunner. May edit a member's profile only with that member's OTP (Q4, C03). No such screen exists.
- Device: phone most likely (links arrive on WhatsApp). The form is a single responsive column; real-phone behaviour not verified. Once per tenure, then occasional updates.

## 2. Jobs
A member wants to enter or update their profile, photo, logo and product video or photos, so that the deck and chapter materials show them correctly. They want to return any time and replace media without starting over. A leader wants every member to have a working link. A showrunner wants to fix a profile for a member who cannot, safely.

## 3. Today's path (straight line)
1. Admin gets a link. Option A: "Copy Public Form Link" on `/{slug}/profile-reviews` (the picker `/profile/{slug}`; the reference chapter maps to `kronos1`). Option B: hidden page `/{slug}/profiles` (not in the sidebar, `src/constants/routes.ts`): "Generate Profile Links" (needs `chapter.manage`) then a per-member "Copy Link" (`/profile/{slug}/{memberId}`). Files: `profile-reviews/page.tsx`, `profiles/page.tsx`, `src/app/api/chapters/[chapterId]/profiles/route.ts`.
2. Admin sends the link by WhatsApp (outside the app).
3. Member opens the picker, searches, taps their own name. HOP to `/profile/{slug}/{memberId}`. A per-member link skips this. `MemberSelector.tsx` lists every active member.
4. If OTP is on: a modal sends a 6-digit code to the member's stored email (shown masked), valid 10 minutes, 3 codes per hour (`src/lib/otp.ts`, `OtpModal.tsx`). The member reads the email and types the code.
5. The form loads, pre-filled from the live profile, or from the member's pending submission if one exists (`.../profile/route.ts` GET). Banners: "awaiting review", "last updated ... Approved", "Restore unsaved changes?", and a popup for an unseen approve or reject decision.
6. Member edits sections: BNI details, photo (with crop and a Current vs Proposed view), company logo, products showcase (photos up to 8 OR one video), asks and gives, office address with map, personal details, residence. Drafts autosave after 500 ms; a pill shows Saving, Saved or "Couldn't save draft". Files: `ProfileForm.tsx`, `MediaPreviewCard.tsx`, `ProductMediaSection.tsx`.
7. Each upload goes to `POST /api/public/{slug}/upload` (`src/lib/upload.ts`); video is then shrunk.
8. Member taps "Submit Profile". Four fields are checked in the browser (first name, last name, company, display category) with one banner. The server then checks the rest and returns one generic "Validation error" (`src/lib/validations/profile.ts`).
9. Success screen: "Profile Submitted! ... You'll be notified once it's approved." Buttons: "Update profile", "Back to Members".
10. Later the member reopens the link to change photos or videos. They repeat steps 3 to 8. A new submit replaces their pending one; the old copy is kept in history (`src/lib/profile-preservation.ts`, `submitProfileRevision`). If OTP is on, another code is needed.
11. If rejected: the member reopens, sees "Your name has been rejected" plus the reason, taps "Got it". The form shows the live profile, not the rejected edits. They re-enter and submit again.
12. Showrunner edit (C03): no screen. Only an admin API `PUT /api/chapters/{id}/members/{id}/profile` (display names and photo URL, no OTP, no history).

**Count: 12 steps, 2 to 3 page hops for a member (picker to form, plus the admin's hop to get the link), about 6 decisions (member, 4 required fields, media type), plus about 25 optional fields.**

## 4. Reduction questions per step
All entries are PROPOSAL.

| # | Remove? | Default? | Defer? | Automate? |
|---|---|---|---|---|
| 1 | Hidden Profiles page | One "Copy link" per member in Members | - | Generate rows on member add |
| 2 | - | - | - | Send link by email or WhatsApp share |
| 3 | Picker (use per-member link) | - | - | - |
| 4 | OTP (later, owner decision) | Off | Turn on when emails are real | Auto-send code |
| 5 | Banners merged into one status line | Open on live profile | - | - |
| 6 | Optional sections | Prefill from BNI | Personal and residence sections | Autosave (exists) |
| 7 | - | Downscale photos | Video shrink in background | - |
| 8 | Duplicate checks | Inline field messages | - | - |
| 9 | - | "Update profile" returns to form | - | Email on decision |
| 10 | Re-entering OTP | Keep session | - | - |
| 11 | Retyping rejected edits | Prefill with rejected edits | - | - |
| 12 | - | - | - | OTP prompt to member |

## 5. Unhappy paths
- First run: no profile row yet. The form pre-fills from the member's BNI row (`pending-` emails blanked).
- Zero results: picker shows "No members found". A member not yet in BNI cannot find themselves (W10).
- Validation: client banner for four fields. Others return "Validation error" with no field name (e.g. a bad email).
- Upload: wrong type or size returns a message. The hint says video max 100 MB, the server allows 1 GB (`MediaPreviewCard.tsx`, `upload.ts`).
- OTP: member email missing or `pending-`: "No trusted email address is available. Please contact your chapter administrator." Over 3 codes an hour: "Too many verification codes". Code expiry reopens the modal and keeps the form.
- Draft conflicts (second tab or device): "Couldn't save draft" with merge, "Keep my values", "Reload latest draft".
- Slow: a 503 on save shows "Please retry saving in N seconds".
- No permission: an inactive member or inactive chapter gets a 404. A moved profile redirects to its new link.

## 6. Known defects affecting this flow
Task list:
- H02: the form must refuse bad input with a message next to the field. Today it is one banner or a generic "Validation error". Older submissions: approval does not block on an invalid required field and does not show warnings (`src/lib/profile-submission-normalization.ts`).
- H03: "This draft was submitted in another session ... Couldn't save draft". The text comes from `reconcileDraftConflict` in `ProfileForm.tsx` when the saved draft was already sealed by a submit. A second tab or device would cause it; the single-device cause is not verified.
- H05: Remove buttons exist on photo, logo, video and product tiles (`MediaPreviewCard.tsx`). Switching Photos to Video clears the other ("Switch and clear", `ProductMediaSection.tsx`). The server accepts null or empty media as a clear.
- H06: OTP on or off per chapter exists (`requireProfileOtp`). Needs real member emails first.
- H07: legacy `POST /api/profile/upload` and `/api/profile/[token]` are still deployed. The live uploader also accepts SVG for photo and logo (`src/lib/upload.ts`). Path traversal not verified.
- H08: hidden `/profiles` page builds `/profile/{slug}/{memberId}`. It lists inactive members too (404 for them) and members without a profile row do not appear until "Generate". Cause of "not working" not verified.
- H10: the chapter logo is already at the left of the header on picker and form (`ChapterPublicLogo`), a fixed Kronos file for Kronos slugs (`src/lib/chapter-public-logo.ts`). Live check not done.
- C03: no OTP-gated showrunner edit exists.

Found in code review, not yet verified live:
- The pending banner says new changes are "queued behind it", but a new submit replaces the pending one.
- The success text says "You'll be notified", but the approve route sends no email.
- After a rejection the member's edits are not pre-filled (they sit in history only).
- The decision popup says "name" and "VP" for a whole-profile decision.
- With OTP off, anyone with the link can edit any member, and `/api/public/{slug}/members` lists all active names.
- `/profile/{slug}/status` shows "Completed" for any submission since a fixed 8 July date, even pending or rejected, and offers no button for completed members (`status/page.tsx`). Not verified that anything links to it.

## 7. Approved straight-line path (Gate 1, 8 Oct 2026)
This replaces the draft path. The personal link is the default. Member OTP stays off for now (a later switch).
1. Admin: the Members list has one "Copy member link" per member, with a ready-made message that holds the member's name and link. Contextual copy and share (including WhatsApp share) work now. Email is added for usable addresses once delivery support exists; bulk sending waits for recipient mapping, duplicate prevention, results and failure-only retry. The public member picker and the all-names member listing are removed. A wrong or unusable link gets plain guidance.
2. The member opens their own link. The page names the member (title-cased) as its heading and page title, with a "Not you?" link. Under the chapter logo it says this is for the weekly meeting slides, that only four fields are required, and that saved work can be resumed. There is no confirmation step. Opening the link does not authenticate the person; OTP is deferred as decided.
3. If OTP is on (later): a code goes only to the stored member email. One prompt per session.
4. The form opens on the latest relevant saved work: the newest draft, rejected text and media, or the live profile when nothing newer exists. An ordinary draft is restored without a prompt; both versions are kept and a choice is asked only for a genuine conflict. One status line says first run, draft, pending, approved or rejected, with the review reason beside the relevant field when it can be identified. The decision is shown on reopening.
5. The member edits. Missing requirements come first and are only four: first name, last name, company and display category, prefilled from valid existing values without overwriting official BNI data. Optional sections are collapsed; jargon is explained. Media is replaced, never removed: a failed replacement keeps the current asset, a proposed replacement can be cancelled, and the screen labels the comparison "On your slide now" and "Your new photo (after approval)". Showcase photos and the video are both kept; one mode is shown. A first choice defaults to photos if any exist, otherwise video, and an existing choice is remembered. Uploads show one accurate size limit, a percentage, the processing state, retry or resume, and when it is safe to leave. Crop works by keyboard, or "Use without cropping" is offered. Errors appear on leaving a field and on submit, not per keystroke; server errors name the field; entered values and media are kept; the first invalid field is opened, scrolled to and focused; an error summary with links and a count sits near Submit.
6. The member presses "Submit for review" on the populated form. That action is the confirmation, with no extra modal. Retrying after a double tap or an unclear timeout is safe. The success message appears on the form, focus moves to it, and it carries one "Edit again" route. It says that resubmitting replaces the pending review (history is kept) and promises email only when email is supported and a usable address exists. Later edits go into a writable draft.
7. The decision comes back (W7). The form shows it on reopening, with the rejected edits restored for correction.
8. Showrunner "Edit for member" is deferred until member-code authorisation and audit recording work. Then the member reads a code out, the email explains the named chapter helper and the purpose, the authorisation is bound to that member and helper session, and the action appears only when code verification works.

Accessibility additions (from the accessibility critic, folded in separately; none conflicts with the verdict):
- The autosave status ("Saving", "Saved", "Couldn't save draft") is a live-region text line, and a failure escalates to an alert with a persistent message and Retry. The decision popup is a real modal dialog with focus moved in, trapped and returned. Pending, approved and rejected status is plain text in the page at load.
- Photo and logo crop has keyboard controls or an auto-centre default. Each preview has a text alternative naming its slot. Upload and shrink progress, completion and cancel are announced.
- Replace and other icon controls are labelled with the item ("Replace product photo 3 of 8"), always visible, at least 44 by 44 px, with up and down buttons if ordering exists.

Target: two mandatory member actions for a returning member with OTP off (open the personal link, submit), plus any editing or file selection. Zero intermediate page hops, zero member-selection decisions, zero required-value decisions when valid values are prefilled, and at most one showcase-mode choice. Admin link distribution and Showrunner work are measured separately. Today: 12 steps, 2 to 3 hops, about 6 decisions. Draft: 8 steps, 0 to 1 hop.

```mermaid
flowchart TD
  A["Admin copies or shares the member's link"] --> B["Member opens own link: name shown as the heading"]
  B --> C{"OTP on?"}
  C -->|"Yes, later"| D["Code to stored email"]
  C -->|"No"| E["Form opens on the latest saved work: one status line"]
  D --> E
  E --> F["Four requirements first, optional sections collapsed"]
  F --> G["Replace media, never remove: both showcase sets kept"]
  G --> H["Submit for review: safe to retry"]
  H --> I["Approver decides (W7)"]
  I -->|"Rejected"| E
  I -->|"Approved"| J["Decision shown on reopening"]
  K["Showrunner edit for member: deferred"] --> L["Member reads out a code"]
  L --> F
```

## 8. Open questions for the owner
Answered on 8 Oct 2026: see section 10 for each answer and for what is still open. The list below is the original draft, kept as the record.
1. Photos or video, not both (today's rule) versus "never removable": may switching modes keep the old media hidden instead of deleting it? Affects H05. Default: keep both stored; show one.
2. Which fields are required at submit? Today four. Affects H02. Default: keep four.
3. Should a rejected submission reopen pre-filled with the member's edits? Affects H03. Default: yes.
4. Where does the Showrunner get a member's OTP: member reads it out, or a sign-off link? Affects C03. Default: member reads it out.
5. Send links by email, WhatsApp share, or copy only? Affects H08. Default: copy plus email.
6. Does the status page `/profile/{slug}/status` stay? Default: keep, fix the counts.
7. Delete the legacy upload and token endpoints now? Affects H07. Default: yes, after checking no caller.

## 9. UX-council brief (ready to paste)
Users: BNI chapter members (non-technical, often on a phone, no login), chapter admin or leader who shares links, Showrunner who sometimes edits for a member.

Job: a member enters or updates their profile, photo, logo and product video or photos, so the weekly deck and chapter materials show them correctly. They can return any time to replace media.

Device: phone first for members, desktop for admin and showrunner.

Proposed steps:
1. Admin copies or sends each member's link.
2. Member opens their own link.
3. Optional code to their stored email.
4. Form opens on their live profile with one status line.
5. Edit with inline messages. Replace media, never remove.
6. Submit for review.
7. Email with the decision. Rejected edits come back pre-filled.
8. Showrunner edits only after the member's OTP.

Constraints: OTP is a later switch (not now). Showrunner edits a member only with that member's OTP. Photos and logos replaceable, never removable. Codes go only to the member's stored email. Approver is chosen by the admin. Never lose drafts, submissions or history. Profile data never overwrites BNI member data. Title case names. No visual design here.

Material: the numbered steps above. Context: users, job, device as stated.

## 10. UX council verdict and owner decisions (8 Oct 2026)
Council run `20261008-160528-council-ux-w8-profile-submission-7bca`. Tie-break persona: First-Timer. Verdict DEGRADED_UX: 4 of 5 critics answered and the judge completed. The Accessibility Auditor's answer failed the format check, so the judge never saw it; its points are folded in separately below.

### Target counts
- Today: 12 steps, 2 to 3 hops, about 6 decisions (member, four required fields, media type), plus about 25 optional fields.
- Draft: 8 steps, 0 to 1 hop. It gives no verified click or decision total.
- Approved target: two mandatory member actions for a returning member with OTP off (open the personal link and submit), plus necessary editing or file selection. Zero intermediate hops, zero member-selection decisions, zero required-value decisions when valid values are prefilled, and at most one showcase-mode choice. Admin distribution and Showrunner work are measured separately.
- Not adopted: "about 15 clicks to 3". No interaction inventory supports it.

### Top 5 changes
1. Personal links by default, the member clearly identified, and the request explained without adding a confirmation step. (Impact high, effort low.)
2. Restore the right saved work automatically and keep every version through rejection, resubmission and competing edits. (High, high.)
3. Browser and server validation that names the exact correction and takes the member to it. (High, medium.)
4. Keep media through replacement and showcase switching, and make upload progress and recovery explicit. (High, high.)
5. The normal form is four prefilled requirements, with optional sections opened only when needed. (Medium, low.)

### Where the critics disagreed, and how it was resolved
- Other sign-in channels: Distracted User proposed WhatsApp magic links, SMS codes or longer OTP validity. The other critics kept the deferred email-code path. The fixed owner decision wins: member OTP stays off now, and codes go only to the stored member email when it is enabled. No replacement channel is recommended.
- Draft conflicts: First-Timer favoured automatic restoration and Distracted User wanted conflict blockers suppressed. Power User and Error Magnet required protection against competing versions. Resolved for First-Timer: restore automatically with no routine prompt, keep both copies, and ask only for a real conflict.
- Showcase default: First-Timer proposed photos first. Power User and Error Magnet favoured keeping the selected mode. Resolved: photos first only when no choice exists; established choices are remembered. Error Magnet's switch confirmation was omitted because both asset sets are kept.
- Replacement confirmation: Error Magnet wanted an explicit confirmation. First-Timer wanted fewer steps and clear current-versus-new labels. Resolved: keep the existing asset safe, show the proposed replacement, allow cancel, and let the Submit action confirm, with no extra modal.
- Success screen: First-Timer kept it with "Edit again". Power User wanted confirmation on the populated form. Resolved: reassurance and one clear edit route inside the populated form; "Back to Members" and the extra return navigation are removed.
- Distribution: Power User wanted copy plus bulk email. Error Magnet wanted copy plus native WhatsApp share and bulk sending deferred as unsafe. Distracted User wanted WhatsApp or SMS notifications. First-Timer pointed to the existing WhatsApp habit and missing addresses. Resolved: contextual copy and share now, email for usable addresses when delivery exists, bulk later; no new messaging integration.
- Showrunner authorisation: Error Magnet wanted member-approved phone links. Power User wanted the read-out code. First-Timer warned that an unexplained code request resembles a scam. Resolved: read-out initially, with the named helper and purpose explained in the email, bound to the member and helper session.
- Status page: the draft kept it, Power User supported it for a demonstrated weekly role, and Error Magnet would remove it otherwise. Resolved: deferred unless a recurring need is shown; use accurate states and copy-link access in Members. If it stays, replace the fixed-date "Completed" rule with actual submission and review states.
- "Never removed": First-Timer questioned whether it reaches individual product tiles. The draft applied it to all media. Resolved: the fixed rule holds for profile photos and logos; stored media is preserved; product-tile hiding or removal is deferred until its scope is clarified.

### Accessibility critic (not seen by the judge)
The Accessibility Auditor critic answered, but its answer failed the format check (one problem had no "severity" field), so the judge never saw it. The owner asked for its points to be folded in. This is input to the approved path, not part of the council verdict. High-severity problems and suggested fixes, condensed:
1. Validation feedback is a banner or a generic "Validation error" with no field named, and nothing says how inline messages reach assistive technology. A screen-reader user cannot find the failing field among about 25 optional fields; a colour-reliant user sees only a red outline; messages firing per keystroke announce half-typed input. Fix: on a failed submit, move focus to an error summary of links to the fields; give each field text such as "Email: enter a valid address", tied with aria-describedby and aria-invalid; never use colour alone; validate on blur or submit; map every server error to a field name so no generic message can reach the user.
2. Status changes are visual only: the Saving, Saved and "Couldn't save draft" pill, the "awaiting review" and "Restore unsaved changes?" banners, and the decision popup. A failed autosave goes unnoticed by a screen-reader user, which risks losing the draft and conflicts with the "never lose drafts" rule. Fix: put the autosave status in a polite live region and escalate failure to an alert with a persistent message and Retry; make the decision popup a real modal dialog with focus moved in, trapped and returned; render the status line as text in the page at load, with the rejection reason as plain text.
3. Photo crop, the Current versus Proposed comparison and long uploads are pointer-centred. A keyboard or switch user can be blocked at the crop, and a video upload on mobile data gives no announced progress, cancel or resume. Fix: keyboard crop controls or "Use without cropping" with a central auto-crop; text alternatives naming each preview slot; announced upload and shrink progress with a labelled cancel; an optional photo description for deck alt text.
4. Switching Photos to Video silently deletes the other set, and icon-only Remove controls on tiles are unlabelled, small and may need hover. A mis-tap destroys media. Fix: label each control with its item ("Replace product photo 3 of 8"), keep it visible at 44 by 44 px or more, use Replace as the owner decided, keep the other mode stored but hidden (open question 1), and give up and down buttons if ordering exists.

Not rated (this is the problem that failed the format check): with the member picker removed, nothing says "You are editing [Name]" and there is no "this is not me" route, so a screen-reader user may edit the wrong member's profile unknowingly. Fix: the member's name as the h1 and page title, a "Not you?" link; if a picker stays for the bare public link, make it a labelled search with an announced result count and rows at least 44 px high.

Medium and low points, not detailed here: the OTP field (single labelled input, paste and autofill, announced expiry and lockout, a fallback when the cap is hit); the office map must not be required (typed address is the source of truth); focus to the success heading after submit and no false "you will be notified" promise; stacked banners folded into one status line; headings, fieldsets and persistent labels in the long form; a visible "Link copied" message and a selectable fallback when the clipboard is blocked.

How it was folded in: the points that do not conflict with the verdict are in the approved path (live-region autosave and alert, error summary and field-linked errors, keyboard crop, labelled replace controls, the member's name as the heading). The "Not you?" link goes with the First-Timer's identity change.

### Owner decisions, 8 Oct 2026 (binding)
- Accepted as the council proposed (First-Timer tie-break, 4 of 5 critics), plus the accessibility points above.
- Personal links are the default and the public picker is removed. The member is identified by name. OTP stays off for now.
- Latest relevant saved work is restored, including rejected edits. Every version is kept.
- Photos and the video are both stored and one mode is shown. Photos and logos are replaced, never removed.
- The normal form requires four fields only (first name, last name, company, display category).
- Showrunner edits for a member are deferred until member-code authorisation and audit recording work.

### Answers to the open questions in section 8
1. Photos or video, versus never removable: ANSWERED. Yes, keep both stored and show one. Switching never deletes.
2. Required fields at submit: ANSWERED. Keep four (first name, last name, company, display category).
3. Reopen a rejected submission pre-filled: ANSWERED. Yes. Open the latest relevant saved work, including rejected text and media.
4. Where the Showrunner gets the OTP: ANSWERED. The member reads it out at first, with the helper and purpose explained. Phone approval links are deferred.
5. Send links by email, WhatsApp share or copy: ANSWERED. Copy and share now. Email for usable addresses once delivery support exists. Bulk sending is deferred.
6. Does the status page stay: ANSWERED as deferred. Not unless a recurring weekly need is shown. If it stays, fix its states and make sure active members always have link access.
7. Delete the legacy upload and token endpoints: STILL OPEN as a question (the council did not address it). H07 already says to retire the legacy uploader; the draft default stands, to delete after checking that nothing calls them.

Still open or to do:
- Scope of product-tile hiding or removal: does "never removed" reach individual tiles? Not extended until the owner clarifies.
- What review time, or deck cutoff, may be promised to members after a submission, and which optional fields appear on slides. The 21:30 lock covers R&T numbers only.
- Exposed or forwarded link revocation and replacement (a follow-up; the identity change alone does not stop misuse while OTP is off).
- One accurate upload size limit (the hint says 100 MB, the server allows 1 GB), whether Submit waits for processing, and whether resume is supported.
- Whether an unchanged submission needs a review. Whether the decision email is supported and which address it uses.
- Showrunner interface and phone approval links, bulk email, automated WhatsApp or SMS notifications, a YouTube-link alternative, face-detection crop: deferred.

## 11. Unhappy paths added by the council
- First visit: no profile row or earlier submission. The personal link opens a usable form with an explicit "not submitted" state, with no admin Generate action needed.
- Member added by name but not in the official BNI list: explain the condition and give an admin recovery route. A member who has left, or becomes inactive while editing, gets an explanation instead of a raw 404, and archived history is kept.
- Wrong, forwarded or exposed link while OTP is off: show whose profile it is, how to get the right link, and define admin invalidation and replacement.
- Email and code (when OTP is on): missing, placeholder, outdated or inaccessible email (copy-link works now; code access later needs a named admin contact); delayed, missing or bounced code; wrong or expired code; the hourly cap; connectivity lost after verification. Show the next action and retry timing and keep context.
- Uploads: a large video on mobile data, a backgrounded browser, a call or app switch, lost signal; an upload that finishes but fails processing, or is still processing when the member submits or leaves; a wrong, unsupported, corrupt, oversized or unsafe file including SVG (existing media stays intact). Progress, safe departure and recovery are defined without repeating successful work.
- Media edits: no existing photo or logo, a failed replacement, an accidental file choice, an unwanted product tile. Adding, replacing and cancelling are distinct. Switching photos to video and back before submitting keeps both sets and the selected mode.
- Drafts: two devices or tabs, a stale autosave after another session submits, a mobile reload. Preserve competing work and recover from a sealed draft. Malformed existing values and obsolete fixed choices keep all work and show the exact field. Server-only validation errors still name the field.
- Submission: double-tap, offline submit, a 503 or a timeout after the server accepted. Check status and retry safely without duplicate replacement or repeated uploads. A member who submits without changing anything: define whether a review is needed.
- After a decision: rejected text and media followed by an interrupted correction, another device's edits or a newer approved version. Restore the relevant work without rolling back newer approved data. A missing or failed decision email, a member who never reopens the link, or an old email about a superseded submission: show the current status on reopening and expose delivery exceptions.
- Bulk send: zero eligible recipients, wrong destination mapping, duplicate activation or partial delivery. Report each outcome and offer copy links and failure-only retry.
- Showrunner: receives another member's code, mistypes it, loses authorisation mid-edit or retries a submission. Bind authorisation visibly, keep the work, and record actor, member, time and changes.
- Timing: a member who expects a submission after 21:30 to change this week's deck. Establish actual profile approval and deck timing before promising a cutoff.
- Access needs: a screen-reader user whose autosave fails; keyboard-only crop or logo placement; phone use at 200 to 400 percent zoom or large text with banners, the comparison view and the OTP dialog; session timeout or code expiry during slow input; a member with no email or a placeholder email (named contact, in-app route, and a path for someone who cannot use email); a wrong member's link announced; a Showrunner code read-out for a deaf or hard-of-hearing member (an alternative channel is needed); a 503 retry countdown that is announced; reduced-motion handling; drag-and-drop product ordering with a keyboard alternative.
