# BNI default roles and bulk slide linking: RCA and implementation plan

**Date:** 3 October 2026, Asia/Kolkata. **Mode:** planning only. **Business IDs:** B20 default roles; B21 bulk slide linking. No application, database or live changes have been made for these features.

**Goal:** Give every newly created chapter a complete, centrally configured role set; make suggested PPT slide linking a reviewed batch operation with sensible template defaults.

**Architecture:** Immutable platform default versions copied into chapter-owned records at creation. Existing chapters remain independent. A shared chapter-authorized mapping service powers individual edits, batch suggestions, preview and atomic apply. Keep the current Next.js/React Query/Prisma/Postgres/Python rendering stack.

**Sources:** [Role research](../audits/2026-10-03-bni-role-defaults-research.md), [linking research](../audits/2026-10-03-bni-bulk-slide-links-research.md), [current sweep](../audits/2026-10-03-bni-sweep-findings.md), [delivery handoff](2026-10-03-bni-parallel-execution-and-handoff.md), [profile preservation](2026-10-03-bni-profile-data-preservation-plan.md). Audited `b5d5571e` has the same source tree as live `4140c98a`; revalidate before implementation.

## 1. Fixed requirements and launch input

1. All new chapters, including normal signup, receive the full active default set. They start with empty member assignments.
2. Super Admin can add, rename, reorder, enable/disable or remove defaults and configure holder policy, frequency, display mode, limits and portable slide mappings.
3. Publishing creates a new default version. Only chapters created afterward consume it. Existing role IDs, assignments, layouts, slides and profile data remain untouched.
4. Existing chapters manage their own roles: deactivate/reactivate locally, or remove assignments and then delete an unused inactive role. Preserve assignment history. Background repair never resurrects intentionally removed roles.
5. Role definitions do not provision users, attach members, grant chapter access or automatically delegate profile approval. B17 retains explicit Admin-controlled approval delegation.
6. Slide suggestions remain suggestions until Apply. Show all eligible suggestions, permit bulk selection and compatible template assignment, preview the reviewed result, and commit selected links together.
7. Existing mappings are skipped by default. Replacement is explicit per role and shows exactly what will be removed/added. A slide owned by another role is a blocker, never silently transferred.
8. Every chapter-bound request uses the shared live chapter/action guard and same-chapter nested ownership. No client cache or query parameter can grant access.
9. No deletion/rotation of Kronos members, approved profiles, draft/pending submissions, tokens, media or history. P01–P18 applies to schema, services, consumers and every release.

**Initial default source, resolved by the owner:** **copy all roles currently configured in the exact canonical Kronos chapter**. The built-in27-role catalog is evidence of today's code behavior, not the chosen V1 source. Capture the current role count at execution; do not infer a current55-role count from an older transfer receipt. No further source-choice approval is needed.

The execution coordinator freezes a sanitized V1 manifest of role definitions and portable mapping metadata, with source chapter ID resolved by exact slug, capture time, count and digest. No assignees, member IDs, profile/media payloads, accounts or credentials go in it. Include every role in the selected source and enable the initial copies, as requested; defaults can be reduced before later chapters are created. Existing chapter active/inactive states are unchanged. Resolve invalid/duplicate/nonportable mappings in the reviewed draft before publishing V1; never silently drop them. No role import occurs during this planning pass.

## 2. B20 RCA: what already works and where it fails

| Current path | Actual behavior | Cause / required change |
|---|---|---|
| Admin chapter creation | Transaction seeds all 27 static roles, 37 mappings. | `api/chapters/route.ts:101–130` calls `seedDefaultRoles`; replace with active-version copy. |
| Normal public signup | Wizard sends `skipLtSetup:true`; creates zero roles. Other inputs create only the first `ltRoleCount` catalog entries. | `SignupWizard.tsx:65–78`, `public/signup/checkout/route.ts:45–72`, `role-defaults.mjs:356–367`; role provisioning must not depend on assigning LT members. |
| Supporting chapter/access healing | Zero-role chapter is automatically reseeded. | `chapter-access.ts:218–231`, `me/chapter-access/route.ts:181–187`; remove automatic role restoration. Zero can be intentional. |
| Assignments “Add missing default roles” | Re-adds any missing static slug, including locally deleted roles. | `seedRoleDefaults.ts:65–83`; retire static reseed action and helper. |
| Local deactivation | Role record/UI changes; some PPT, sponsor, slide-health/counting and authorization consumers still use holders. | Queries omit active-role filters; JWT designation shortcut bypasses live DB state. Update every consumer and shared live authorization. |
| Assignment/role deletion | Bulk save and LT-user edits delete/recreate designations. Deleting an inactive role cascades to its designations/mappings. | No independent history ledger/reconciler; preserve history before removal and retain unchanged assignment identities. |

