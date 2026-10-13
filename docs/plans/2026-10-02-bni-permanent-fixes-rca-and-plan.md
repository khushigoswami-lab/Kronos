# BNI permanent fixes: RCA and delivery plan

> **Status:** RCA and delivery plan. The owner has authorized carrying each fix through merging, deployment and live verification, with work progressing in parallel. This document revision records that instruction; application changes have not been made as part of the revision.
> **Date:** 2026-10-02, Asia/Calcutta.
> **TDD revision:** 2026-10-03. Exact source/test locations, 118 named scenarios and commands for all 19 requirements are in the [TDD implementation matrix](2026-10-03-bni-tdd-implementation-matrix.md). These are planned tests, not newly passed tests or application deployments.
> **Execution:** Run independent workstreams in parallel. Carry each ready fix through review, required checks, merge, deployment and live verification using the current repository release procedure. Further merge/deployment permission is already supplied. Resolve outstanding evidence and member-data decisions before the dependent change is applied.

**Goal:** Finish the previously requested BNI fixes, preserve the working recoveries, and make every completed change survive application replacement and ordinary chapter changes.

**Architecture:** Repair the existing chapter routing, seating, profile, layout, scoring and PPT flows. Store durable assets in source or the existing persistent uploads store, configuration in chapter settings, and approved member media in the existing approval model. Preview and downloaded presentations must use the same chapter, approved data and layout geometry.

**Tech stack:** Existing Next.js/React, React Query, Prisma/Postgres, XLSX, the Python PPT service, Vitest and native Playwright. No new framework is proposed.

**Spec:** The owner's requirements and decisions reproduced in this document, the seating recovery plan, and the weekly member media RCA. Proposed defaults are identified explicitly below; they are not described as previously approved decisions.

**Execution handoff updated2026-10-03:** use the [parallel delivery plan](2026-10-03-bni-parallel-execution-and-handoff.md), [profile preservation](2026-10-03-bni-profile-data-preservation-plan.md), and [broader sweep](2026-10-03-bni-broader-sweep-plan.md) alongside the TDD matrix. They add delivery leases, legacy-writer preservation and exact fixed-calendar billing rules; this chat remains planning only.

## 1. Current state and pending list

The live `bni.letsdoitsmartly.com` environment was checked during this planning pass. Health reports `4140c98a`, database connected. That is the merged seating and dashboard chapter-resolution release, MR308. The LT20 image is currently a direct replacement inside its running app container. MR309 is still Draft and unmerged; its CI validation passed, but its source changes are not live.

| ID | Issue | Current state | Remaining work / planning readiness |
|---|---|---|---|
| B01 | Seating selection, locks, shuffle, XLSX import | Permanent code repair deployed; existing draft remains damaged | Restore member identities from the reviewed workbook, then complete live seating and PPT checks. RCA complete; data decisions remain. |
| B02 | Correct chapter on every linked page | Dashboard/API chapter resolution deployed; public profile/scoreboard resolver still has the alias bug | Finish public URL resolution and verify all public callers. A tested correction exists in Draft MR309. |
| B03 | LT20 on the profile form | LT20 visible live through a direct image swap | Include the asset and profile branding in a durable release and verify replacement/reload. Source work exists in Draft MR309. |
| B04 | Vouchers module selection gives 404 | Later commercial audit reproduced selection failure as a client update-loop crash | Replace the module/chapter row and Checkbox toggle cycle with one controlled handler. No HTTP404 occurred in the reproduced case. See B14 in the additional RCA. |
| B05 | Red card at Weekly Presentation start | Reported issue remains open; downloaded deck has a concrete overlay defect | Match the reported card to its slide/object, then correct layout content or paint order. The exact reported object is not yet confirmed. |
| B06 | Clearly identify the current theme in the PPT editor | Open | Display the chapter, editing layout, applied layout and theme state clearly. Existing state can be reused; terminology and editor entry points need a final UI check. |
| B07 | Approved product photos/video consistently reach weekly slides | PPT generation and embedded video recovered through a stored layout correction; broader source repair remains parked | Finish media switching, upload retention, current preview data and correct asset typing. RCA and a local patch already exist; refresh against current `next` before using it. |
| B08 | Admin controls the 30-second video's placement | Open | Render the member's video inside the Admin-defined layout region. Depends on the weekly data/rendering contracts in B07. |
| B09 | Champion of the Month shows each photo and name cleanly | Open | Replace concatenated tied names/first-photo output with complete winner records and bounded pagination. RCA confirmed in the generator. |
| B10 | Admin toggle for Profile URL OTP | Open; current bypass is application-wide | Persist a chapter setting and enforce it in the form and server endpoints. RCA confirmed; policy/read-access details are specified below for review. |
| B11 | Traffic lights default to In progress with rolling periods | Open | Use rolling six-month windows consistently, default to current, and preserve selection across linked views. RCA confirmed in the UI and public scorecard code. |

There are **19 tracked work items with remaining work**, including related acceptance items. B01 and the dashboard part of B02 are deployed, B03 is live as a runtime hotfix, and B07 has an operational recovery. The original seven change requests are B04, B05, B06, B08, B09, B10 and B11. The additional requests are B12–B19; B14 extends B04 and B15 extends B06–B08.

### Additional requests, audited against the same live release

Detailed causes, binding decisions, changes and acceptance checks: [Isolation, billing, layouts and Showrunner RCA](2026-10-02-bni-isolation-billing-and-showrunner-rca.md).

