# BNI PPT Controlled Hotfix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Plan date:** 5 October 2026, Asia/Calcutta.
> **Status:** EXECUTING — the user authorized implementation and verification. Packets A/B are merged, deployed and activated; static packet C is activated. The current 250-slide editor/export workflow and targeted native PowerPoint checks pass. Final preservation is in progress; approved product-media playback and the missing Networking Education presentation remain explicit input holds.
> **Predecessor:** Existing BNI execution and accepted receipts remain in force. This is an additional PPT hotfix plan, not a restart or a claim that all PPT categories already pass.
> **Scope:** Ten PPT hotfixes in three independently releasable packets, followed by a whole-deck acceptance checkpoint. Includes the user's added deck-organization/naming and Champions heading requirements. No non-PPT release or schema migration is included.

**Goal:** Correct member layouts and assignment captions, Weekly/R&T previews/backgrounds/media/timers, and the incomplete Stats & Education section; give the masters useful names and prove the resulting downloaded PPT works without losing existing data or user layout edits.

**Architecture:** Reuse the current chapter-scoped generators, managed master documents, layout editor, publication/apply APIs and Python renderer. Resolve each member's picture and selected captions together, and make preview and export consume the same selected content and geometry. Recover missing static content into the owning chapter's existing configuration and asset references, with guarded application rather than wholesale replacement.

**Tech Stack:** Next.js/React, TypeScript/Vitest and Node tests, Prisma/Postgres, Python/python-pptx/pytest/FFmpeg, Playwright, native PowerPoint inspection and existing native GitLab/SSH release tools.

**Spec:** [Confirmed diagnosis](../../artifacts/bni-execution/20261005-ppt-user-issue-diagnosis-01/diagnosis.md), [actual 1–8-member reference assessment](../../artifacts/bni-execution/20261005-multi-member-reference-assessment-01/assessment.md), and the user's recorded decisions below. The [master execution plan](2026-10-03-bni-master-execution-plan.md) continues to govern preservation and release safety outside this narrower scope.

## Global Constraints / Hard Rules

1. **Continue the authorized execution.** The user subsequently instructed parallel implementation and verification. Root remains the sole live coordinator. Keep the existing active goal and recorded receipts; do not restart discovery or recreate the goal.
2. **PPT changes only.** Preserve all members, profiles, drafts, submissions, reviews, history, media, assignments, sponsor facts and legitimate paid/access state. No reset, seed, roster recreation, file pruning, hard chapter deletion or old database restore over current writes.
3. **Recover, do not restart.** Reuse the cited reference measurements, retained exports, completed checks and prepared source. Repeat a check only for relevant drift, changed rendering or an unresolved case.
4. **Preserve user masters.** Keep IDs, references, saved documents, crops, custom titles and deliberate background choices. Never overwrite a newer saved document from an older applied snapshot or historical PPT.
5. **One owner per file and one live coordinator.** Root owns shared contracts, schema decisions, integration, master/config activation and all release operations. Workers have isolated worktrees and declared paths; no delegated live writes.
6. **Native tools and existing authorized credentials only.** No MCPs. Never print or persist credentials. Keep private database/media/identity receipts outside Git.
7. **TDD for behavior fixes, proportionate review.** Reproduce each changed behavior with a meaningful failing assertion, then pass it and affected regressions. Use one material independent source review per packet; do not repeatedly audit accepted unchanged work.
8. **Keep required CI and authorization intact.** No skipped hooks, disabled tests/OTP/auth, fabricated approval or fabricated provider success. Protected profile media must come from actual approved data.
9. **Prevent staging exhaustion.** Reuse the existing capacity/OOM/disk guards. One heavy live generation at a time; stop scratch services when not needed, retain protected bytes, and never lower guards or prune live/profile volumes to force a release.
10. **Report the right layer.** Source fix, review, required CI, merge, deployment, activation and actual workflow acceptance are separate states. READY or HTTP 200 alone is not PPT acceptance.

## Review Focus

| Input or failure mode | Required behavior | Owning checks |
|---|---|---|
| Eight members with long names and roles/company details, or an incomplete final row | Preserve complete text and correct portrait/caption pairing; center incomplete rows; fit or paginate within the selected maximum | Task A1: all counts/modes, long-text and native text-bound checks |
| ROLE_TITLE with a deliberately blank sub-role, a missing portrait, or another chapter's assignment | Show the correct name and only permitted subtitle content; preserve existing blank semantics; use an honest placeholder and chapter isolation | Task A2: subtitle, identity and authorization regressions |
| Admin's newer unsaved/saved layout, custom white background, or custom header/footer | Unsaved preview uses the draft; save does not apply; application is deliberate and conflict-safe; intentional custom choices survive | Task A3, B2 and coordinator activation checks |
| Weekly/R&T page 2, last page, out-of-range page, approved video/photos or missing media | Same member/master in preview and export; consistent timer geometry; no silent media-triggered layout switch or another chapter's asset | Task B1 and B3: selected-card, media and geometry checks |
| Historical stats or an external education PPT with missing/foreign assets | Keep provenance/date; never invent current numbers; preserve valid inserted slides and report unavailable content specifically | Task C1–C3: chapter-scoped content, asset and final-deck checks |

## Decisions Locked

| Decision | Required result |
|---|---|
| Member counts | Support 1–8 independently of detail mode. The admin's per-slide cap is a maximum, not a rule that deletes extra members or forces eight-member slides to show names only. |
| Name arrangement | Count 1 uses a large portrait on the left with name/selected details on the right. Counts 2–8 keep each member's name and details immediately below that member's portrait. |
| Reference style | Retain the reference's prominent red member names, dark subtitles and portrait treatment. A logical paired card does not require drawing a white card rectangle. |
| Subtitle choice | Assignment settings determine role/company/category visibility. ROLE_TITLE must not leak company/category. Names remain shown by default, including blank-subtitle mode. |
| Heading | Slide title/heading is separate from each person's name and assignment subtitle. Renaming a master does not rename the slide or its members. |
| Body space | Use the available area after actual title/header/footer/branding reservations. Fewer members receive larger pictures. Portraits and captions do not occupy independently scaled aggregate grids. |
| Full text | No ellipsis, clipped company names or truncated member names. Fit text within the supported font policy; add a page when necessary. |
| Weekly and R&T | Separate editable masters. Use actual reviewed product media; trim video to the timer and distribute photos across that duration. |
| Video variants | Title + centered video; full-slide video with header/footer hidden; separate large branded variant; split video + text. Keep existing variants and deliberate choices. |
| Friendly names | Purpose + variant + capacity where applicable; readable chapter-owned names and categorized defaults. Generated hashes and “Recovered…” labels must not be the main selection experience. Preserve identifiable custom layouts. |
| Deck storage | Reuse chapter-owned ordered deck records and stable slide/master references. Store a meeting deck as an ordered deck, its reusable designs as masters, and the original/generated PPT files as versioned assets/outputs; do not flatten every recovered page into an anonymous master list. |
| Champions headings | Remove visible `(Page 1/2)` / `Page` continuation labels from Champions of the Month categories, including Referrals/Visitors and other tied-winner categories. Keep the category/month heading and every winner on however many slides are required. Internal pagination and unrelated configured deck numbering remain intact. |
| Chapters | Reusable defaults contain no Kronos member IDs or private assets. Chapter-owned configuration/media remains scoped to that chapter. |
| Paused interludes | Prepared optional chapter breaks are merged but undeployed. They do not count as accepted and must not enter this release unintentionally. |

## Hotfix List and Current Pass Evidence