The source catalog has 12 tenure, 13 weekly and 2 monthly roles. Education Coordinator, Attendance Coordinator and Showrunner intentionally have no PPT mapping. Creating these definitions does not imply a slide or account should be created for each.

## 3. B20 data and service contracts

### Additive schema

| Planned model/field | Fields / invariant |
|---|---|
| `RoleDefaultVersion` | UUID id, unique increasing versionNumber, immutable createdAt/createdBy, source kind/reference and sanitized manifest hash. Published records never update/delete. |
| `RoleDefaultTemplate` | versionId + stable slug unique; name, displayOrder, isEnabled, allowMultiple, frequency, displayMode, maxPerSlide, nullable maxSlidePages. Exact existing enums and limits; no member/account field. |
| `RoleDefaultTemplateSlideMapping` | versionId, templateId, **logical slideKey**, displayOrder, displayMode, supported templateKey. Unique `(versionId, slideKey)` preserves one role per slide. |
| `RoleDefaultSlideBlueprint` | Only for a non-catalog designation slide selected for V1: versionId + slideKey unique, portable name/type/order/config. Reject chapter/member/profile IDs and chapter-owned asset/layout references; use neutral/default rendering. |
| `PlatformSettings.activeRoleDefaultVersionId` | FK to immutable version, nullable during expand/bootstrap only. Singleton pointer is the publication compare-and-swap boundary. |
| `Chapter.roleDefaultVersionId` | FK nullable for existing chapters; populated in the creation transaction for new chapters. Never revised by global publish. |
| `RoleDefinition.defaultTemplateSlug` | Optional stable provenance for copied role. Local editing does not edit template. |
| `RoleDefinition.mappingRevision` | Integer default0; advance once per successful mapping-set mutation, including old PUT, new batch and undo. |
| `RoleAssignmentEvent` | UUID, chapterId, original role/member/assignment IDs as retained scalar references, event type, role name/slug snapshot, title/order/isPrimary before/after, actor, timestamp, request ID. Append-only, no cascade deletion with RoleDefinition/ChapterDesignation. |
| `ChapterProvisioningReceipt` | UUID, scopeKind `ADMIN_USER` or `ONBOARDING_ATTEMPT`, server-validated scopeId, requestId, canonical request hash, chapterId/defaultVersionId, sanitized result, createdAt. Unique `(scopeKind, scopeId, requestId)`; no passwords or profile payloads. |
| `ChapterProvisioningNotification` | Receipt-linked outbox item with template, recipient-user reference, stable delivery key, status/attempts. Unique `(receiptId, template)`; never regenerate credentials or enqueue a new invite because a create response was retried. |

Use an explicit schema-owner migration. Existing rows/IDs/foreign keys/payloads survive. Bootstrap V1 in a reviewed native migration/seed command before switching creation paths; fail the new creation operation if no active version exists, with a recoverable configuration error. Do not silently revert to source defaults. Old images need an explicit compatibility floor: no rollback to an image which resumes automatic reseeding or ignores active-role policy after this behavior is enabled.

The chapter's own factory slides are seeded first; mappings reference its logical slide keys, never another chapter's row UUID. Catalog keys resolve to the new chapter's seeded designation definitions. Approved custom blueprints create independent owned definitions within the same creation transaction. Global publication validates slide type, supported template and portability before any new chapter can consume them. A custom blueprint cannot copy Kronos's theme, image/video, member data or credentials by accident.

### Shared services