| ID | Issue | Current state | Remaining work / planning readiness |
|---|---|---|---|
| B12 | Strict chapter isolation and Super Admin cache | Critical live gap: anonymous legacy PPT member endpoint returned188 profiles; role-conditional API guards and actor cache gaps also found | Mandatory active-user/chapter/action authorization, retire global legacy PPT flow, scope/reset cache and verify all denials. |
| B13 | Optional PPT setup service at ₹5,000 | Not present; normal catalog price is per member per tenure | Add one-time optional chapter service, available later, always excluded from vouchers; preserve separate payment/fulfilment audit and no recurring entitlement. |
| B14 | Flexible vouchers through Purchase Modules | Ordinary DB module scope works; selection crash, client/server drift and redemption races confirmed | Single authoritative quote/rule model with configurable scope/limits/dates; atomic reservations/redemption; protect setup fees. |
| B15 | Current PPT preview and linked Layouts editing | Per-slide link exists; Layouts Preview is disabled and preview/export resolver differs | Shared effective-layout/data resolver, originating slide context and saved/draft/applied preview with scope checks. |
| B16 | Cards and payment completion | Card listed in provider sessions; audited successful payments all UPI; two paid sessions still locally pending | Secure immutable-order settlement, signed webhook/reconciliation, recover existing payments and verify actual card success/failure. |
| B17 | Existing member's own Showrunner login | Provisioning exists, none assigned; write permissions and revocation incomplete | PPT capability preset, chapter enforcement and active-user lifecycle; approval disabled by default and Admin-delegated to VP/Showrunner. |
| B18 | High cart total reduced to ₹1 | Today's14:28 IST Kronos order used unrestricted FIXED_TOTAL1 TEST1RS; ₹22,200 became ₹1 according to its saved rule | Make quote/rule effect explicit and consistent through provider charge/audit; preserve arbitrary Admin-configured voucher scope and reconcile paid pending order. |
| B19 | Buy modules later after signup | Already live in chapter Billing: Kronos offers TL/PPT; test-kronos offers PPT, with enabled checkout buttons | Complete server eligibility, expired/owned states, configured voucher rules, payment activation and period/renewal handling; retain optional later setup purchase. |

## 2. Binding requirements and meaning of permanent

### Owner decisions already supplied

- Use native local commands and SSH. Do not use MCPs.
- Run the fixes in parallel. This supersedes the earlier request to work one by one. Independent investigations, implementations and verification may progress together; shared files and the live environment require coordinated integration.
- Complete each fix through merging, deployment and live verification. Do not stop at a local patch, Draft MR or passing validation pipeline, or request merge/deployment approval again for this authorized scope.
- Keep the detailed RCA and required-change write-up current. This revision updates the delivery plan before further implementation.
- Seating contains actual members only. `VISITOR`, `Vacant Category` and blanks produce no seating assignments or reservations.
- Selecting a member seated elsewhere swaps occupied seats or moves into an empty seat, provided both affected seats are unlocked.
- Only explicit person or role locks prevent shuffle. Import must not lock everyone.
- Shuffle includes all eligible active chapter members, including members not already in the draft.
- The member dropdown is complete and alphabetical by displayed full name.
- Dhaiwat Shukla stays at seat 1; Jigar Shah stays at seat 2.
- Profile branding uses the supplied LT20 image: `C:\Users\Administrator\Downloads\WhatsApp Image 2026-10-02 at 4.47.37 PM.jpeg`.
- Traffic lights default to **In progress**, with Past and Projected available. For an October 2026 current period: Past **Apr26–Sep26**, In progress **May26–Oct26**, Projected **Jun26–Nov26**.
- The video appears where the Admin places it. It must not expand itself to consume the full split-screen region.
- Champions must show both photo and name in a readable layout.
- Profile OTP toggle: **ON requires verification; OFF bypasses verification**.
- PPT setup is **₹5,000 once per chapter**, optional at purchase or later, and always excluded from vouchers.
- Admin-configured vouchers may cover one, multiple or all eligible modules with one/N/unlimited uses and optional validity; preserve that flexibility throughout quoting, charging and settlement.
- Showrunner uses an existing chapter member's own login. Approval is disabled for Showrunner by default; chapter Admin can delegate approval access to VP/Showrunner while retaining their own approval authority.
- Every new recurring-module purchase, including first signup and later purchases, is prorated by actual remaining calendar days in the fixed Apr–Sep / Oct–Mar six-month tenure (owner answer/clarification2026-10-03). Preserve configured full-tenure prices and existing paid periods; setup remains a one-time₹5000 charge.
- Chapter isolation is mandatory in API actions, nested resources, private exports/assets and browser account/chapter changes. Coordinate this repair before enabling new role access.
- All active released modules skipped at signup must remain purchasable later through chapter Billing/Purchase Modules. Preserve existing subscriptions and charge only the selected available lines.

### A completed permanent fix must satisfy all of these

1. Its behavior is in the maintained source, or its configuration/asset is in the existing persistent store. A change solely inside a running container is not complete.
2. The next application build and container replacement retain it. A schema or settings change has a documented existing-data/default treatment.
3. It works for the requested chapter and does not show another chapter's members, theme, draft or scores.
4. Relevant regression checks pass, followed by verification of the actual user flow. PPT changes require a downloaded PPT check, not only a preview screenshot.
5. The release receipt states what is live, the version, the data/configuration change and the rollback path.
6. No unresolved workbook row or omitted champion is silently treated as successful output.
7. The reviewed change is merged into the maintained release branch, deployed to the intended live environment and verified there. A release containing several fixes must provide a separate completion receipt for every included issue.

Delivery steps for each issue: reproduce the defect → establish the focused regression or appropriate artifact check → make the smallest durable change → verify and review → merge → deploy → verify the live user flow → record the result. These steps run concurrently across independent issues. Deploy a ready, verified fix without waiting for unrelated issues to finish. Closely coupled changes may share a release, with explicit acceptance checks and status for each issue.

## 3. B01 — Complete the seating recovery

### Confirmed RCA