**Current checkpoint, 5 October 2026:** The table below retains the original diagnosis and acceptance criteria. Current stage evidence is recorded separately in the [execution ledger](../../artifacts/bni-execution/20261005-ppt-hotfix-execution-01/ppt-hotfix-stage-ledger.json). Source review, merge, deployment, activation and actual acceptance remain distinct.

| Area | Current accepted evidence | Remaining |
|---|---|---|
| HF01/HF02 — member portraits and assignment captions | Deployed/activated; source-bound current output passes for 17 paired-member pages and 89 members, including all six Chapter Partners. Meaningful count/mode regressions and targeted PowerPoint rendering pass. | Final campaign preservation comparison. |
| HF03 — names and master editing | 27 meaningful activated renames; no active generated Recovered names. Current ordered deck references retained. Actual edit → unsaved preview → save without apply → apply → reload → generate → download passed; original layout/publication restored and all ten test accounts inactive. | Final campaign preservation comparison. |
| HF04/HF05 — Weekly/R&T pages and branding | Deployed/activated; 77 Weekly and 77 R&T source-bound cards, correct backgrounds and timer geometry. Current native samples pass. | Final campaign preservation comparison. |
| HF06 — approved product media | Existing approved-media generator/renderer retained. Two opt-in product-media variants passed independent review and required CI2129; MR354 merged b70e. Target CI2130 is running. Existing user masters remain intact. | Deployment, deliberate layout selection and genuine approved media playback. Viral successfully resubmitted; his legacy upload mapping/file and review are being checked before approval. |
| HF07/HF08 — Stats, Core Values, Purpose | Activated dated authoritative source content; current preview/export/source and targeted native checks pass. | Final campaign preservation comparison. |
| HF09 — Education | Actual exported Education hyperlink opens and renders its exact ten-slide source attachment in PowerPoint; file hashes unchanged. | Networking Education has no authoritative presentation asset. Preserve its assignees and do not invent content. |
| HF10 — Champions headings | Five current category/month pages preserve all twelve source winners, with no visible Page suffix. Current native sample passes. | Final campaign preservation comparison. |
| AC11 — current whole-deck checkpoint | Actual 250-slide READY/download passed, SHA256 `8911bbacbf0a9afeff7a7fc9c532deb6912b292d082b4bb111060247220378dd`. The extra page versus the retained 249-slide output is source-bound to the second Visitor Host Members page. | Full post-flow capture04 and scratch restore passed: 78 tables, 7074 rows, 15 off-host hashes, zero missing references, unchanged schema. Exact operational/media baseline reconciliation remains pending; HF06/HF09 inputs remain unaccepted. |

| ID / packet | Hotfix | Passing now, with limits | Confirmed gap / RCA | What must pass to close it |
|---|---|---|---|---|
| HF01 / A | Pair portraits, names and captions for all 1–8-member layouts | Actual reference layouts for all eight counts were measured and native-rendered; all 12 representative renders were inspected. Current assignment payloads retain distinct member facts. | The applied shared master has the exact old four-member, one-row photo/name regions. Six-member photos spanning 4.26 inches are compressed into 2.13 inches; captions are compressed separately. | All counts and partial rows retain pairing, useful picture size, full text and clear header/footer geometry in editor preview and export. All 15 affected enabled definitions are checked. |
| HF02 / A | Honor assignment subtitle settings, including single-member slides | Live roles provide authoritative display modes/caps; assigned members exist. Intentional blank sub-role behavior has an established contract. | Current President ROLE_TITLE preview leaks company/category. Typed cards select fields from the master rather than the effective assignment mode; role layouts force company and tie content to 4/6/8 caps. | ROLE_TITLE = name + configured role/sub-role only. Each other mode matches the table below for counts 1–8; no identity/order loss, stale labels or forced business fields. |
| HF03 / A, with B/C labels | Properly name every recovered layout and organize deck storage/selection | Core edit → unsaved preview → save without applying → apply → reload → export passed in retained live-15 acceptance. Existing category catalog and chapter-owned PptSequence/Presentation/MasterLayout models can be reused. | The main library exposes generated “Recovered…” names and malformed separators rather than useful deck/master organization. The user's newer Chapter Partners photo edit is saved but not in the older applied snapshot; its old independent caption region overlaps the enlarged photo area. | Every active recovered layout has a meaningful persisted name/group and traceable source; ordered decks retain stable references; reusable masters are distinct from slide content. No custom name/edit/ID/asset loss; correct selected/saved/applied state on reload. Save alone continues not to apply. |
| HF04 / B | Correct Weekly/R&T previews on every page | Retained export has 77 populated Weekly and 77 R&T cards. Fresh Weekly page 1 contains real member facts/timer. | Fresh Weekly page 2 is empty: serving GET looks for a suffixed key while generator cards live in base `_cards`; Python defaults to card 1. Prepared successor already contains a selected-card helper and must be reconciled. | Page 1/2/last show their actual card, selected master and content; invalid/out-of-range requests get a clear response; GET/draft preview and downloaded PPT agree. |
| HF05 / B | Restore intended Weekly/R&T background and chapter branding | Explicit per-slide backgrounds win over theme, which is valid for deliberate customization. Recovered reference backgrounds contain branding. | Applied Weekly/R&T documents explicitly select white; current chapter theme has no background/header/footer asset references. Typed slides therefore lose the intended reference/default branding. | Correct reference/default background in both lanes; edited chapter background/header/footer survive save/apply/reload/export; explicit custom white/color/image and true full-slide variants remain intentional. |
| HF06 / B | Keep selected master, media and timer geometry consistent | All 77 retained Weekly timer rectangles match, including seven missing-photo cards; earlier timer media/autoplay checks passed. Mixed timer sizes were **not** reproduced in that export. | Approved-media playback remains unverified. Current selected masters lack a member-media slot; requesting media can silently fall back to legacy rendering, whose video/photo timer sizes differ. | Photo/no-photo/approved-video/approved-photo-sequence use the selected layout and timer slot; preview/export geometry and real playback/duration/navigation pass. Label any unavailable approved-input case pending rather than claiming success. |
| HF07 / C | Populate Global, India, regional stats and Average Seat Value | Retained export proves slide ordering/headings; historical reference contains real source content. Empty-input rendering behaves as coded. | Current chapter configs/payloads have no figures or amount. The output is headings/“Per Annum” without content; no evidence of a renderer fetching current figures. | Authoritative current content, or explicitly dated historical source content, appears from chapter-owned saved config in preview/export. No fabricated current figures or cross-chapter fallback. |
| HF08 / C | Restore Core Values and Purpose & Overview | Historical reference includes seven Core Values and the Purpose slide. Fresh current previews establish the missing content precisely. | Core Values payload is empty; Purpose image is not configured and the enabled slide is omitted. | All seven intended values fit and appear; validated Purpose source asset displays in its intended place. Correct titles/backgrounds and chapter-safe asset ownership persist after reload/export. |
| HF09 / C | Connect Education Slot / Networking Education presentation assets | Current Networking Education assignees are present. The reference education PPT exists locally and contains ten slides. | Education asset references are empty: one slide is omitted, another shows “No presentation uploaded.” People layout also uses the HF01 path. | Verify the intended target for the actual uploaded/source PPT, render its pages once in the right order with valid images/content, keep current assignees, and preserve deliberately disabled slides. |
| HF10 / A | Remove Champions continuation-page labels | Existing tied-winner pagination/numbering and Champions geometry checks passed; additional pages preserve winners. | `rules-based.ts` explicitly appends `(Page categoryPageIndex/categoryPageCount)` to each Champions title. This is a presentation-label issue, not a reason to collapse tied winners. | Titles show category + month without visible page labels on first or continuation slides. Referrals/Visitors/1-to-1s/TYFCB tied winners, page counts, order and downstream numbering are unchanged. |
| AC11 / all | Whole-deck PPT acceptance after the fixes | Prior READY/download, Clubs counts/members, populated lanes and preservation receipts remain retained. | Existing successful download does not prove the new captions, paged previews, user edits, static content or actual product-media playback. | Retained-baseline comparison plus a real post-change downloaded PPT, targeted native rendering/playback and preservation checks. No unexplained blank body, omitted enabled content or introduced regression. |