- `publishRoleDefaults(tx, {baseVersionId, templates, blueprints, sourceManifestHash}, actor)` validates a complete snapshot, creates version N+1 and atomically moves the singleton pointer only if baseVersionId remains active. Stale editor returns 409 and writes nothing.
- `copyActiveRoleDefaults(tx, chapterId)` reads one active version, creates local slides/roles/mappings, records the version on the chapter, and returns counts. Chapter creation, defaults and provenance commit or roll back together. Existing chapter is never a target for this service.
- `provisionChapterOnce({scope, requestId, input}, actor)` is the common wrapper for Admin chapter creation and bound public onboarding. Both updated clients send a stable UUID `creationRequestId` reused after timeout/retry. Scope is the live Admin user or the verified persisted onboarding attempt from the commerce contract; anonymous body email cannot choose scope. Inside the transaction acquire a Postgres transaction-scoped advisory lock derived from the canonical `(scopeKind, scopeId, requestId)` before the first receipt lookup or slug reservation; this serializes first attempts even when no receipt row exists. Same key/hash returns the accepted sanitized provisioning receipt and never reserves a new slug; same key/different hash409. Create chapter, role copies, provenance, receipt and one notification-outbox item in one transaction. On a receipt-key **or chapter-slug** unique conflict, roll back and reread by validated scope/key: matching accepted hash replays, changed hash409; with no matching receipt, retry slug reservation under the advisory lock at most3 times, then return a recoverable409, never an unexplained500 or orphan chapter. Creation/schema validation failure commits none of them. Legacy requests without a key remain accepted during old/new overlap, but only the updated keyed flow has replay guarantees; test that distinction and retire old clients after compatibility acceptance. Public commerce owner freezes onboarding-attempt identity before this integration.
- Send chapter setup notifications only from the post-commit outbox worker. Route replay does not send mail. The sender reuses the same invitation/reference and stable provider delivery key; if the mail adapter cannot guarantee deduplicated delivery, document at-least-once delivery of the same safe instructions, never a fresh password/account/chapter. One-time credential handoff remains the existing separately authorized workflow and is not stored in provisioning receipts. No duplicate-mail claim is made without provider evidence.
- `reconcileChapterDesignations(tx, {chapterId, scope, desiredAssignments, requestId}, actor)` validates all roles/members against the same chapter and active policy, diffs by existing identity, keeps unchanged rows, updates retitles/order/primary in place, archives events and creates/removes only the delta. `scope` is `chapter` for the assignments screen or one validated member for LT-user editing. Omission affects only that scope.
- `setChapterRoleActive(tx, chapterId, roleId, isActive, actor)` archives the transition, keeps holders/mappings, increments policy revision and removes deactivated roles from live output/permissions. If an explicit seating role lock/default references the role, return409 until the administrator deliberately removes/replaces that reference; deactivation must not silently unlock seats. Reactivation restores the retained local definition/holders without creating accounts.
- `deleteUnusedInactiveRole(tx, chapterId, roleId, actor)` requires inactive role and zero current designations. It archives the role/mapping before-image, removes current local mappings/definition, retains history and all member/profile data. If seating locks/defaults reference it, return 409 with the references and require explicit removal/replacement first; do not silently alter seating.

Designation-derived permissions use authoritative active user, active chapter role and current assignment in the database. Cached JWT designation strings can support display but cannot grant an action. Reuse MR-A live guard/permission revision rather than create a second authorization subsystem.

### HTTP and UI

- `GET /api/admin/role-defaults`: Super Admin only, active snapshot/version and sanitized origin summary. No chapter/member payloads.
- `POST /api/admin/role-defaults/versions`: Super Admin only, full validated draft plus `baseVersionId`; response201 new version. Invalid400, stale409, unauthorized401/403. Published versions have no mutation/delete endpoints.
- Existing chapter role PUT/DELETE retain URLs and methods but delegate lifecycle/history services. Existing designation and LT-user routes share the reconciler.
- Retire `POST .../role-definitions/seed-missing` with410 and remove its button. Do not repurpose it as a global sync or relinker.
- Add **Role defaults for future chapters** to existing `/admin/global-settings`. Display version, role/mapping counts, origin, editable draft table and **Review changes → Publish defaults**. Show “Applies to chapters created after publication. Existing chapters keep their current roles.” Show added/removed/disabled entries before publishing; API errors retain draft.
- New chapter Assignments shows empty roles ready for member selection. An inactive local role has explicit Inactive text, retained-holder count, Reactivate and guarded Delete. Confirmation describes both mapping changes and retained history.

## 4. B20 exact file ownership

| Area | Files |
|---|---|
| Schema/bootstrap | `prisma/schema.prisma`; new expand migration; new `scripts/seed-role-default-version.ts` with guarded manifest validation and dry-run. |
| Version services | New `src/lib/roles/role-default-versions.ts`, `role-default-validation.ts`; replace callers of `src/lib/seedRoleDefaults.ts` and static signup selector. Keep static catalog only as explicit optional V1 bootstrap input. |
| Creation/healing | `src/app/api/chapters/route.ts`; `src/app/api/public/signup/checkout/route.ts`; `src/components/signup/SignupWizard.tsx`; `src/lib/chapter-access.ts`; `src/app/api/me/chapter-access/route.ts`. Retain old onboarding DB fields as historical metadata. |
| Global editor | New `src/components/admin/RoleDefaultsEditor.tsx`; `src/app/admin/global-settings/page.tsx`; new `src/hooks/useRoleDefaults.ts`; new Admin role-default route files. |
| Local lifecycle | New `src/lib/roles/designation-reconciler.ts`, `role-lifecycle.ts`; chapter `designations/route.ts`; `role-definitions/[roleId]/route.ts`; `lt-users/route.ts`; `lt-users/[userId]/route.ts`; assignments page integration. |
| Consumers | `src/lib/authorization.ts`, `src/lib/auth.ts` with MR-A/I leases; `src/lib/ppt/generators/designation.ts`, `generators/rules-based.ts`, `slide-numbering.ts`; chapter `slide-definitions/route.ts`, `[slideId]/sponsors/route.ts`, slide-health service; `src/lib/seating/draft-store.ts` and role-lock/default resolution. |