- The client submitted nested `member`/`role` objects while the server expected flat IDs. Validation stripped the nested fields, and assignment replacement stored null member IDs.
- Empty chart positions were synthesized for display, but the editor refused to create an assignment at a missing position.
- The picker disabled already seated members, so move/swap did not exist. Role locking could clear the occupant; invalid empty locks could not be recovered.
- Import overwrote repeated seat numbers, skipped repeated identities, created ACTIVE placeholders and locked all imported rows.
- Shuffle derived capacity from sparse assignment rows rather than the complete physical layout, so it could silently omit active members.
- The picker used an incomplete roster page and surname ordering.

These code paths were repaired and deployed in MR308. The stored damage is a separate remaining task: a fresh read-only database check still found **65 draft assignments, all 65 missing their member ID**, with no published seating order for the audited chapters.

### Current workbook, replacing earlier counts

The workbook is still at the supplied Downloads path. Its current SHA256 is `d16bc712231da1d13f3a2f75cf2cdca0c95cedd185a83a89ec1000edde321750`, matching the latest release preview. That preview found **109 numbered positions, 7 excluded visitor/vacancy labels, 22 blank positions and 15 review issues**. The earlier 82-entry workbook description predates an external workbook change and must not be used as the current import manifest.

The latest unresolved rows are:

- Repeated head entries: Dhaiwat at 1/33 and Jigar at 2/72. Retain 1 and 2 as instructed.
- Existing-member identity selections: Myra (9), ABHISEK MANDHANIA (11), KINNARI (28), ARPI MAHESWARI (36), DOLLY (52), HEMANGI (63), DIYA (64), KRUNAL MACHCHAR (74), MEHUL DHAMELYA (79), BINNY (80), YASHPAL CHOVATIYA (82).

These are source names, not approved canonical mappings. In particular, do not substitute old importer-created placeholders. The old Vivek 8/20 and Abhisek 11/23 duplicate report must be rechecked against the current file; it is not the current conflict list. The reply “11 or 23 let them be” does not authorize choosing an identity or creating duplicate assignments.

### Required remaining work

- [ ] Recheck the workbook hash, current draft version, chapter roster and layout before apply.
- [ ] Resolve each outstanding name to one existing eligible member ID. Retain the original seat numbers and explicit head locks.
- [ ] Run preview again and require zero unresolved identity/duplicate conflicts. Save a manifest of accepted, excluded and resolved rows.
- [ ] Back up the current draft/layout; apply the manifest in the existing version-guarded transaction.
- [ ] Verify reload, empty-position assignment, move/swap, lock/unlock and the complete alphabetical picker.
- [ ] Verify shuffle includes each eligible ACTIVE member exactly once, preserves explicit locks and fails without saving if capacity is insufficient. Use a disposable verification draft if the imported arrangement is to be retained unchanged.
- [ ] Publish only the intended final draft; download a PPT and compare published member IDs/order with the seating-driven sections.

**Files:** existing `src/lib/seating/`, `src/hooks/useSeating.ts`, seating API routes and seating components. No further code rewrite is assumed. Fix any new reproducible defect separately from the data restoration.

**Completion:** a usable, persisted, members-only draft and intended published order; no null identities, duplicated members, hidden omissions or unwanted new roster records. The previous code-only release is not described as completing this data restoration.

## 4. B02 — Finish chapter resolution on public links

### Confirmed RCA and current status

The dashboard resolver previously searched both `kronos` and `test-kronos` in an unordered OR query. It could return Kronos1 for `/kronos/seating`; the provider then displayed that name while withholding the chapter ID because the slug disagreed. Stale requests and session callback changes could also overwrite or reload the chapter scope. MR308 repaired these dashboard/API paths.

`src/lib/public-token.ts` still has the separate unordered alias query. The live profile investigation reproduced `/profile/kronos` loading the **Kronos1/test-kronos roster**. It is a lookup defect; caching is not required to explain it. The public logo pages also passed the URL token instead of the resolved canonical chapter slug.

### Required durable change

- [ ] Resolve a real normalized chapter slug first, then an exact case-sensitive legacy opaque token.
- [ ] Preserve the historic `kronos1` alias only when no real chapter owns that slug; redirect it to the canonical `test-kronos` URL.
- [ ] Do not use `isReferenceChapter` to redirect an unrelated public URL to another chapter.
- [ ] Use the resolved chapter ID and canonical slug in profile, public scoreboard, individual scorecard, slip and public API callers.
- [ ] Preserve valid query parameters such as `period` during legacy-token redirects. Review each redirect caller rather than assuming its old redirect retains them.
- [ ] Check actual member ownership in both reads and writes; a member from the other chapter must return its existing 404 response.

**Files:** `src/lib/public-token.ts`, `src/lib/public-token.test.ts`, profile pages, public scoreboard/member scorecard pages, and callers found by searching `resolveChapterByToken`.

**Existing work:** Draft MR309 contains a reviewed resolver correction and profile canonical-slug changes. Its validation pipeline 2008 passed. It is unmerged. Refresh it against the current target and add any missing caller/query-parameter checks before release; do not assume the draft covers every public caller.

**Completion:** direct URLs, legacy tokens and the alias all load their intended chapter; a real `kronos1` keeps its own roster; lowercase alterations of opaque tokens do not become valid; refresh and linked navigation retain chapter/period scope.

## 5. B03 — Make the LT20 profile logo permanent

### Confirmed RCA

The public profile used bundled `/images/chapter-logo.png`, which was LT19. Neither audited chapter had a configured theme logo available to replace it. The immediate hotfix converted the supplied image to PNG without resizing/cropping and atomically replaced that file in `bni-tlr-app-313`.

The live asset now serves LT20, SHA256 `4ba1e6800afa162f84ddc64014ef36ecaa733de8f79852ac33b94f5ef2edb26e`; the selector and loaded member form were verified in Chromium. This planning pass rechecked HTTP200 and that same hash. **The app image still contains the previous bundled source asset**, so a fresh container can restore LT19. Existing browsers can also retain the old URL for its four-hour cache lifetime.