### Naming and caption arrangement — explicitly included

**Member captions:** bind the portrait, display name, assignment/sub-role, company and category to the same member record. Preserve the stored full display name and actual company text; do not use old-deck names to match or rewrite live identities. Name styling and line placement follow the reference, with wider/taller text regions where its old narrow boxes overrun.

| Effective mode | Required visible content |
|---|---|
| ROLE_TITLE | Name + existing resolved assignment/sub-role only. Preserve the authoritative resolver's intentional blank handling; never invent a role. |
| COMPANY_INFO | Name + the existing company subtitle; retain the existing category fallback when company is missing. Any explicitly selected additional business field must use the same member and remain a business choice, not a forced role row. |
| COMPANY_ONLY | Name + company; no role and no category fallback. |
| MEMBER_NAME | Name only; no duplicate name as a subtitle. |
| BLANK | Name with no subtitle. |
| Non-assignment identity/recognition master | Name plus the explicitly selected company/category fields; do not invent an assignment. |

**Master names:** reuse the existing six categories: Opening & sections, Images, Video, Members & presenters, Clubs & recognition, Lists & numbers. Do not create one duplicate master per member/role or eight copies merely to express a configurable maximum.

| Family | Example friendly name / naming rule |
|---|---|
| Single member | `Members — Portrait + Name + Role` / `Members — Portrait + Name + Company` |
| Repeated members | `Members — Portraits + Assignment Details` with the selected `1–8 per slide` cap visible in its controls/summary. Fixed-cap custom variants may append `— 6 per slide`. |
| Recognition | `Recognition — Portraits + Company` / `Recognition — Portraits + Category` |
| Weekly | `Weekly Presentation — Member + Media + Timer` |
| R&T | `Referrals & Testimonials — Member + Scores + Media` |
| Statistics | `Stats — Global`, `Stats — India`, `Stats — Region`, `Stats — Average Seat Value` |
| Education | `Education — Core Values`, `Education — Purpose & Overview`, `Education — Presentation` |
| Video | `Video — Title + Centered`, `Video — Full Slide`, `Video — Large Branded`, `Video — Split With Text` |
| Existing custom layouts | Preserve the custom name; show in the appropriate existing/custom group with clear template compatibility. Retain recovered source documents and references. |

Rename only confirmed generated names with matching ID/revision/current-name guards. Remove malformed separators from those generated labels. Renaming must not change the document, asset IDs, slide keys, mapping IDs, actual slide titles or member facts. Catalog/template IDs remain stable so saved selections continue to work. If a user renamed a layout concurrently, preserve their name.

### Proper deck storage and library organization — HF03

This fixes the current organization using existing entities; it does not introduce a replacement storage service or a second slide editor.

| Thing being stored | Existing home | Naming/identity and behavior |
|---|---|---|
| Reusable chapter meeting deck | `PptSequence` | Example: `Kronos — Default Meeting Deck`. Preserve the current ordered SlideDefinition IDs; sections/slide labels describe their purpose. Reuse the existing sequence if present instead of creating duplicate default decks. |
| Individual logical meeting slide | `SlideDefinition` | Stable ID/slideKey, readable label/section and independent saved content. Reference its master by ID and retain the applied snapshot. The displayed heading remains editable independently of the library label. |
| Reusable slide master | `MasterLayout` | Meaningful purpose/variant name, compatible template/category, thumbnail and saved document. One shared structure may serve multiple logical slides; a shared master must not be misleadingly named after only one of them. |
| Manually edited deck | Existing `Presentation` / `PresentationSlide` | Preserve its named container, slide titles/order, master references and applied snapshots. Do not convert or overwrite existing manually edited presentations. |
| Original imported/reference PPT | Existing protected/owned asset storage and source manifest | Keep original bytes immutable with source filename/date/hash and a source-page-to-slide/master map. Original page numbers/hashes belong in provenance, not the primary master name. |
| Generated/downloaded meeting deck | Existing generation-job/output storage | Readable chapter + meeting date filename, distinct job/output identity and recorded source/master revisions. Retain earlier outputs; generating a new deck must not overwrite the historical reference or hide its receipt. |

Create an exact inventory of **all active generated/recovered layout names**, not just Chapter Partners. Determine purpose from actual referenced slide labels/template/variant and reference evidence. Persist useful names through existing authorized rename APIs; resolve chapter-name collisions with meaningful variant names rather than random hashes. If a recovered layout is referenced by several slide types, use an accurate reusable family name and describe its uses. Unreferenced/custom originals are retained and grouped; no automatic deletion or speculative deduplication.

The ordinary selection view shows category, friendly master name and compatibility/thumbnail; meeting deck order remains in the existing deck/sequence controls. Source/technical provenance is available as secondary detail. The preview must be tied to the selected master and actual slide, not an attractive but unrelated catalog thumbnail.

HF03 closes only when the persisted inventory has no unexplained active generated `Recovered...` or malformed names, reload shows the proper names/groups, every ordered deck reference still resolves, and a generated/downloaded deck retains the intended order and source identity. Intentionally user-authored names are preserved and explicitly distinguished from generated labels in that inventory.

### Count-specific arrangements to implement

| Actual count on page | Arrangement | Verified reference |
|---:|---|---|
| 1 | Hero: large portrait left, own name/details right | July page 4, President |
| 2 | Two large portraits, own captions below | July page 26, Double Diamond |
| 3 | One centered row of three | July page 42, Networking Education |
| 4 | One row of four | May 19 page 17, Visitor Host Members |
| 5 | Three + two centered | July page 25, Vilfredo |
| 6 | Three + three | July page 7, Chapter Partners |
| 7 | Four + three centered | July page 18, Visitor Host Members |
| 8 | Four + four, with selected details still supported | July page 20 roles; page 28 companies |

Reserve the actual caption height before determining picture/row size. These references establish arrangement, not a command to copy every old dimension: native measurements found 12 caption-box height overruns but no measured text/photo intersections above 0.015 inches. Improve text fit and use the full safe body area. If full text cannot fit, paginate without dropping a member; keep the configured cap and exact ordering.

## User Flow and Ease Checks

**Job:** A chapter admin selects a recognizable master, chooses the member details/cap or presentation content, previews it, then applies and downloads a usable meeting PPT.

| Step | Straight-line path | Reduction decision |
|---:|---|---|
| 1 | Open the slide's layout from Slide Manager; arrive in its category with the existing selection loaded | Automate context; avoid a second slide/chapter selection |
| 2 | Choose a named compatible master; for members choose cap/details, for Weekly/R&T edit the separate master | Default existing assignment mode and cap; defer media controls until that family needs them |
| 3 | Preview the unsaved change using actual assigned content; navigate relevant pages | Automate actual member data and page selection; no manual data copying |
| 4 | Save; apply deliberately when ready; reload and confirm the applied state | Keep Save and Apply separate; use their existing controls and clear status rather than adding confirmation screens |
| 5 | Generate and download the deck | One existing primary action and normal READY/download flow; automate truthful unavailable-content feedback |