The execution worker searches all `chapterDesignation`, `roleDefinition`, `hasDesignation` and seed-helper callsites before coding and records its final file manifest. Newly discovered consumers join the relevant exclusive lease; do not duplicate edits in another worktree.

## 5. B21 RCA: suggestions are incomplete and saves split

`src/app/(dashboard)/[chapterSlug]/assignments/page.tsx` owns RoleCreateDialog, RoleEditDialog and SlideAdder.

1. Name-based matching already finds designation slides, but the create dialog displays only ten and requires clicking each candidate.
2. Normal DESIGNATION catalog rows omit `templateKey`. Clicking the suggestion appends a null template, then Create is blocked until a second selection. The user must repeat both actions for each link.
3. The UI offers only `single_person`/`multi_person`; existing valid mappings also use `sponsor_card`, `presenter_card`, `sponsor_video_sequence`, `champions_auto`. A two-option editor cannot safely preserve all configured templates.
4. Create saves a role, then separately PUTs mappings. Failed linking leaves a new unlinked role. Role edits similarly save metadata before a mapping conflict can fail.
5. Current mapping PUT replaces one role's mappings transactionally, but has no multi-role transaction, preview version, replay receipt or guarded undo. Slide-health's 30-second client state is not a write-time ownership authority.

Backend already enforces unique `(chapterId, slideId)` and checks persisted designation type before catalog fallback. Retain these constraints and move their validation into a shared writer.

## 6. B21 UI/UX flow

The explicitly requested [UI/UX Pro Max skill](C:/Users/Administrator/.codex/skills/ui-ux-pro-max/SKILL.md) was read and its native CLI run for admin tables, batch selection, keyboard/error recovery and shadcn controls. Adopt its relevant accessible dashboard guidance within the existing BNI theme, typography, Radix/shadcn and Lucide components. No palette/font replacement or MCP component lookup is required.

### Chapter-wide Manage flow

```text
Assignments → Manage → Review suggested slide links
  Select: search/filter roles and slides; Select all eligible; selected count
  Review: role | slide | template | Existing / Suggested / Conflict / Needs choice
  Preview: current chapter theme/layout; inspect additions and removals
  Apply N links → success counts and Undo this apply
```

- Show every candidate, with paginated/virtualized display if needed. “Select all eligible” refers to the full filtered server candidate set and explicitly states the count; hidden existing/conflicting/manual-unresolved rows are not selected. Filters retain checked IDs and show off-filter selected count.
- Exact default matches for currently unmapped active roles may start selected, but require final Apply. Fuzzy name matches start unchecked. Custom unknown rendering starts unresolved until a compatible explicit choice.
- Show a friendly template label and behavior, e.g. “Single member card”, “Group grid”, “Sponsor sequence”, with member/page counts when known. API template keys remain implementation details.
- Bulk **Use template** applies only to compatible selected rows and shows skipped incompatible rows. It cannot overwrite an existing mapped role without its explicit replacement choice.
- Existing mapped roles show **Keep current links** by default. Per-role **Replace this role's links** requires reviewed before/after and removal count. No chapter-wide blind Replace all.
- Ownership conflict names the owning role; action is to resolve it through role editing. Never steal/transfer a slide as a side effect.
- Preview uses the current applied theme and effective layout from B15. B06 labels identify applied versus editing theme. Draft mapping preview performs no persistent write and shows actual compatible render results; no fabricated thumbnail presented as a generated preview.
- Apply is disabled for unresolved selected rows, stale preview, conflicts or pending request. Validation/network failure retains selections and template choices; offer Refresh suggestions without discarding safe user input.

### Per-role create/edit flow

Reuse the same candidate table inside Add/Edit Role: one **Select suggested slides** action, all compatible templates prefilled, optional bulk override and preview. Save role metadata plus reviewed mappings in **one transaction**. A conflict saves neither. Do not require the user to create an unlinked role first; empty mapping selection remains valid for a non-PPT role.

### Accessibility and performance