### Required durable change

- [ ] Put the supplied image in the maintained profile asset path, using a new filename/version to avoid the old cached URL.
- [ ] Use it on both the Kronos member selector and individual profile form, including the intended test-kronos clone.
- [ ] Use the resolved canonical chapter slug. Other chapters use their own configured logo; a real independent `kronos1` must not inherit Kronos branding.
- [ ] Include the asset in the built app image and verify it from a newly created container.
- [ ] Keep the current live replacement until the permanent version is active. Retain the old-image backup for rollback.

**Files:** `public/images/kronos-lt20.jpeg`, `src/lib/chapter-public-logo.ts`, both profile server pages, and focused profile-logo tests. These already exist in Draft MR309.

**Completion:** LT20 is visible at `/profile/kronos` and a loaded member form after container replacement, with the intended chapter data and the new asset URL. A source/image release receipt closes this item. This request does not automatically change PPT leadership logos or every other chapter's branding.

## 6. B04 — Vouchers module selection / 404

### RCA status: selection failure reproduced

The later commercial audit opened `/admin/vouchers`, created an unsaved voucher and selected Module & Chapter. Clicking Traffic Lights' checkbox replaced the editor with “Something went wrong” and React error185. The browser captured no HTTP404. This establishes a client update-loop crash for the reported selection flow; any distinct HTTP404 requires its own request evidence.

The module card's `onClick` and Checkbox's `onCheckedChange` both invert the same selection. Radix's hidden form input emits a bubbling click after controlled state changes; the row toggles again, repeating the cycle until React stops it. Chapter cards contain the same structure. Detailed evidence and the expanded Purchase Modules contract are in B14 of the [additional RCA](2026-10-02-bni-isolation-billing-and-showrunner-rca.md).

### Focused permanent repair

- [ ] Remove the second row-level state toggle. Associate a label with the Checkbox and assign the requested checked boolean through one controlled handler.
- [ ] Apply the same repair to module and chapter rows.
- [ ] Verify pointer/label/keyboard selection and deselection each update once, retain the editor and produce no React error185.
- [ ] Save/reopen a disposable verification voucher through the guarded workflow and verify persisted module keys. Cover any independently reproduced HTTP404 separately.

### Required behavior and bounded implementation

The intended module selection must remain on the correct voucher flow, retain each selected module key exactly once, save it, and restore it on edit. Route construction must use the identifier expected by the existing endpoint. Invalid/missing modules produce an inline explanation; valid modules must not reach an unrelated 404 page. Loading or authorization errors must not silently look like an empty module catalog.

**Files to inspect/change according to the reproduced request:** `src/app/admin/vouchers/page.tsx`, `src/hooks/useModules.ts`, `src/app/api/modules/`, admin voucher routes and the public voucher-validation route. Do not add a new endpoint unless the captured call shows that it is actually needed.

**Completion:** all three existing module options can be selected/deselected; checkbox and label each toggle once; saved/reopened selection matches; the originally reported flow no longer returns404; unauthorized access still returns its intended error. Voucher price/discount calculations remain covered by their existing tests.

## 7. B05 — Red card at the weekly section

### Confirmed evidence and remaining uncertainty

`ppt-service/slide_templates.py` invokes the dynamic builder and then calls `render_chrome` on the completed slide. That paints static layout shapes above dynamic content. The previously downloaded working deck has an empty red shape on its first weekly member slide, number 57, at `(x=0.5, y=6.2, w=12.333, h=0.6)` inches, late in the shape order. The weekly title is slide 56. This supports a footer-overlay defect, consistent with the existing weekly-media RCA.

The owner's “red card” has not yet been matched to a specific object or extra slide. A title background, footer overlay, video poster and an extra generated card have different fixes. The old failing MP4-as-image generation defect is already identified separately in B07; it must not be relabeled as this symptom without evidence.

### Required work

- [ ] Inspect the owner's actual downloaded deck around the weekly title/first member, identify the slide/object and compare its linked layout and active snapshot.
- [ ] If it is the overlay demonstrated above, paint background/static chrome before the dynamic fields and media; preserve any explicitly foreground objects according to the layout order.
- [ ] If it is an extra source card/slide, remove or disable only that identified card and preserve legitimate section titles and member ordering.
- [ ] If it is a poster/error fallback, fix that media path and poster creation; do not remove unrelated red brand accents.
- [ ] Check preview and export against the same resolved layout snapshot. Invalidate only the relevant preview/deck cache after the correction.

**Files:** `ppt-service/slide_templates.py`, `ppt-service/master_layout.py`, `ppt-service/templates_weekly.py`, affected layout data and PPT preview/export resolution. The existing media patch already changes paint order; inspect that overlap before creating a competing fix.

**Completion:** the identified unwanted card/object is absent in a newly downloaded PPT, while the title, first member, footer text, member count and video playback relationships remain correct. Record the exact before/after slide and object rather than using a generic “red card fixed” claim.

## 8. B06 — Current theme/layout visibility while editing

### Confirmed architecture; UI RCA still needs final observation

The editor has separate states: `activeId` for the layout being edited, `publishedLayoutId` from `activeMasterLayoutId` for the applied layout, and `ChapterTheme` for the chapter's colors/header/footer/logos. Local storage can reopen an editing layout. Selecting or saving an editor item therefore does not prove that it is the applied PPT layout. Existing rail decoration includes an active flag, and the toolbar receives the editing layout name; the problem is clearer identification across the editing workflow, not absence of all underlying state.

### Proposed UI behavior