Unhappy paths: empty assignment keeps an honest empty state, not fabricated names; missing portrait keeps the person's own name; missing required content identifies that slide/asset; loading/error remains recoverable; a foreign chapter/user receives no data or mutation authority; a concurrent saved document is preserved; unavailable approved media remains specifically pending. Existing custom white and full-slide choices must not be silently changed.

One bounded independent UX pass of representative member-facing PPT output is required by the repository process. Combine its material findings with the packet review; do not repeat it for unchanged samples or expand into cosmetic redesign. No new public/profile UI is planned.

## Locked Baseline and Evidence

These are recovered receipts, not newly refreshed release authorizations:

- Last actual serving receipt: `f9dfefe1ac52e1189f54b219d92540528ddbb145`.
- Prepared interlude source: `21f20bcb7aacc5b4bda14d1ec56a522b05c2a361`; merged successor: `8062bc9132bbc3dfa04ce6e2eeb8bd846121b325`. Target pipeline 2121 was canceled; deploy job 8683 has `started_at: null`. It never deployed.
- Current source inspection worktree: `.worktrees/bni-chapter-interludes-integration-20261005-01`. Do not implement against the older dirty root source.
- Reference: `C:/Users/Administrator/Downloads/BNI_Kronos_Meeting_2026-07-14_19-20-35/main.pptx`, 280 slides, 13.333 × 7.5 inches, SHA256 `7f717efb61f2d8ae1c99fe7a2935dc5f3d5f61fac228602f1cfbbfde2184bb4c`.
- Read-only live diagnosis batch: `G:/ProtectedCampaigns/BNI/20261003-master-01/ppt-user-issues-readonly-20261005-01`. Definitions, roles, masters, theme and six real preview PNGs are retained there.
- All-count reference artifacts: `artifacts/bni-execution/20261005-multi-member-reference-assessment-01/`; protected native renders/text measurements are in `G:/ProtectedCampaigns/BNI/20261003-master-01/multi-member-reference-renders-20261005-01`.
- Retained current export: `G:/ProtectedCampaigns/BNI/20261003-master-01/owned-managed-category-editor-live-15/actual-category-generated.zip`. It contains populated 77-card Weekly/R&T lanes and the incomplete Stats/Education output. Do not download it again.
- Separate accepted Clubs receipt has 234 slides and the retained exact tier/member/photo checks. Different deck totals come from different recorded flows, not permission to compare slide numbers blindly.
- Applied affected member master: `6e492c12-f929-4570-aa1a-31dfcb54e2ee`. Its saved photo edit is newer than the applied snapshot; preserve the saved document and record both states.
- Weekly master: `9661ae06-af5c-488c-a896-5f38a2ba13ef`; R&T master: `afdbc226-cd33-44bf-83f9-eb006bf8f7a5`.
- Latest execution continuity: `execution-ledger-r29.md` revision 60 and lease ledger revision 12 in `artifacts/bni-execution/20261004-p2-readiness-reconciliation-01/`.

### Task 0: Resume gate and packet isolation — coordinator only

- [ ] Record the user's explicit start instruction in the lease ledger; resume the existing objective only then, without creating a duplicate goal.
- [ ] Read the newest receipts/ledger and verify only drift: serving app/PPT/worker image SHA, target `next` HEAD, pipeline states, relevant master/definition revisions and staging capacity. Preserve every dirty worktree.
- [ ] Compare `f9dfefe1` with current `next`. Account for the merged-but-undeployed interlude packet explicitly. Base the release on a reviewed compatible target and ensure its actual diff contains only the approved release scope; do not reset shared history, bypass CI or deploy an older database. Keep unrelated releases held. If separation is necessary, prepare a reviewed reversible source-only change with existing interlude settings/data retained.
- [ ] Reuse the protected backup/restore receipts when their inputs remain current. Before live config/master application, capture and verify an updated paired DB/media backup if newer writes make the prior bundle insufficient; verify scratch restore and stop the scratch service. Never restore it over live data.
- [ ] Create new isolated packet worktrees from the reconciled authoritative base; record exact SHA and exclusive path ownership before writers start. No new live fixture is needed merely to repeat an accepted old check.

## Sequencing and Parallel Ownership

```text
User says START
       |
Task 0: root verifies drift, release scope, backup and contracts
       |
       +--> A: HF01 + HF02 + HF03 + HF10 --> review/CI --> merge/deploy --> apply/accept A
       |
       +--> B: HF04 + HF05 + HF06 --> review/CI --> merge/deploy --> apply/accept B
       |
       +--> C: HF07 + HF08 + HF09 --> review/CI --> merge/deploy --> apply/accept C
                                                             |
                                   AC11 final deck + preservation comparison
```

A is the first release priority because Chapter Partners and other assignment slides are visibly wrong. B/C prepare independently and may release when ready without waiting for the entire plan. Root serializes deployment and live application. A/B/C must each leave a working intermediate state.

| Owner / lane | Exclusive files or responsibility |
|---|---|
| Root, Tier 3+ | Contract decisions, exact reference geometry, shared `member-card-layouts.ts`, `master-layout.ts`, `managed-layout-catalog.ts`, `template-fields.ts`, `template-slots.ts`, `layout-defaults.ts`, shared editor controls, integration/CI, guarded naming/application and all live operations |
| AGY A, bounded Tier 1/2 | `types.ts`, assignment payload tests, `designation-core.mjs` only if the agreed contract requires it; `linked_layout.py` and its member-card tests after root freezes the contract. Separate narrow lease for the Champions title line/test in `rules-based.ts`; do not overlap its member-data regions with other writers. No B/C renderer edits. |
| AGY B, bounded Tier 1/2 | Selected-page preview tests/route, background resolver/tests, `templates_weekly.py`, `member_intro_media.py` and their tests. `slide_templates.py` narrow hook only under a root-transferred lease. |
| AGY C, bounded Tier 1/2 | `build-chapter-generated-slides.ts` config tests, `templates_misc.py` / education renderer tests, reference-content/asset manifest. No assignment mutation, shared catalog or media approval. |
| Independent review | Read-only exact packet diff/tests and representative output; report only concrete material findings. No source/live edits. |

Root keeps coordination and design decisions. AGY handles bounded implementation/test/extraction work through the existing native skill, with explicit model/scope/`changed_paths` checks. Do not spawn labor before the start instruction. If a worker result is empty or unsupported, reject it; investigate only that result rather than restarting all discovery. Shared catalog/editor edits are root-owned and serialized; packet branches must not overwrite each other's variants.

## MR-A — Member Pairing, Deck/Master Names and Champions Headings

**Branch/worktree:** `fix/bni-ppt-member-layout-hotfix` / `.worktrees/bni-ppt-member-layout-hotfix-20261005`.
**Goal:** Close HF01–HF03 for the affected member families in one atomic packet: payload field choice, repeated-card geometry and selected-master application must agree. Include HF10's narrow heading correction and its tie-preservation regression without delaying the larger layout repair.

### Files and interfaces