Use controlled Dialog/Sheet, semantic table on desktop and labelled row cards on mobile. Checkbox/select buttons have visible labels; touch targets at least44px, visible focus, text contrast4.5:1, text/icons plus color for statuses. Tab/Space/Enter/Escape work consistently; pending apply prevents accidental close/double-submit. Errors use `role=alert`, result count/status `aria-live=polite`; returning from preview restores focus to the selected row. Use current type sizes, at least16px input text on mobile. Honor reduced motion.

Do not load/render a preview for every unselected row. Fetch candidates once per chapter/version, debounce search, render thumbnails lazily for inspected/visible selected rows, cancel stale chapter requests and keep query keys scoped by actor/chapter. Selection state clears on actual chapter/actor change, never migrates to the next chapter.

## 7. B21 recommendation and mutation contracts

### Shared pure recommendation

New `src/lib/ppt/role-slide-link-suggestions.ts` returns candidates, template inference source, current links, compatibility and blockers. It does not write.

Template precedence:

1. Preserve current mappings and their templates by default.
2. For unmapped roles copied from a known default version, use that exact chapter-consumed version's per-role/per-slide mapping, including intentional exceptions such as President `sponsor_card`.
3. Existing unprovenanced role with exact active-default slug can receive that active snapshot's suggestions, explicitly labelled and pinned to its version during preview. This is a manual reviewed action on an old chapter, not automatic sync.
4. For name-only matches, use a compatible canonical designation template when defined; mark as Suggested and unchecked.
5. Unknown/custom designation requires explicit choice from the supported designation renderer registry. Do not infer from frequency/member count or expose every master-layout slot schema as a template.

Create a shared supported-template registry with friendly label, runtime key, compatible slide types/modes and preview behavior. Initially include all six currently valid designation keys: `single_person`, `multi_person`, `sponsor_card`, `presenter_card`, `sponsor_video_sequence`, `champions_auto`. Reject invalid pairings. Registry, runtime dispatch and existing seeded mappings must agree; an unknown live mapping remains preserved/readable and must be reconciled before explicit replacement, not silently converted.

### Read-only suggestions and draft preview

`POST /api/chapters/:chapterId/role-definitions/slide-link-suggestions/preview`

Request: `{roleIds?: string[], intent:'onboarding'|'manual', draftOperations?: MappingOperation[]}`. Missing roleIds means all active roles in the authorized chapter. Response: role metadata/current mapping revisions, all candidates, supported choices/compatibility, blockers, before/after summaries, count and a signed preview token bound to actor/chapter/defaultVersionId/policy revision/input hash and each role's metadata `updatedAt`, expires after30minutes. No bootstrap, mapping, assignment, audit-write or provider call. Actual draft image preview reuses B15's owned effective-layout renderer and does not save a document.

Bounds: **100 distinct roles and 500 mapping rows per atomic operation**, covering the entire built-in27-role set and the older55-role reference size. Query/display pagination does not silently reduce selected scope. Above the bound, show the limit and require an explicit smaller selection; never commit an implicit first page. The research agent's earlier25-role/100-row suggestion is superseded because it would reject selecting all27 roles.

### Apply

`POST /api/chapters/:chapterId/role-definitions/slide-link-suggestions/apply`

```json
{
  "idempotencyKey": "uuid",
  "previewToken": "server-signed-token",
  "operations": [{
    "roleId": "uuid",
    "expectedMappingRevision": 4,
    "mode": "add-if-unmapped",
    "mappings": [{"slideId":"logical-slide-key","templateKey":"sponsor_card","displayOrder":1,"displayMode":"ROLE_TITLE"}]
  }]
}
```

`mode` is `add-if-unmapped` or `replace-confirmed`. For replacement the preview contains the complete reviewed old/new set and the request includes explicit confirmed role IDs. The UI does not send internal IDs as labels.

Server requirements, in order:

1. Live active actor/chapter `ppt.edit` plus typed `roles.manage` capability, granted to authorized Chapter Admin and explicit-context Super Admin; ordinary Showrunner cannot manage role definitions. Business-role default copy never grants this capability.
2. Parse the bounded request/key and compute its canonical hash. Look up `(chapterId, 'APPLY', idempotencyKey)` immediately after live authorization. A matching accepted receipt must belong to the same actor and hash: return its stored result/current undone state **before** token-expiry/staleness checks. Changed hash409; another actor's request key404. This lookup writes nothing.
3. Only for a fresh request, verify token binding/expiry and current permission; validate full bounds/duplicates/registered templates, type/owned role and chapter slide keys. Invalid400; forbidden401/403; foreign nested404.
4. Open one serializable transaction. Lock selected roles in deterministic ID order; recheck receipt after lock, then use role mappingRevision and token-bound metadata updatedAt for optimistic preconditions. A metadata edit since preview also returns409. Old PUT, batch, role lifecycle/create and undo share this lock/revision writer so there is no unversioned path.
5. Re-read ownership directly from mappings/persisted SlideDefinition and validate the **entire** operation before changes. `add-if-unmapped` requires empty set. Any stale role or unique ownership conflict returns structured409 and commits nothing. If suggestions used the current active defaults for an unprovenanced chapter, a changed active pointer invalidates that preview. A chapter-consumed immutable snapshot remains valid when a newer global version is published.
6. Replace only explicitly confirmed sets; create the selected unmapped sets, stamp actor and advance each affected revision once. Commit all roles plus one receipt atomically.
7. Receipt key unique by `(chapterId, operation, idempotencyKey)` where operation is `APPLY` or `UNDO`, plus canonical request hash. For APPLY hash the reviewed operations and pinned preview identity. Store before/after mapping snapshots, revisions, actor, result, operation, nullable parentApplyReceiptId and createdAt in new `RoleSlideLinkBatch`; no secrets/profile fields. Repeat the same actor/hash check in the transaction and collision reread.

Serializable retry is bounded to3 attempts for retryable DB serialization errors; after that return409 retryable conflict, not partial success. On a receipt-key unique collision, roll back the failed transaction, reload that validated chapter/operation/key receipt, compare canonical hash and return its result or changed-request409. Only a slide-ownership unique collision returns an owner conflict. Full transaction rollback keeps preimages exact. Receipts/history remain retained; idempotency records are not automatically deleted. Undo is available for24hours; expiry limits a new undo, not replay of an accepted request.

### Undo

`POST /api/chapters/:chapterId/role-definitions/slide-link-suggestions/:receiptId/undo`

Request `{idempotencyKey}`; same live authorization. Resolve owned parent Apply receipt and canonical hash of `{receiptId}`; first lookup `(chapterId, 'UNDO', idempotencyKey)`. Same key/hash returns its accepted undo receipt before current-state/expiry checks; reused key/different receipt409. For a new undo lock all affected roles; require still matching post-apply revisions and available slide ownership. Any later edit/deactivation/deletion/claim gives409 with no partial restore. Otherwise restore the complete preimage in one transaction, advance revisions, mark the parent undone and retain a new undo receipt linked by parentApplyReceiptId. Concurrent duplicate undo receipt collisions follow the same rollback/reread/hash rule. A second undo under a new key returns the existing undo result for an already-undone parent, without restoring again. Retrying original Apply after Undo returns its historical receipt with current `undone` state; it does not reapply mappings.

### Individual create/edit compatibility

Extend existing role POST/PUT request schemas with optional reviewed `mappings` plus expected revision where editing, delegated to the same transactional writer. Old clients without mappings retain their existing metadata-only behavior. Existing mappings PUT retains URL/body compatibility but acquires the same lock, performs registered-template/ownership validation, advances revision and returns it. No metadata save precedes a mapping validation failure in the new UI.

## 8. B21 exact file ownership

- New `src/lib/ppt/role-slide-link-suggestions.ts`, `designation-template-registry.ts`, `role-slide-mapping-service.ts`, with pure/helper and real-handler tests.
- New preview/apply/receipt-undo route files under `src/app/api/chapters/[chapterId]/role-definitions/slide-link-suggestions/`.
- Existing role create/PUT and `[roleId]/slide-mappings/route.ts` delegate shared writer; `src/hooks/useRoleDefinitions.ts` handles typed versions/conflicts/receipts and chapter-scoped invalidation.
- New `src/components/assignments/BulkSlideLinkDialog.tsx`, `SlideLinkCandidateTable.tsx`, `SlideLinkPreview.tsx`; assignments page becomes a small integration change. Existing per-role template selector consumes shared registry.
- `prisma/schema.prisma` plus one coordinated additive migration for mappingRevision, default provenance and batch receipt. B20 foundation owns the initial schema lease; B21 waits for it to integrate before generating its migration.
- B15 owns effective-layout/draft rendering and preview guard changes. B21 consumes its contract; it does not independently rewrite Python renderer or current/draft source resolution.

## 9. Named TDD scenarios

The following **38 scenarios** extend the original118 to **156 across B01–B21**. These are planned scenarios, not executed tests; parameterized cases may exceed the scenario count. Preservation P01–P18, sweep S01–S18 and SW regression rows remain separate acceptance requirements.