- [ ] Keep the chapter name visible in the editor header.
- [ ] Show `Editing layout: <name>` and a persistent `Current PPT layout: <name>` with applied timestamp when available. Show `Not applied to PPT` for an editing layout that differs from the current applied layout.
- [ ] In the chapter-theme section, show `Current chapter theme`, the actual saved colors/assets and a preview. For an unsaved change, show `Unsaved changes`; after persistence, show `Saved`.
- [ ] Use a checkmark and text for the applied layout in the library; do not rely on border/color alone.
- [ ] Opening the editor from Slide Manager must identify that slide's effective linked layout. Keep a local editing selection from falsely changing the applied-state marker.
- [ ] Refresh the applied ID/snapshot only after the apply API succeeds. A failed save/apply must not display a successful state.

**Files:** `src/app/layouts/LayoutsEditor.tsx`, `components/EditorToolbar.tsx`, `components/EditorLeftRail.tsx`, `components/EditorRightRail.tsx`, `components/ThemeTab.tsx`, chapter theme/apply hooks, and Slide Manager editor-link entry points. Verify the exact components before the issue's implementation.

**Completion:** an Admin can tell which chapter/layout they are editing, which layout the PPT uses, and whether changes are saved/applied; these indicators remain accurate after reload, chapter switch and opening a different linked slide. No new theme schema is required merely to improve these labels.

## 9. B07 — Permanent approved weekly photos/video flow

### Confirmed RCA and recovery

The earlier investigation identified five defects:

1. A valid MP4 was inserted as `type: image`; Python tried `add_picture`, raised `UnidentifiedImageError`, and aborted generation.
2. Preview read shared historic `meeting_data.json` rather than current approved chapter profiles and did not select the requested weekly card reliably.
3. The legacy weekly renderer ignored linked slot positions and static shapes could cover generated content.
4. Clearing video/photos produced `undefined`, so JSON omitted the operation; approval retained the old opposite media mode and could violate the video/photos constraint.
5. Product uploads lacked a slot index, so an eight-photo batch shared a three-version bucket and deleted its own earlier files. Referenced approved/pending assets could also be removed.

The immediate recovery removed only the malformed static MP4-as-image element from the stored master document and active chapter snapshot. On 2026-10-01, authenticated generation/download produced a 285-slide deck; embedded H.264 videos on slides 105 and 218 passed decoding and had autoplay instructions. This is previous recorded evidence, not a fresh generation during this planning-only pass. Interactive PowerPoint slideshow playback was not exercised.

The layout correction is stored in the database and survives an app replacement. The faulty insertion/persistence/preview paths remain, so it does not prevent recurrence.

### Required durable work, delivered in small independent stages

- [ ] **Media save/approval:** serialize intentional clears explicitly; normalize older sparse pending submissions; approving a photo-mode replacement clears video and vice versa atomically. Pending/rejected submissions do not change the PPT's approved profile.
- [ ] **Uploads:** index each photo slot, prevent concurrent overwrites and keep files referenced by approved profiles/pending submissions. Do not implement destructive cleanup as part of this fix; specify safe later reference-based cleanup separately.
- [ ] **Asset typing:** video assets create media elements, images create image elements. Support existing misclassified video elements safely so one bad element cannot abort the whole deck; surface the warning.
- [ ] **Preview data:** use the same chapter-approved export payload and member order as deck generation; honor the requested card/page and interleaved power slots; never read another chapter's shared payload.
- [ ] **Rendering:** use linked fields, correct background/content order, preserve countdown behavior and create a real poster frame.
- [ ] Reapply only the relevant parked changes onto the current verified source. The dirty `weekly-member-media` worktree includes old seating changes and unrelated entrypoint edits; do not deploy it wholesale.

**Files:** profile payload/approval route, `src/lib/upload.ts`, PPT preview route, weekly generator, layout asset insertion, layout defaults/template fields, and `ppt-service/{master_layout,slide_templates,templates_weekly,theme}.py`.

**Completion:** a member uploads photos or a video → Admin approves → preview and downloaded PPT show that approved media. Verify an eight-photo batch, photo↔video switching, rejected/pending replacement, deletion, reload and two chapters. Inspect embedded media, relationships, autoplay and decoding; record an actual PowerPoint playback check separately.

## 10. B08 — Admin-defined placement of the 30-second video

### Confirmed RCA

The weekly video branch calculates `vid_left = LEFT_W`, width as the rest of the slide, and height as the slide less its bottom bar. It does not consume the Admin's product-media rectangle. A layout change can therefore be saved without changing the exported movie's bounds.

### Selected technical approach for review

Use one named `product_media` region in the existing weekly linked layout. This is the proposed implementation of the owner's allowed Layout-settings approach; a second independent placement setting or separate video subsystem is not needed for the first fix.

- [ ] Represent the region with `bbox {x,y,w,h}` in slide inches and the existing contain/cover fit setting. The same region can display approved product photos or video according to the approved media mode.
- [ ] Expose it in the Admin editor with move/resize controls, a label and a preview.
- [ ] Preview and exported movie use the exact saved bounds. Keep the countdown and next-presenter positions independent.
- [ ] Define first-use compatibility for old layouts: derive the current default rectangle once and show it for Admin review; once saved, it is authoritative. Missing/invalid bounds must never silently expand a custom video to the full panel.
- [ ] If `cover` is selected, use the existing media processing path to crop/prepare the video within the region; `contain` retains aspect ratio inside its bounds. Do not stretch it implicitly.
- [ ] Keep power-slot and Referrals/Testimonial media behavior covered when shared helpers change.

**Files:** layout document/slot schema (`src/lib/ppt/master-layout.ts`, template-slot/default metadata), editor slot/asset controls, weekly generator/preview and `ppt-service/templates_weekly.py`. Reuse B07's parked linked-region work after checking the saved schema and the current layout.