| Action | Exact path | Responsibility |
|---|---|---|
| MODIFY | `src/lib/ppt/member-card-layouts.ts` | Count-specific whole-card geometry, full-text fit policy, capacity independent of field choice |
| MODIFY | `src/lib/ppt/master-layout.ts` | Backward-compatible validation; remove forced company/4-or-6-only restrictions for the corrected member policy |
| MODIFY | `src/lib/ppt/types.ts` | Carry effective assignment mode and paired member caption fields; correct single-person leakage |
| VERIFY / narrow MODIFY | `src/lib/ppt/generators/designation-core.mjs` | Authoritative role mode, per-role cap, exact IDs/order and pagination |
| MODIFY | `ppt-service/linked_layout.py` | Render portrait/name/selected captions as one repeatable unit; no independent photo/name union transform for corrected masters |
| MODIFY, root only | `src/lib/ppt/managed-layout-catalog.ts` | Correct reusable member/recognition presets and friendly labels |
| MODIFY, root only | `src/app/layouts/components/EditorRightRail.tsx` | Existing cap/detail controls reflect the contract and show complete paired preview |
| VERIFY / narrow MODIFY, root only | `src/app/layouts/components/EditorLeftRail.tsx`, `src/app/layouts/hooks/useLayoutLibrary.ts`, `src/app/layouts/lib/bni-deck-sequence.ts` | Friendly grouped library, persistent rename/reload and existing ordered-deck context |
| VERIFY | `src/app/api/chapters/[chapterId]/ppt-sequences/route.ts`, `[sequenceId]/route.ts`, `src/lib/ppt/apply-ppt-sequence.ts`, `src/app/api/presentations/route.ts` | Reuse existing owned deck records/order; no schema or replacement deck manager |
| MODIFY, narrow lease | `src/lib/ppt/generators/rules-based.ts` | Remove only Champions visible page suffix; keep internal paging/tied winners |
| VERIFY | `src/lib/ppt/resolve-role-subtitle.mjs`, `src/lib/ppt/managed-layout-publication.ts`, existing save/apply routes | Retain blank-sub-role and save/apply/revision behavior |
| TEST / EXTEND | `src/lib/ppt/__tests__/member-card-layouts.test.ts`, `master-layout.test.ts`, `managed-layout-catalog.test.ts` | Count/mode/cap and compatible-document contracts |
| CREATE TEST | `src/lib/ppt/__tests__/assignment-member-caption-contract.test.ts` | Real `buildSlideData` single/multi-person field behavior |
| TEST / EXTEND | `ppt-service/tests/test_member_card_grid.py`, `test_linked_layout.py`, `test_linked_layout_source_bindings.py` | Actual exported shapes, pairing, full text and legacy compatibility |
| TEST / EXTEND | `src/app/layouts/components/__tests__/EditorRightRail.member-card-grid.test.tsx`, `tests/layouts-editor-flow.spec.ts` | Actual controls and save/apply workflow |
| TEST / EXTEND | `src/app/layouts/hooks/__tests__/useLayoutLibrary.save-contract.test.ts`, `src/lib/ppt/__tests__/apply-ppt-sequence.test.ts` | Persisted names and unchanged ordered slide/master references |
| TEST / EXTEND | `src/lib/ppt/__tests__/rules-based-champions.test.ts`, `ppt-service/tests/test_champions_auto.py` | Plain category/month headings with all tied winners and numbering retained |

**Consumes:** existing `buildSlideData(templateKey, members, roleName, displayMode)`, assignment IDs/order/cap, saved master documents and reference bounds. **Produces:** the same public generator shape with an explicit `roleDisplayMode` for assignment-driven content and each person's distinct `name`, `assignment`, `company`, `category`, `photo` and crop facts. A corrected typed member grid consumes those paired records and effective mode; legacy documents remain loadable.

Use the existing exported geometry/policy functions rather than a second algorithm. Root freezes the compatible optional policy fields and mode-to-visible-field mapping before Python/UI writers start. Never make company mandatory for ROLE_TITLE. The same resolved frame/visibility data drives the canvas and renderer; custom non-assignment identity layouts keep their explicit field selection.

### TDD-first task order

- [ ] **A1 RED:** Extend count/geometry tests for every count 1–8, cap 1–8, 11 members at cap 8, all incomplete rows, long names/roles/company/category, missing photo and full text. Assert expected row patterns from the table, centered final rows, no lost member IDs and no picture/caption/header/footer intersection beyond 0.015 inches. Run the focused tests; expect current forced capacity/independent-grid/full-text assertions to fail.
- [ ] **A1 GREEN:** Update the existing shared frame policy/geometry and Python repeated-card rendering. Remove truncation from the corrected path; reserve caption height and paginate when needed. Rerun the new cases and unchanged affected renderer tests.
- [ ] **A2 RED:** Add real `buildSlideData` tests for single and multi-person ROLE_TITLE, COMPANY_INFO with/without company, COMPANY_ONLY, MEMBER_NAME, BLANK and intentional blank sub-role. Assert the naming table, same member/crop, name present once, and no company/category under ROLE_TITLE. Confirm the current leakage fails.
- [ ] **A2 GREEN:** Carry and enforce the effective mode in both typed and relevant legacy member rendering. Keep current authoritative subtitle resolver semantics and role ordering; validate empty/unknown inputs without guessed labels. Rerun caption tests plus existing subtitle/member-payload tests.
- [ ] **A3 RED:** Extend catalog/editor/library selection tests: corrected members support all caps/modes; generated labels are readable and persisted; custom names and IDs stay unchanged; an ordered deck reloads the same slide/master references; changing a portrait region cannot strand its caption; unsaved preview and save-without-apply remain separate from published output.
- [ ] **A3 GREEN:** Use the existing library/deck controls and rename/save APIs. Prepare the full recovered-name inventory, meaningful rename manifest and source-to-deck/master provenance map; keep the current sequence ordering and custom presentations. Prepare a before/after activation manifest for the shared master and its 15 definitions; preserve newer saved geometry/crop/title edits and resolve the old overlap through paired layout. No live application yet.
- [ ] **A4 RED (HF10):** Add a real generator regression for a Champions category spanning at least two tied-winner slides. Assert every title is `category + month` without `Page`/`1/2`, all winner IDs/order remain, physical page count is unchanged and the next slide's numbering is unchanged. Confirm the current explicit title suffix fails.
- [ ] **A4 GREEN (HF10):** Remove that visible suffix in the generator; preserve category/month, existing metadata/planner and advisory-cap behavior. Rerun existing Champions accounting/renderer tests. Do not suppress winners, combine categories or delete continuation slides.
- [ ] Run the affected suite, type/lint/build and required CI; obtain one exact-diff independent review. Commit only owned files, with test evidence, and open MR-A against the reconciled target.
- [ ] Coordinator merges/deploys after all required jobs pass, proves serving images, then performs the guarded ordinary-admin edit/preview/save/apply/reload/generate/download and preservation checks below.

### Verification / HF01–HF03 and HF10 pass criteria

- [ ] Inspect the actual President, six Chapter Partners and Membership Committee output, plus count 2/3/4/5/7/8 representatives. ROLE_TITLE hides company/category; full names and selected subtitles remain paired and readable.
- [ ] Check all 15 affected enabled definitions: Silver Sponsor1, Chapter Partners, One Plus, Membership Committee, Visitor Host Members, Extended LT, Silver/Gold/Vilfredo/Double Diamond Clubs, Green Smiley, Mentors, Networking Education, Power Slot, Birthday Announcement. Empty source inputs stay honest. Disabled slides remain disabled.
- [ ] Check cap 8 with 11 assigned members: no duplicates/loss; the incomplete page uses count-appropriate larger/centered cards. Check caps 1–7 in isolated realistic fixtures, preserving order.
- [ ] Actual unsaved preview reflects the edit. Save without applying leaves the prior published slide intact. Apply changes only intended references; reload and actual download reflect the applied correction and friendly name. Restore only owned temporary fields with revision guards.
- [ ] All active recovered layout names are inventoried and meaningfully persisted; library grouping and the named ordered meeting deck reload correctly. Existing custom layouts/manual decks, IDs, source assets and order remain intact. New output has a readable chapter/date identity and a distinct retained job receipt.
- [ ] Actual Champions Referrals/Visitors and other applicable categories show plain category/month headings on every tied-winner slide, with no visible continuation-page labels. All winners, internal page boundaries and downstream numbering remain intact; unrelated configured deck numbering is unchanged.
- [ ] Native PowerPoint renders/text bounds and exported member/media IDs confirm full text, correct pairing, no overlap and preserved crop. Clubs tier/member/sponsor facts and all unrelated assignments remain equal to preflow.