| ID | Fixture/action | Required assertion / layer |
|---|---|---|
| B20-T01 | Bootstrap selected approved manifest | V1 role/mapping counts, fields, order and hash exact; no member/user/profile data. Seed + relational. |
| B20-T02 | Anonymous/Admin/LT versus SA read/publish | 401/403 and zero writes; SA succeeds; no cross-chapter payload. Real routes. |
| B20-T03 | Duplicate slugs/slide ownership, bad limits/type/template/blueprint | 400 with specific draft errors, no version/pointer created. Validation/API. |
| B20-T04 | Publish V2 | V1 byte-identical and queryable; active pointer advances once. Postgres. |
| B20-T05 | Two editors publish from same V1 | One succeeds, other409; no stale active pointer. Postgres concurrency/UI. |
| B20-T06 | Admin creates new chapter | Full active version copied with independent row IDs, owned slide keys, no assignees and exact provenance. Route/Postgres. |
| B20-T07 | Signup with old skip/count fields | Receives full active role set, member selection remains optional; no zero/prefix provisioning. Signup route/UI. |
| B20-T08 | Copy failure / concurrent keyed Admin and onboarding create retry | Rollback leaves no orphan rows; same scope/key/hash returns one chapter/receipt/outbox, changed hash409; route replay sends no mail; legacy no-key limitation explicit. Postgres/outbox. |
| B20-T09 | Existing V1 chapter, publish reduced V2, create next chapter | Existing rows/assignments/layout/profile hashes exact; new chapter receives reduced V2. Relational/preservation. |
| B20-T10 | Edit local role and create another chapter | Local change cannot mutate immutable version or another chapter's copies. API/Postgres. |
| B20-T11 | Locally remove role then load assignments/access/link supporting chapter | Deleted role stays absent; zero-role chapter not reseeded; old seed route410. Real callers/worker. |
| B20-T12 | Deactivate role with holders | Hidden from active controls, PPT generation/counting/health/sponsors and role-bound seating resolution; retained holders/history; reactivate restores intended local state. Generator/API. |
| B20-T13 | Deactivate designated permission with old JWT | Next privileged request denied by live policy; role strings in token grant nothing. Auth/session integration. |
| B20-T14 | Remove assignment / retitle | Transactional before/after event exact; member/profile/draft/media unchanged; unchanged assignment ID retained. Postgres/P01. |
| B20-T15 | Delete active or assigned role, then unused inactive role; seating reference | Delete conflicts while active/assigned/referenced; referenced deactivation also409 until explicit reference cleanup; safe deletion retains audit snapshots and profile data. Postgres. |
| B20-T16 | Bulk desired list and LT-user create/edit | Shared scoped reconciler changes only intended assignments; no chapter-wide delete/recreate, no unrelated member loss. Three real routes. |
| B20-T17 | Reference import containing foreign asset/member/layout IDs or custom blueprint | Reject unsafe metadata; portable custom definition copied into destination with its own IDs; no reference chapter content/grants. Validation/Postgres. |
| B20-T18 | Expand migration/bootstrap/new release and compatible rollback | Existing protected data hashes exact; default source version pinned; incompatible old image rejected by rollback floor. P13–P15/release. |
| B21-T01 | Exact default President / known chapter-consumed version | All expected mappings and sponsor_card exception retained; newer global default cannot silently change old suggestion. Pure helper. |
| B21-T02 | Fuzzy name candidate | Unchecked inference, labelled suggestion, zero write before Apply. Helper/UI. |
| B21-T03 | Unknown custom designation/non-designation | Designation requires explicit compatible choice; non-designation rejected. Helper/API. |
| B21-T04 | Existing customized mapping | Default skip preserves row IDs/template/order/revision byte-for-byte. API/Postgres. |
| B21-T05 | Explicit replacement | Before/after lists complete removals/additions; missing confirmation rejects; only confirmed role changes. UI/API. |
| B21-T06 | Slide owned by another role | Specific blocker names owner; cannot transfer/steal by apply or undo. Postgres. |
| B21-T07 | Persisted custom designation omitted by static health catalog | Eligibility/ownership derived from actual definition/mappings. Real routes. |
| B21-T08 | 101 roles/501 rows/duplicate ID/bad template/type/order | Structured400 before writes; valid27-role built-in set accepted in one selection. Helper/API. |
| B21-T09 | Multi-role Apply valid | All mapping rows, revisions, actor and one receipt commit together. Postgres. |
| B21-T10 | One invalid row in otherwise valid batch | Entire batch leaves mappings/revisions/receipts unchanged. Postgres. |
| B21-T11 | Second tab mapping/metadata edit or default publish after preview | Mapping/metadata change409; active-default fallback pointer change409; immutable chapter-consumed version stays valid; zero writes on conflict and choices retained. Postgres/browser. |
| B21-T12 | Concurrent claims on same unowned slide | Unique owner preserved; loser structured409, no partial roles; bounded serialization retry. Postgres concurrency. |
| B21-T13 | Concurrent duplicate Apply/network replay, changed reused key | One result/receipt; key collisions reread original result; changed hash409; accepted expired-preview retry returns receipt; retry after undo does not reapply. Postgres/API. |
| B21-T14 | Undo unchanged set, concurrent duplicate Undo, later edit/deactivate/claim/expiry | Exact atomic preimage restore; same undo key/hash returns original result, changed target409; new expired/conflicting undo409; no repeated/partial restore. Postgres. |
| B21-T15 | Keyboard and mobile review/apply/error | Logical focus/Space/Enter/Escape, labelled controls/status, no horizontal overflow or double-submit, input retained on failure. Playwright. |
| B21-T16 | Current/draft template preview then generated synthetic deck | Preview performs zero DB write; actual current layout/theme/template and output data agree; no foreign assets. B15 renderer/deck. |
| B21-T17 | More than10 suggestions, filter/search/select all, chapter switch | Full filtered candidate selection/count; off-filter selections explicit; chapter/actor switch clears scoped draft and cancels stale responses. Browser. |
| B21-T18 | Each of six valid seeded template types in individual/bulk editor | Correct labelled options/compatibility, preserve existing valid key, no silent single/multi conversion. Helper/UI/generator. |
| B21-T19 | New/Edit role metadata + mapping conflict | Neither metadata nor mappings commit; valid combined request commits once; old metadata-only client remains compatible. Real routes/Postgres. |
| B21-T20 | Foreign/inactive/revoked actor or nested role/slide; permission changes | Correct401/403/404 before lookup/write; stale authorized preview cannot authorize Apply after revoke. Route/session integration. |