**Completion:** move/resize a region, save/reload, generate/download; the embedded movie's XML position and size equal the saved rectangle, and the poster/video play in that region. Verify contain/cover, small region, missing media and a legacy layout. Prove it does not cover member identity or timer fields.

## 11. B09 — Champion photo/name layout with pagination

### Confirmed RCA

The rules-based generator obtains tied winners and joins all their names with ` & ` into a single `name`. It takes the photo and company only from `top[0]`. The legacy `champion` template receives one person-shaped record, so tied names cannot have their own photos/cards.

There is already a `champions_auto` renderer for one person and small photo/name grids. It defensively truncates `members` to six; passing the entire winner list to it without pagination would silently lose winners. Designation-generated champions and rules-based monthly category champions must be checked as separate data paths.

### Proposed bounded design

- [ ] Return each winner as `{memberId,name,photo,company,achievement,value}`, keeping its own approved display name/photo.
- [ ] Preserve the current winner calculation: previous calendar month's PALMS, ACTIVE members, existing four metrics, all ties, and zero-valued categories omitted. Deduplicate by member ID per category if multiple imported rows can represent one member.
- [ ] Use a clean photo/name grid, **maximum six people per slide**, and split larger ties into additional pages. Do not concatenate names into one person card or cap the number of winners silently.
- [ ] Use a readable placeholder for a missing photo; keep that person's name. Preserve the existing approved crop settings where available.
- [ ] Keep achievement/category and month visible; deterministic full-name/member-ID ordering for ties makes pagination repeatable.
- [ ] Clamp `maxPerSlide` to 1–6, retaining smaller configured capacities. If `championsMaxSlidePages` is too small for all winners, emit every required page and a cap-overflow warning; do not silently discard tied winners.

**Files:** `src/lib/ppt/generators/rules-based.ts`, designation generator if shared, meeting/template dispatch metadata, `ppt-service/templates_champions.py`, and champion generator/renderer tests.

**Completion:** test 0, 1, 2, 6, 7 and 13 winners, long names, missing photos and tied category winners. Seven winners produce 6+1 cards; 13 produce 6+6+1. Every winner is present once per category with their own name/photo, and preview/export page counts agree. The TDD matrix specifies six per slide as the implementation default while retaining smaller capacities and all winners; this is not a claim that the owner previously chose six.

## 12. B10 — Persisted Profile URL OTP toggle

### Confirmed RCA

OTP behavior is controlled by a combination of build/runtime environment values and client state. Docker embeds bypass values. The form page derives a bypass prop; the client also checks `NEXT_PUBLIC_BYPASS_PROFILE_OTP`. The shared `checkOtp`/`verifyOtp` helpers accept `BYPASSED` unconditionally or bypass under the global environment flag. There is no persisted chapter-level Admin switch.

The current profile prefill GET also returns data without an OTP check. Showing an OTP modal alone would therefore not enforce the requested ON state. The same policy must govern the form and its relevant read/write APIs.

### Proposed policy and settings contract

- Add `requireProfileOtp: boolean` to the existing `Chapter.settings` JSON, validated by the chapter settings API. **true = ON**, **false = OFF**.
- Put the switch in the chapter Admin settings with the exact label `Require OTP for profile links` and clear ON/OFF text. Restrict writes to roles already authorized to administer that chapter.
- Implementation default specified in the TDD matrix: new chapters ON; existing chapters without an explicit setting OFF, preserving today's enabled bypass. Preserve existing explicit values, and let the Admin change the setting. Record this deliberate migration treatment; it is not a previously supplied owner choice.
- Introduce `getProfileOtpPolicy(chapterId)` as the server's single policy reader. Runtime settings override no longer depend on a client build flag; changes apply to the next request/reload without rebuilding.

### Required behavior

- [ ] ON: the individual form requires verification before prefilled/private profile data is returned or edited. Draft/read/status/upload/submission endpoints use the same member+chapter policy; retain the public member chooser unless the owner asks to restrict it too.
- [ ] OFF: open the profile directly, omit OTP-send requests, and permit the intended profile operations after existing member/chapter validation.
- [ ] OFF requires no fake OTP marker; ON rejects `BYPASSED` and every environment/client bypass, including direct API requests.
- [ ] For verified read access, use an expiring signed HttpOnly grant scoped to both chapter and member. The TDD matrix specifies atomic OTP consumption when issuing the grant, reusable draft/read access, and final submission consuming the grant's edit right with idempotent retry. Changing chapter/member cannot reuse the grant.
- [ ] Reject expired, reused and wrong-member/chapter credentials. If an already-open OFF form encounters the Admin switching ON, enforce the new policy server side and return the form to verification.
- [ ] Remove/retire the profile-specific Docker/client bypass constants as authorities. Do not change unrelated login OTP or the public scoreboard PIN.

**Files:** chapter settings schema/API/Admin UI; proposed `src/lib/profile-otp-policy.ts`; `src/lib/otp.ts`; profile server page and `ProfileForm.tsx`; public OTP send/verify routes; profile, draft, status and applicable upload endpoints.

**Completion:** persisted ON/OFF survives restart/redeploy and remains isolated between two chapters. Test both UI and direct API access, the fake bypass marker while ON, grant expiry/ownership, and toggling during an open form. Test email delivery with mocks until an actual delivery test is deliberately selected. Approval requirements remain unchanged by OTP being OFF.

## 13. B11 — In-progress default and rolling traffic-light periods

### Confirmed RCA

Three inconsistent behaviors are present:

1. The dashboard's default is `selectedEndMonth ?? latestMonth ?? currentPeriodMonth`, so imported Past data can override the required In-progress default.
2. Dashboard and public controls call `buildTenurePeriodEntries`, which labels October as Oct26–Mar27 and its next tenure as Apr27–Sep27. The requested periods are rolling six-month windows ending one month apart.
3. Public individual scorecards fall back to the latest available `MonthlyScore` when the requested one is absent and then derive the displayed selection from that fallback. A page can consequently show Past data after In-progress was requested.