## MR-B — Weekly/R&T Preview, Branding, Media and Timer Consistency

**Branch/worktree:** `fix/bni-ppt-presentation-hotfix` / `.worktrees/bni-ppt-presentation-hotfix-20261005`.
**Goal:** Close HF04–HF06 without reverting populated lanes or changing approved profile data.

### Files and interfaces

| Action | Exact path | Responsibility |
|---|---|---|
| VERIFY / reuse | `src/lib/ppt/presentation-interludes.ts` | Existing `selectPresentationPreview` from prepared successor; do not duplicate already reviewed page selection |
| MODIFY | `src/app/api/ppt/preview-slide/[slideKey]/route.ts` | GET/draft use the correct card/source/template and chapter-scoped selected master |
| MODIFY if needed | `src/lib/ppt/resolve-slide-background.ts` | Consistent default/reference inheritance with explicit custom-background precedence preserved |
| MODIFY, root only | `src/lib/ppt/managed-layout-catalog.ts`, `template-fields.ts`, `template-slots.ts`, `layout-defaults.ts` | Separate Weekly/R&T media slots, intended backgrounds/labels and compatible saved documents |
| MODIFY | `ppt-service/templates_weekly.py` | Selected master for media/no-media; one resolved timer slot; preserve lane-specific audio behavior |
| VERIFY / narrow MODIFY | `ppt-service/member_intro_media.py` | Duration, video trim/photo sequence, real asset/fit handling |
| VERIFY / narrow MODIFY under transferred lease | `ppt-service/slide_templates.py` | No silent selected-master-to-legacy switch; preserve ordinary-card/master dispatch |
| TEST / EXTEND | `src/app/api/ppt/preview-slide/[slideKey]/__tests__/route.test.ts`, `draft-route.test.ts` | Real selected page, draft master, permissions and range cases |
| TEST / EXTEND | `src/lib/ppt/__tests__/resolve-slide-background.test.ts`, `presentation-slide-background.test.ts`, `weekly-layout-media.test.ts` | Intentional overrides, defaults, approved media payload and lane separation |
| TEST / EXTEND | `ppt-service/tests/test_selected_member_masters.py`, `test_weekly_linked_layout.py`, `test_weekly_presentation_layout.py`, `test_member_intro_media_fit.py`, `test_master_layout_media_compatibility.py` | Actual media/timer/master geometry and compatible fallback handling |
| TEST / EXTEND | `tests/ppt-layout-preview.spec.ts` | Admin's actual unsaved/saved/applied multipage workflow |

**Consumes:** chapter-scoped generated base `_cards`, selected master, approved-profile media, timer duration and intended background policy. **Produces:** the existing selected-preview contract `{ data, sourceSlideKey, template? }`, resolved master background/media/timer rectangles and identical member selection in preview/export. Keep interlude configuration optional and independently held; fixing page selection does not grant permission to activate chapter breaks.

### TDD-first task order

- [ ] **B1 RED:** Exercise actual GET and draft preview handlers with page 1, 2 and last of both lanes, differing member facts, invalid page input, out-of-range and another chapter. Page 2 must select card 2, not an empty suffixed key or card 1. Preserve the existing interlude own-source contract when that helper is reused. Confirm failures on the serving implementation, or cite the already retained RED/GREEN successor evidence rather than manufacture a duplicate failure.
- [ ] **B1 GREEN:** Reconcile/reuse selected-card logic on both preview paths; return a clear existing-style validation/not-found response for invalid/missing pages. Rerun handler and existing preview/numbering regressions.
- [ ] **B2 RED:** Test default/reference background, explicit white, explicit image/color, changed chapter header/footer and all four video variants. The unintended typed white default must fail the reference/background expectation; deliberate white and true full-slide must pass unchanged.
- [ ] **B2 GREEN:** Correct default documents and prepare revision-guarded patches for the affected generated Weekly/R&T masters. Resolve owned background assets through existing publication/lookup rather than pointing every chapter at a Kronos private asset. Do not force branding over explicit user choices.
- [ ] **B3 RED:** Render the same selected master with portrait, missing portrait, video, photo sequence, missing/stale media and different lane durations. Assert identical resolved timer rectangle for that master, media confined to its slot, complete member details, and no silent legacy layout switch. Check video/photo playback duration and Weekly/R&T audio policy in the existing FFmpeg fixture.
- [ ] **B3 GREEN:** Add an optional member-media region to the two applicable masters and render media within the selected document. Use the same safe resolved timer slot in preview/export. Preserve existing no-media and full-slide variants; replace an unavailable media source with the established truthful fallback, not another member's content.
- [ ] Run affected tests and required packet gates/review/CI. Then coordinator merges/deploys, proves images, and activates only the reviewed affected documents through guarded existing save/apply flows.

### Verification / HF04–HF06 pass criteria

- [ ] Actual Weekly and R&T page 1/2/last previews show the right member and intended applied background; the exported corresponding pages match names, facts and master geometry.
- [ ] Edit background/header/footer/media/timer in each lane separately; perform unsaved preview → save without apply → apply → reload → generate → download. Prove the other lane and intentional custom/full-slide choices stay intact.
- [ ] Native inspection confirms timer size/position for normal portrait, missing portrait, product video and photo sequence using the same master. No claim that the retained 77-card export originally had mixed timer sizes.
- [ ] With legitimate approved input, check actual embedded video/photo sequence, duration, autoplay and previous/next behavior. Record media hashes and rectangle equality, not just movie tags or mock success.
- [ ] If no legitimate approved source exists, close the independent preview/background/no-media fixes and keep only the affected real media case pending. Do not fabricate approval, mutate member data or absorb the profile schema repair into MR-B.

## MR-C — Stats and Education Content Recovery

**Branch/worktree:** `fix/bni-ppt-stats-education-hotfix` / `.worktrees/bni-ppt-stats-education-hotfix-20261005`.
**Goal:** Close HF07–HF09 using valid chapter-owned content/asset references, not copied historical member facts or invented current statistics.

### Files and interfaces

| Action | Exact path | Responsibility |
|---|---|---|
| VERIFY / narrow MODIFY | `src/lib/ppt/build-chapter-generated-slides.ts` | Existing `applyGeneratedSlideDefinitionConfig` feeds saved static config to preview/export while protecting role-owned facts |
| VERIFY / narrow MODIFY | `src/lib/ppt/generators/data-driven.ts` | Keep current generated chapter/period statistics; do not replace them with historical static facts |
| MODIFY only for proved gap | `ppt-service/templates_misc.py`, `ppt-service/templates_education_slot.py` | Existing stats/value/Core Values and education rendering consumes recovered fields safely |
| MODIFY, root only, if needed | `src/lib/ppt/managed-layout-catalog.ts`, `template-fields.ts` | Compatible labels and existing editable fields for the affected content families |
| VERIFY | `src/app/api/chapters/[chapterId]/slide-definitions/[slideId]/route.ts` | Use existing authorized chapter-scoped content save; preserve unrelated config and revisions |
| TEST / EXTEND | `src/lib/ppt/__tests__/build-chapter-generated-slides-config.test.ts` | Own-chapter static values, overflow config, and protected designation facts |
| CREATE TEST | `src/lib/ppt/__tests__/stats-education-content-contract.test.ts` | Exact fields for stats, amount/label, seven values and education asset reference |
| CREATE TEST | `ppt-service/tests/test_stats_education_content_contract.py` | Actual exported values/text/geometry and valid source presentation pages |
| TEST / EXTEND | `ppt-service/tests/test_education_slot_template.py`, `test_misc_linked_bindings.py` | Existing education insertion/media/overlay and linked static content |
| CREATE protected receipt | `ppt-stats-education-recovery-<run>/source-manifest-private.json` under the existing protected campaign root | Source hashes/date/field provenance and proposed exact config/asset deltas; no private contents committed |