Planned tests: new `src/lib/roles/__tests__/role-default-versions.test.ts`, `designation-reconciler.test.ts`, `role-lifecycle.test.ts`; Admin route-local tests; extend chapter/signup/designation/LT-user tests; new `src/lib/ppt/__tests__/role-slide-link-suggestions.test.ts`, `designation-template-registry.test.ts`, batch route tests and `tests/bni-role-defaults.spec.ts`, `tests/bni-slide-links.spec.ts`. Use disposable DB and blocked email/provider transports, never live Kronos for writes.

Run named red/green tests and affected generators/auth/seating tests, then required lint/typecheck/build on the current integrated candidate. Browser checks use `playwright.bni-fixes.config.ts` and isolated synthetic chapter/member/layout assets. After deployment, SA publishes an intentionally reviewed version and verifies a controlled new chapter; existing Kronos counts/IDs/preservation hashes remain unchanged. Bulk live acceptance uses an authorized reviewed fixture chapter, with before/after and guarded Undo; no unapproved production relinking.

## 10. Parallel packets and release order

| Packet | Owner / dependencies | Exclusive writes and completion |
|---|---|---|
| MR-O1 foundation | Schema/role service writer after Task0, MR-A contract and preservation gate | Version/provenance/history models, V1 bootstrap validator, publish/copy/reconcile services and tests. Coordinate schema lease with commerce/profile owners. |
| MR-O2 provisioning/global editor | Role defaults writer after O1; UI can begin against frozen typed fixtures | Both create paths, healing removal, global editor/API. Can proceed alongside local lifecycle consumer work with separate manifest. |
| MR-O3 local lifecycle | Auth/PPT/designation owners after O1 under handed-off leases | Live deactivation, history/reconciliation, removal UI and consumer filters. Source file leases for auth, rules-based and seating transferred from prior owners. |
| MR-P1 bulk backend | Mapping writer after O1 schema contract and MR-A; no assignments-page edits | Registry/recommender/shared writer, preview/apply/undo routes, receipts/revisions and DB tests. Consume published defaults, not new parallel static catalog. |
| MR-P2 bulk UI | UI writer can prepare independent components after contracts; integrate after P1/B15 | Candidate/preview dialog/components/hooks and atomic role save. One integration owner owns assignments/page.tsx for O3/P2; no simultaneous page writers. |

Foundation/preservation/security tasks gate affected activation, not all isolated implementation. With six slots use coordinator, two/three writers, one focused test/research worker and one independent reviewer, replenishing work as leases free. O2/O3/P1 and independent UI components can run concurrently after contracts; schema and release operations are serialized.

Release receipts remain per feature. B20 is accepted only when both creation paths, future-only publication and local lifecycle effects work; B21 only after review/preview/atomic apply/retry/undo/template compatibility work. Merge/deploy the tested current target, carry every ready packet through the existing authorized release process, verify actual version/user flow and preservation, and retain the compatibility rollback floor. This chat produces the plan only; execution belongs to the new chat.