`buildPeriodEntries` already implements adjacent end-months with rolling labels. Reuse it rather than changing the unrelated April–September/October–March tenure helpers used elsewhere.

### Exact period contract

Let `M` be the existing chapter-local current period from `getCurrentPeriodMonth`, including its meeting-day cutoff rules.

| Selection | Inclusive start | Inclusive end | M = October2026 |
|---|---|---|---|
| Past | M−6 months | M−1 month | Apr26–Sep26 |
| In progress | M−5 months | M | May26–Oct26 |
| Projected | M−4 months | M+1 month | Jun26–Nov26 |

The default is always In progress when no explicit valid selection is supplied. An explicit Past or Projected selection stays selected during drill-down/back/share/reload; changing chapter starts with that chapter's In-progress period unless the destination explicitly specifies a valid period.

### Required durable change

- [ ] Use one rolling-window helper for the dashboard report, public chapter scoreboard, public member scorecard, report drill-down/improvement modal, related colored summaries and traffic-light PPT consumers.
- [ ] Replace tenure-period controls in these flows with rolling entries. Keep genuine membership/billing tenure behavior unchanged.
- [ ] Remove `latestMonth` as the automatic selected default. Treat data availability as a separate state.
- [ ] Preserve `period=YYYY-MM` in links/share/redirects. Validate it against the allowed three windows; a malformed/stale value receives an explicit default/reset indication rather than silently selecting another stored score.
- [ ] Query/cache keys include chapter ID and effective start/end or selected period kind. A request from the previous chapter/period cannot populate the next view.
- [ ] Use the exact current-period score/partial data when available. Missing current data displays an honest In-progress empty/partial state; do not relabel a previous score as current. Use the existing calculator for any needed current-period recomputation.
- [ ] Projected uses the existing pace/projection calculator for the requested next rolling window and is clearly marked Projected. Preserve scoring rules, thresholds and historical monthly records.
- [ ] Reuse a single data/label contract in exported summaries and PPTs so a badge's color and displayed range refer to the same calculation.

**Files:** `src/lib/utils/period-utils.ts`, current-period helper/tests, `src/components/scorecard/`, dashboard traffic-lights page, public chapter/member pages, `useTrafficLights`, traffic-lights API, relevant report/member-modal consumers and `src/lib/scoring/projected-calculator.ts` where necessary.

**Completion:** with M=`2026-10`, all linked views show exactly the three requested ranges and default to May26–Oct26/In progress. Test missing October score, only September imported, December/January rollover, chapter-local meeting cutoff, chapter switch, explicit linked selection, and projected score/cache freshness. The implementation must inventory every traffic-light consumer before declaring “all linked pages” complete.

## 14. Parallel workstreams and complete release ownership

The owner's latest instruction supersedes the earlier sequential order. Progress all independent workstreams together, preserving seating as the highest operational priority. Start investigation, design closure and bounded implementation according to the evidence available in each stream. A missing decision in one stream must not stall the others.

| Workstream | Issues | Parallel scope | Integration dependencies |
|---|---|---|---|
| Seating | B01 | Reconcile the workbook, prepare the guarded restoration and run seating verification | Existing-member mappings and the intended final arrangement must be resolved before changing/publishing the affected data. |
| Authorization, public chapter and profile | B02, B03, B10, B12, B17 | Refresh chapter/logo work; close anonymous/role chapter gaps, scope cache, implement OTP and Showrunner/delegated approval capabilities | One owner coordinates shared guards/profile files. B12 must enforce boundaries before enabling new account permissions. |
| Commerce and vouchers | B04, B13, B14, B16, B18, B19 | Repair selection crash; complete optional setup/later module buying, configurable voucher quotes and secure payment settlement/recovery | Agree one line-item/order/redemption/period contract and ownership of checkout/schema files. Apply the common authorization guard before payment recovery. |
| Weekly media and layout editor | B05, B06, B07, B08, B15 | Identify the red object; implement editor visibility, approved-media persistence, Admin geometry and actual selected PPT preview | Coordinate shared layout/editor and renderer files. Preview/export use one resolver; B08 uses B07's media/region contract. Match the exact B05 symptom. |
| Champions | B09 | Build structured winner records, per-person photos and complete pagination | Can progress independently; coordinate shared generator/PPT entrypoints with the weekly-media owner before integration. Resolve the proposed capacity behavior. |
| Traffic lights | B11 | Inventory consumers and implement the shared default/window contract | Coordinate public redirect/query preservation with B02; preserve unrelated chapter settings and scoring rules. |

### File ownership and integration

- Use isolated worktrees based on the current target branch for concurrent source changes. Preserve existing dirty work and selectively reuse reviewed patches; do not copy a parked worktree wholesale.
- Assign one writer to each shared file. Agree interfaces for public chapter resolution, OTP policy, layout media regions and period selection before dependent code is integrated.
- Coordinate `src/lib/ppt/generators/rules-based.ts`, Python renderer entrypoints, profile pages/API routes and layout editor components explicitly. Separate implementation ownership or arrange reviewed handoffs when two issues touch the same file.
- Preserve unrelated keys when updating chapter settings. Concurrent OTP, scoring or layout changes must not overwrite each other's persisted configuration.
- Rebase or merge a ready branch against the latest target, resolve conflicts, then rerun the relevant checks for the combined result. Record which issue IDs a shared patch addresses.

### Merge, deployment and live verification