**Consumes:** existing chapter SlideDefinition `config`, validated owned image/PPT assets and the historical reference. **Produces:** existing template payloads (`stats`, `value`/`label`, `values`, image and `pptx_path` as applicable), with source/date provenance recorded in the protected manifest and ordinary editable chapter configuration. No schema change and no singleton shared chapter state.

### TDD-first task order

- [ ] **C1 source receipt:** Read the authoritative current main-setup/static config using authorized native access when execution resumes. Prefer current valid source; compare it with the July reference already assessed. For every stat/amount record its exact source and effective date. If only July values are available, preserve their historical date visibly; never label them current. Leave an irreducible ambiguous figure specifically pending and continue the other content.
- [ ] **C1 RED:** Test own-chapter saved Global/India/regional stats and seat amount into actual preview/export payloads, with current generated monthly stats unaffected and no chapter-B leakage. Where the pipeline already handles the fields, add a fixture/acceptance proof for the missing configuration rather than rewrite a working renderer or manufacture a failing code test.
- [ ] **C1 GREEN/config:** Prepare field-only config patches for the four affected slide definitions; implement only any actually failing pipeline/rendering behavior. Verify real generated shapes show every supplied figure/label and date, with full text/no blank amount.
- [ ] **C2 RED/proof:** Test seven values and Purpose image in the proper templates; prove the image bytes/asset reference from the legitimate reference/current setup. Extract the intended source image rather than screenshot-and-relabel unrelated content. Use the existing correct renderers when they already pass.
- [ ] **C2 GREEN/config:** Restore values and validated Purpose asset through existing chapter save/upload/publication paths. Keep reusable defaults free of chapter-private assets; no unexplained omission of these enabled slides.
- [ ] **C3 RED/proof:** Inspect and hash `presentations/slide_34_education_slot.pptx` from the supplied reference folder; confirm its ten pages and which intended education target it belongs to. Test valid insertion, absent/invalid/foreign source, source images and intentional disabled-slide behavior. Prevent inserting the same source twice into both education definitions by guessing.
- [ ] **C3 GREEN/config:** Set the correct existing owned asset reference(s); replace stale/empty placeholders with actual configured content. Preserve current Networking Education assignments and use A's corrected member layout when available. Keep deliberately disabled President Announcement/Traffic Lights definitions disabled.
- [ ] Root signs the exact source/config/asset manifest and runs guarded chapter save/readback, with no member/media approval or financial mutation. If code changed, required review/CI/merge/deploy precedes configuration acceptance; a data-only correction to already-serving supported behavior needs a reviewed manifest and the same preservation/user-flow gate, not an unnecessary code MR.

### Verification / HF07–HF09 pass criteria

- [ ] Global, India, regional stats, seat value, seven Core Values and Purpose show intended content in actual preview and downloaded output; all supplied figures have honest source/date status.
- [ ] Education pages appear once, in the correct section/order; images, titles and source content survive insertion and chapter overlay. Do not mistake a source's intentionally blank page for a missing-data failure.
- [ ] Current Title Sponsor/Networking Education members remain exact; intentionally disabled content stays disabled; generated period/business stats remain unchanged outside intended fixes.
- [ ] Save/reload content and generate/download through the actual chapter-admin flow. Compare unrelated configs, original profiles/media/history/financial references and all existing assets against preflow.

## Packet Commands and Required Gates

Run from the packet's own worktree. PowerShell commands are separate commands; inspect each exit code. Use existing pinned dependencies and isolated fixture configuration, never the live database for local tests.

```powershell
# A focused application tests
npx vitest run src/lib/ppt/__tests__/member-card-layouts.test.ts src/lib/ppt/__tests__/master-layout.test.ts src/lib/ppt/__tests__/managed-layout-catalog.test.ts src/lib/ppt/__tests__/assignment-member-caption-contract.test.ts src/app/layouts/components/__tests__/EditorRightRail.member-card-grid.test.tsx src/lib/ppt/__tests__/rules-based-champions.test.ts src/lib/ppt/__tests__/apply-ppt-sequence.test.ts
node --test tests/unit/resolve-subtitle.test.mjs tests/unit/resolve-role-subtitle.test.mjs tests/unit/build-slide-data-member-name.test.mjs
python -m pytest ppt-service/tests/test_member_card_grid.py ppt-service/tests/test_linked_layout.py ppt-service/tests/test_linked_layout_source_bindings.py ppt-service/tests/test_champions_auto.py -q

# B focused application/render tests
npx vitest run "src/app/api/ppt/preview-slide/[slideKey]/__tests__/route.test.ts" "src/app/api/ppt/preview-slide/[slideKey]/__tests__/draft-route.test.ts" src/lib/ppt/__tests__/resolve-slide-background.test.ts src/lib/ppt/__tests__/presentation-slide-background.test.ts src/lib/ppt/__tests__/weekly-layout-media.test.ts
python -m pytest ppt-service/tests/test_selected_member_masters.py ppt-service/tests/test_weekly_linked_layout.py ppt-service/tests/test_weekly_presentation_layout.py ppt-service/tests/test_member_intro_media_fit.py ppt-service/tests/test_master_layout_media_compatibility.py -q

# C focused tests if a code gap requires changes
npx vitest run src/lib/ppt/__tests__/build-chapter-generated-slides-config.test.ts src/lib/ppt/__tests__/stats-education-content-contract.test.ts
python -m pytest ppt-service/tests/test_stats_education_content_contract.py ppt-service/tests/test_education_slot_template.py ppt-service/tests/test_misc_linked_bindings.py -q

# Packet pre-commit / required release checks
npm run lint
npx tsc --noEmit
npm run test:unit
npm run test:node
npm run build
python -m pytest ppt-service/tests -q
```

Run Python tests with the existing verified FFmpeg/isolated environment; if imports expect `ppt-service` as cwd, run there and remove that path prefix. Tests containing bracketed path segments must resolve to the named file; verify the runner did not silently select zero tests. Run UI specs with the existing isolated chapter/admin fixtures, not production credentials. Broaden or repeat only for changed files, rebase drift, failures or required CI. Existing tests for unaffected behavior stay intact; if a test encodes the confirmed defect, document the corrected business contract rather than weakening its assertions.

Every source packet needs exact-HEAD independent review, green required source and target CI, merge-SHA confirmation and current serving-image proof before activation. Reuse the existing release/rollback scripts; seed/cleanup/migration jobs remain out of scope. Do not run destructive convenience package scripts.

## Activation, Preservation and AC11 Whole-Deck Acceptance

The coordinator's before/after manifest records exact IDs, revisions, config patches, documents, references and owned asset hashes. The existing authorized UI/APIs remain the normal path; any guarded maintenance operation must provide equivalent revision/authorization checks. Apply only the selected reviewed changes, with conflict-safe field restoration for temporary tests.