- The owner has supplied merge and deployment authorization for the requested fixes. Complete these steps as part of delivery without a further permission round.
- Use one release coordinator for the shared live environment. Implementation and verification preparation remain parallel; coordinate deployment operations so one release cannot replace another release or invalidate its live checks.
- Follow the existing required CI and release checks. If a check fails, fix or diagnose it and continue; do not label the issue complete while its release remains pending.
- Before replacing the app, confirm the permanent LT20 source asset is included in the release, or preserve and restore the verified runtime hotfix during the transition. An unrelated deployment must not silently bring the old logo back.
- Where a change spans the app and PPT service, deploy compatible versions and verify both services. Do not infer renderer delivery from the app health version alone.
- After each deployment, run the affected authenticated browser flow. For PPT issues, generate and download a fresh deck and inspect its contents, placement and media. Check chapter isolation and persistent settings/assets where applicable.
- Mark an issue complete only after its merge, deployment and live verification receipt is recorded. Keep a ready issue moving while unrelated RCA/data decisions remain open; identify any actual external blocker precisely.

Suggested issue status progression: **RCA in progress → scope ready → implementing → verified/reviewed → merged → deployed → live verified**. Record an explicit blocker alongside the current stage when evidence or an owner decision is missing. Grouped releases retain separate status and acceptance evidence for every issue.

## 15. Questions / evidence that genuinely remain

| Item | What remains | Consequence |
|---|---|---|
| B01 | Canonical existing-member mappings for the current unresolved workbook rows; intended final imported/shuffled arrangement | Do not guess identities or publish an unintended arrangement. |
| B04 | Selection crash now reproduced; any distinct HTTP404 still needs its own request evidence | Implement the confirmed controlled-checkbox repair without inventing a missing route. |
| B05 | Which slide/object corresponds to the owner's red card | The paint-order defect is known, but its relationship to the reported card is not fully established. |
| B06 | Verify the specified Editing/Current PPT layout/Saved/Applied labels at both entry points | Concrete UI assertions are in B06 of the TDD matrix; no additional approval gate is needed. |
| B08 | Verify the single product_media region, contain default and explicit Admin cover option | Concrete geometry/fit/legacy assertions are in B08 of the TDD matrix. |
| B09 | Verify six-per-page default, smaller capacities and complete pagination with cap warning | Concrete zero/tie/7/13-winner assertions are in B09 of the TDD matrix. |
| B10 | Verify existing-missing OFF/new ON migration and the chapter/member-bound grant | Concrete defaults/read/mutation/expiry assertions are in B10 of the TDD matrix. |
| B19 | Actual-day proration for fixed Apr–Sep / Oct–Mar tenures | Resolved by owner2026-10-03. Exact day counts, paise rounding and boundary tests are in B19 of the TDD matrix; preserve historical paid periods. |

B02, B03 and B11 have clear technical changes. B07 has a detailed existing RCA/local patch, but needs integration against current `next`. B01 needs data reconciliation more than another feature plan. B04's selection crash RCA is now confirmed; the exact B05 object still needs matching. B12–B18 decisions and evidence gaps are recorded in the additional RCA; the exact paid-order callback failure and actual card checkout remain technical verification tasks.

## 16. Verification and evidence ledger

### Source and operational evidence used

- Seating plan and verification: `.worktrees/seating-recovery/docs/plans/2026-10-02-seating-{recovery,verification}.md`.
- Deployed seating receipt: `.worktrees/seating-recovery/.superpowers/seating-recovery/release-verification.md`; this planning pass additionally wrote a read-only `live-plan-refresh-snapshot.json` beside it.
- Weekly media RCA and parked repair plan: `.worktrees/weekly-member-media/docs/audits/2026-10-01-weekly-member-media-rca.md` and its `docs/plans/2026-10-01-weekly-member-media-repair.md`.
- Previously verified downloaded deck: `artifacts/weekly-media-rca/Kronos1-working.pptx`. Its slide XML was inspected during this pass; no new PPT job was generated.
- LT20 hotfix receipt/browser evidence: `.worktrees/profile-lt20/.superpowers/profile-lt20/{hotfix-receipt,hotfix-browser}.json` and `verification.md`.
- Draft source work: MR309, source commit `3330a3e8f3df3d59f4b3c53878dc4b937e16dd76`, validated/unmerged.
- Current source checks referenced the deployed seating worktree (`4140c98a` release ancestry), rather than assuming the dirty root checkout represents the live app.

### Planning-pass limits

The live health/logo and seating database were refreshed. Voucher page/module listing and editor opening were checked without saving; the browser probe did not complete module selection, so it is not cited as proof that selection works. Traffic/champion/OTP/theme/video findings were traced in source; their fixes were not executed. The red rectangle evidence comes from the earlier downloaded deck; the owner's exact reported object still needs identification.

No new application fix, merge, deployment, workbook import, shuffle, publish or Admin toggle change was performed in this planning pass. Scratch evidence and this write-up were the only intended filesystem additions. Earlier plan status paragraphs that say “release pending” are superseded by the actual deployed seating receipt, not by rewriting history.

### Completion receipt required per issue

Record the issue ID, before/after reproduction, modified files/settings/assets, focused checks, relevant broader checks, deployed version, actual browser/PPT evidence, remaining limitations and rollback. Broad baseline test failures must be compared by name; do not claim a fully green suite when only focused tests pass.

### Review focus

- Exact chapter URLs and opaque tokens select the same chapter in UI, API and export.
- Missing data/media/photographs remain visible as honest empty states; no silent substitution or omission.
- Saved/applied theme state survives reload and points at the layout actually used by export.
- Per-chapter OTP policy applies to direct API calls and runtime setting changes.
- Container replacement retains the permanent logo and all approved persistent media.

## 17. Room for the next requests

The additional requests are recorded as B12–B19 in the linked RCA. Append further owner requests as B20 onward. For each, record the symptom/URL, expected behavior, reproduced cause or precise missing evidence, proposed scope, file/data owners, dependencies and completion checks. Keep priorities editable without renumbering existing items or treating proposed work as live.