- [ ] For each release, record separate source/review/CI/merge/deployment/activation/acceptance receipts; maintain execution, lease and release ledgers.
- [ ] Reuse accepted Clubs counts `5/2/5/2/0/1`, exact tier/member/photo facts and sponsor-import preservation. Zero Triple Diamond is legitimate. Test changed layout output without rewriting those facts or repeating the already successful old download.
- [ ] Before activation, capture current relevant rows/documents/media and a verified recoverable DB/media bundle where required. After flow, prove no original protected row/reference/file disappeared and no unrelated business value changed. Enumerate only expected layout/config/generated-job/operational-numbering deltas.
- [ ] After each changed deployed renderer, use one controlled ordinary-admin generation/download for that release. A final generation is needed only if the final state has not already been accepted by the newest packet's real export. Do not generate repeatedly for old historical failures.
- [ ] Match preview and export by stable slide key, member ID/content and page, not historical page number alone. Inspect every affected enabled category and the formerly empty Stats/Education and Weekly/R&T ranges in the resulting current deck.
- [ ] Confirm full member/detail text, count-specific photo size/pairing, selected backgrounds, media, timer geometry/playback, correct education insertion, no unexplained blanks, Champions pagination, slide order, chapter titles and unchanged unaffected output.
- [ ] Use native PowerPoint read-only rendering/playback for representative actual slides and exported XML/relationship/media checks for the complete deck. Never save over the reference PPT.
- [ ] Compare unaffected semantic slide content/geometry/media hashes with retained baseline. ZIP timestamps/relationship serialization do not by themselves indicate a regression; unexplained member/content/media/layout changes do.
- [ ] Clean up only owned temporary accounts/layouts/config fields through existing guarded cleanup, retaining histories/media receipts. No broad deletion or profile-file cleanup.
- [ ] Close only hotfix rows whose actual criteria pass. Preserve explicit pending approved-media/current-stat-source cases and continue unaffected work. The broader BNI goal cannot be marked complete from this PPT plan alone.

## Rollback and Release Safety

Use the already repaired release/rollback path with exact validated serving image identities and health/capacity checks. A bad packet triggers a reviewed `git revert <that-packet-merge-sha>` and required CI/deployment, or the existing compatible image rollback mechanism when immediate recovery is required. Record the real SHA in the release receipt; do not invent it while planning.

For layout/config activation, retain the preimage and compare-and-swap only that packet's changed fields/references when their current value still matches the packet's postimage. If another user saved after activation, preserve their edit and reconcile from current evidence. **Never roll back the live database or media volume** to undo a PPT source/layout change; newer submissions and history must survive. An inserted asset is retained even if its reference is reverted.

## Specific Holds and Exclusions

| Hold / exclusion | Effect on this plan |
|---|---|
| Viral Shah's real pending product-video approval returned 500 and rolled back due to a MaritalStatus enum/String mismatch | Actual approved-product-media acceptance is pending for that input. No approved media/history was fabricated. The non-PPT schema repair remains held; do not silently include a migration here. Other legitimate approved sources may be used if actually present. |
| Photos-only product media | Needs a genuine reviewed source for final real-input acceptance. Isolated synthetic fixtures prove rendering only and must be labeled accordingly. |
| Historical July statistics | Source is known, current validity is not. Recover authoritative latest main-setup content where available, or display the historical date explicitly. Do not publish invented “current” numbers. |
| Prepared chapter breaks / Power Slot / FFF interval feature | Merged, not deployed, no actual acceptance. Preserve prepared work/settings and isolate the release scope. Do not activate it as a side effect of these fixes. |
| P2/P3, billing/OTP/roles/bulk/seating/Traffic Lights period fixes | Outside this controlled PPT hotfix plan and release lane. Their existing receipts/work remain preserved. |

## Execution State / Completion Record

Current evidence supersedes the original waiting state. The [stage ledger](../../artifacts/bni-execution/20261005-ppt-hotfix-execution-01/ppt-hotfix-stage-ledger.json) retains exact source, CI, merge, deployment, activation and acceptance receipts separately.

| Packet | Source/review/CI | Merge/deployment | Live activation | Actual acceptance |
|---|---|---|---|---|
| A / HF01?HF03, HF10 | Reviewed CLEAR; required MR2122 and target checks passed | MR350 merged bab31; deploy8693 passed, later superseded by current F91 images | CAS03 passed: 29 masters, 17 applied snapshots, current sequence retained | Current250 source-bound member/naming/Champions checks and complete editor workflow passed; final campaign comparison pending |
| B / HF04?HF05 | Reviewed CLEAR; required MR2124/target2125 passed | MR351 merged869b; deploy8703 passed, retained in F91 | Two affected default backgrounds corrected; custom choices retained | 77 Weekly +77 R&T pages, backgrounds, timers, page previews and native samples passed |
| B / HF06 media choices | Exact3paths84ef, independent9+18+8 tests passed; required MR2129 passed | MR354 mergedb70e; target2130 running, deployment pending | Pending deliberate media-master selection | Viral real resubmission passed; genuine video mapping/file/review and live media PPT acceptance pending |
| C / HF07?HF09 | Reviewed data-only source recovery; existing renderer retained | Source deployment unnecessary for retained renderer | Seven source-bound configs, ten assets and display-fit corrections applied | Stats/Core/Purpose and exact ten-slide Education attachment passed; only Networking Education source missing |
| AC11 available-source deck | Exact current250 request/export and native checks passed | F91 serving images verified | Original editor test changes restored; all ten owned fixtures inactive | Available-source flow passed. Full postcapture/scratch/schema passed; exact baseline operational/media comparison pending. Full goal remains active |

Do not repeat an accepted check without relevant changed source, drift or unresolved evidence. Product-media playback and missing Networking Education remain specific acceptance holds.

## Required Reading and Resume Prompt

- Confirmed diagnosis and actual reference assessment linked at the top; their protected render/export receipts.
- `docs/AGENT_EXECUTION_GUIDE.md`, `docs/DEPLOYMENT.md`, `docs/process/uiux-track-c.md` and existing master preservation plan. Current user scope/actual target receipts override stale host/main-branch examples.
- Writing-plans discipline for this document; when execution is authorized use isolated worktrees, systematic debugging, TDD, meaningful independent review and verification-before-completion. Use `agy-subagents` for bounded Tier 1/2 labor and applicable frontend/UI skills for actual editor changes. Use only available skills, not nonexistent tool names.
- Latest execution/lease/acceptance ledgers; never edit memories without a separate explicit user request.

> After the user explicitly says to start, execute `docs/plans/2026-10-05-bni-ppt-controlled-hotfix-plan.md`. Preserve current receipts and dirty work; perform Task 0 drift/scope checks without restarting discovery. Prioritize packet A, prepare B/C in parallel with exclusive file ownership, use AGY for bounded Tier 1/2 work and keep decisions/shared contracts/live releases with root. Release each ready PPT packet through required CI/review/merge/deployment/guarded application and real acceptance; retain specific input holds and all protected data. Stop claiming a hotfix is done until its row's actual preview/export/preservation criteria pass.

## Planning Self-Review

- [x] Member names/captions and friendly master naming both have explicit requirements and owners.
- [x] All recovered layouts/deck organization are inventoried, persisted and reference-safe; Champions page labels are removed without losing tied winners or internal pagination.
- [x] All counts 1–8, all existing subtitle modes, intentional blank semantics, full text, actual crop and cap/pagination are covered.
- [x] Weekly/R&T data-page mismatch, background precedence and media-triggered timer/master fallback are separately tested; unproved mixed current timers are not labeled reproduced.
- [x] Whole Stats/Education section includes values, Purpose asset, current assigned people and actual external education PPT, with provenance/disabled-state checks.
- [x] Saved user work, merged-but-undeployed source, chapter isolation, staging capacity, protected backup/restore and post-flow preservation are accounted for.
- [x] Existing passing evidence is separate from future completion; approval/schema and genuine media/provider input are not fabricated or absorbed into scope.
- [x] This document authorizes no implementation before the user's start instruction.
