# Kronos profile data preservation Implementation Plan

> **For agentic workers:** Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` for implementation, with TDD and an isolated worktree. This document is planning only; execute it in the new chat through the parallel delivery plan.

**Goal:** Preserve every existing Kronos profile, draft, submission, review record and uploaded file throughout B01–B19, including data submitted while releases and rollback occur.

**Architecture:** Reuse `ProfileSnapshot` as an append-only preservation ledger. Keep current profiles and the one-PENDING review workflow; retain draft heads with revision/state rather than deleting them. Deploy additive changes and roll back code while keeping the current database and upload volumes.

**Tech Stack:** Next.js, Prisma/Postgres, Docker persistent volumes, native SSH/backup scripts, Vitest and isolated Playwright.

**Spec:** Owner instruction, 2026-10-03: the Kronos profile form data people fill must not be deleted. This extends the [19-item specification](2026-10-03-bni-tdd-implementation-matrix.md) and is mandatory for the [parallel execution plan](2026-10-03-bni-parallel-execution-and-handoff.md).

## Global constraints

- Never delete/recreate the real Kronos chapter or its members to solve routing, imports, login, layout or billing defects.
- Preserve `Member.id`, `MemberProfile.id/profileToken`, all form fields, draft/submission payloads, review metadata, `ProfileSnapshot` records and URL-to-file bindings.
- Import/shuffle changes seating only. Billing changes entitlements only. Logo/theme changes branding only. OTP changes access only. None may reset profile data.
- No live `prisma migrate reset`, `prisma db push`, full demo seed, `--reset-roster`, `docker compose down -v`, volume pruning, or profile-file garbage collection during this campaign.
- Raw profile data and database dumps stay in access-controlled backup storage outside Git and ordinary test artifacts. Commit synthetic fixtures and sanitized verification receipts only.
- Normal rollback changes images/configuration; it must retain the newest database, snapshots and volumes. Never restore a pre-deploy database over new submissions.

## 1. Evidence and exact risk locations

Source baseline is `.worktrees/seating-recovery@b5d5571e`. Runtime read-only inspection, 2026-10-03 confirmed app and PPT images `4140c98a` on `sasha@192.168.10.61`.

| Existing location | Evidence | Required treatment |
|---|---|---|
| `prisma/schema.prisma:395` MemberProfile | Complete current form fields, including private family/address fields, photos/video and crops | Hash and preserve every column, not only fields used in PPT. |
| `schema.prisma:452` ProfileDraft | One mutable JSON row/member | Add revision/state; preserve every accepted payload before advancing the current head. |
| `schema.prisma:461` ProfileSubmission | Full payload/status; one-PENDING constraint | Retain current behavior with immutable revisions before replacement. |
| `schema.prisma:483` ProfileSnapshot | Scalar chapter/member IDs, JSON, source, trigger metadata; no cascading relation | Reuse for durable historical envelopes; never bulk-delete. |
| `src/app/api/public/[token]/members/[memberId]/profile/route.ts:187` | Re-submit replaces pending payload; lines244–251 delete draft after submit | Archive changes transactionally; seal the draft head instead of deleting it. |
| `src/app/api/profile/[token]/route.ts:84` | Legacy public submit also replaces pending payload | Route through the same preservation service or retire only after every caller migrates. |
| `src/app/api/public/[token]/members/[memberId]/profile/draft/route.ts:88` | Autosave upserts one JSON payload | Revision-aware transactional save, retry and conflict handling. |
| `src/app/profile/[token]/[memberId]/ProfileForm.tsx:384` | Debounced autosave; discard can be followed by another save | Keep dirty data during errors/OTP changes; cancel obsolete saves and use revision/request IDs. |
| `src/lib/upload.ts:107` | Nonexclusive file write; versions above three are unlinked at117–136 | Adopt narrow parked retention/exclusive-create patch; no pruning. |
| `src/lib/profile-snapshot.ts:5` and chapter review route:165 | Approval snapshots the previous approved profile | Preserve existing raw `pre_approval` format; add immutable decision/pending history. |
| `src/app/api/chapters/[chapterId]/members/[id]/profile/route.ts:58` | Direct Admin upsert lacks a before-image | Snapshot current profile and apply the update in one transaction. |
| Member/profile/draft/submission cascade relations in schema | Deleting a member destroys linked current records | No roster reset/hard-delete in campaign tasks. Test migrations and imports for zero such deletion. |
| `scripts/queue-bni-chapter-fetch.ts:154`, chapter DELETE handler:304 | Explicit roster/chapter deletion paths | Exclude from implementation/sweep commands; prove no task invokes them. |
| `scripts/deploy-zero-downtime.sh:242` | Pre-migration backup covers DB; does not by itself verify upload archives | Add complete paired preservation bundle and restore-manifest gate. |
| Deployment migration:304; `scripts/rollback.sh` | Old app may write during migration; rollback swaps images | Test additive compatibility and live write continuity; no automatic database DOWN/restore. |

### Verified live volume bindings

| Docker volume | App destination | PPT access |
|---|---|---|
| `bni-tlr_profile_uploads` | `/app/public/uploads/profile` | Same volume |
| `bni-tlr_member_photos` | `/app/public/uploads/members` | Same volume |
| `bni-tlr_uploads_data` | `/app/uploads` | Same volume, read-only |
| `bni-tlr_slide_content` | `/app/public/uploads/slide-content` | Same volume |
| `bni-tlr_layout_assets` | `/app/public/uploads/layouts` | Same volume |

Persistence is verified; overwrite/deletion safety and restore correctness are still implementation/verification tasks. Inspect bindings again before each release. Include PPT uploads or additional roots if any protected record references their files. Do not assume the current three-volume backup list covers every reference.

## 2. Interfaces and additive data changes

**Writer:** profile/storage owner. Other workers may consume these interfaces; they do not edit this service or profile submit/autosave routes concurrently.

Create `src/lib/profile-preservation.ts`:

```ts
type PreservedEntity = 'PROFILE' | 'DRAFT' | 'SUBMISSION' | 'MEDIA';
type PreservationEnvelope = {
  schemaVersion: 1; entityKind: PreservedEntity; entityId: string;
  revision: number; requestId: string; payload: unknown;
  canonicalJsonSha256: string;
  mediaRefs: Array<{url: string; bytes: number | null; sha256: string | null}>;
};
appendProfileRevision(tx, context, envelope): Promise<{snapshotId: string}>;
saveProfileDraft(input): Promise<ProfileWriteResult>;
submitProfileForReview(input): Promise<ProfileWriteResult>;
```

`context` contains validated chapter/member/actor IDs and a source event. `ProfileWriteResult` is `{ok:true, revision, entityId, replayed}` or `{ok:false, status:409, currentRevision, recoverable:true}`; access failures follow the existing B10/B12 contract. Scope/validation happens before any revision or file mutation.

Add `ProfileDraft.revision Int @default(0)` and `state ProfileDraftState @default(EDITING)`; enum values `EDITING`, `SUBMITTED`, `DISCARDED`. Add `ProfileSubmission.revision Int @default(0)` and `Chapter.profilePreservationRequired Boolean @default(false)`. Enable protection on the exact verified real Kronos ID from the capture manifest; synthetic fixtures enable it on their own chapter. Existing payloads/IDs/timestamps remain; no backfill replaces their JSON. Initialize ledger baseline rows idempotently from a reviewed current-state manifest.

Use existing ProfileSnapshot fields with new `source` values prefixed `preservation_v1:`. Envelopes identify draft-save, submitted-draft, pending-create, pending-supersede, decision, Admin-edit and media-upload events. Existing raw `pre_approval` records remain byte-compatible; existing history/diff readers must explicitly distinguish the new envelope sources. Canonical hash recursively sorts object keys, preserves array order and normalizes DateTime values to ISO; it never trims, title-cases or discards stored content.

Serialize each member's profile writes with the same transaction-scoped Postgres advisory lock. An idempotency lookup uses chapter/member/source/requestId inside that lock; retries return the prior result. Conflicting payload under a reused requestId returns 409. Do not dedupe across members or chapters.

### Bridge old writers before replacing the application

Old app instances and scraper/Admin paths do not call the new service. Therefore service snapshots alone cannot prove P15. In the additive migration, install a tested database bridge for Member/MemberProfile/ProfileDraft/ProfileSubmission INSERT/UPDATE/DELETE, capturing exact OLD/NEW row JSON into ProfileSnapshot with `source=preservation_bridge_v1:<table>:<operation>:old|new`. These bridge records use raw row JSON; the manifest computes their canonical digest. They are distinct from service envelopes and must not break existing snapshot readers. Acquire the same member advisory lock in the trigger so legacy and new writers serialize. The new service may mark its transaction to avoid duplicate bridge records only after its own complete archive is guaranteed; correctness is more important than deduplication.

For a protected chapter, block Chapter/Member/MemberProfile/ProfileSubmission hard deletion and ProfileSnapshot UPDATE/DELETE, including cascading deletes. The Chapter BEFORE DELETE guard must inspect OLD.profilePreservationRequired before the parent disappears; child lookups alone cannot protect a cascading chapter delete. API/settings updates cannot turn off this protection flag. Intercept a legacy ProfileDraft DELETE by sealing its retained head/increasing revision instead; it must not delete data. New code uses explicit sealing. Test raw SQL/legacy writers as well as new routes; generic SQL migration/delete paths must not bypass protection. Nonprotected chapter administration retains its reviewed behavior.

Ship the bridge and storage-safe floor as two reviewed checkpoints inside MR-D. No old/new unsafe upload writers may overlap: drain old profile writes/uploads, route new writes only to the exclusive-create/no-prune version, then resume normal rolling releases. Keep previously accepted data in the verified bundle. If draining requires a brief write-retry gate, keep the form readable/input intact and return 503 Retry-After; prove old/open-form behavior before use. Do not impose an untested write outage or claim old upload code was already concurrency-safe. Subsequent compatible releases exercise ordinary continuous writes.

## 3. Write and browser contracts

### Draft save and submit

1. New clients send `expectedRevision`, a persistent-in-form `requestId` for that request, and the full `draftData`; server returns the new revision only after transaction commit.
2. GET returns current revision/state plus an editable draft only for EDITING. A submitted/discarded head retains its monotonic revision. Starting a fresh edit requires `startNewDraft:true` against that returned revision; a late old save cannot recreate a submitted draft.
3. Save appends an immutable payload and advances the current draft in one transaction. A stale expected revision returns 409 with no materialized-state mutation; retain the incoming data in the browser for explicit reconciliation.
4. Submit archives the current draft and prior pending payload, writes the new pending revision, then marks the draft SUBMITTED and advances its revision in the same transaction. No draft `deleteMany`. Keep one current PENDING row, its ID and all superseded versions.
5. Approval retains pre-approval snapshot, applies only validated fields, appends the decision and updates submission state atomically. Reject retains payload/media unchanged. Direct Admin updates snapshot the previous full profile first.
6. Discard seals the current head and preserves its archived payload; it cancels stale queued saves. It does not erase accepted history.

### Existing open forms during rollout

The first server release accepts old clients missing revision/requestId using a compatibility adapter. Every received validated legacy payload is archived under a server-generated requestId. If the draft is still EDITING, serialize and advance it; if already SUBMITTED/DISCARDED, archive the received payload as a conflict and return 409 without reopening/overwriting it. Legacy saves cannot prove ordering, so the immutable archive is the recovery record. Record sanitized legacy-client counts and retire this adapter only after the campaign; do not reject and lose old form bodies silently.

The new client keeps dirty input in memory through409/401/503/network errors; “Saved” appears only after the server commit receipt. For409, offer reload-current or retain-and-reconcile; never silently overwrite another tab. For B10 re-verification, restore the same in-memory values/revision and retry with the same requestId. Do not store private family/address fields in shared localStorage. On navigation/reload with an unacknowledged save, use the existing unsaved-work prompt plus explicit save; do not claim unsent keystrokes were stored on the server.

### File retention

Adopt the narrow parked `src/lib/upload.ts` change: exclusive file create with retry on name collision, per-product slot indexing, and no MAX_VERSIONS pruning. Keep old URLs resolving. Validate/transcode into a new file path; never overwrite source bytes. Append media-upload envelope only after final bytes are readable and hashed. If recording fails, return a retryable failure while retaining the file; no rollback deletion of a file another record may reference.

No automatic profile/media/history cleanup is part of B01–B19. Disabling a photo/video in the current display does not delete its archived value or file. B12 private-layout migration must preserve publicly approved profile media and prove URL/hash continuity.

## 4. TDD scenarios and exact test locations

Create `src/lib/__tests__/profile-preservation.test.ts`, `src/lib/__tests__/profile-preservation.integration.test.ts`, `tests/profile-preservation.spec.ts`; extend public draft/submit route tests, legacy submit tests, chapter review/Admin profile tests, `ProfileForm` component tests and parked `src/lib/__tests__/upload-retention.test.ts`.

| ID | Fixture/action | Required assertion |
|---|---|---|
| P01 | Existing approved profile with every optional field/crop/URL | Unrelated B01–B19 operations preserve full canonical hash, IDs and profileToken. |
| P02 | Draft revisions 1/2/3 | All three exact payloads remain in ledger; current head is revision 3. |
| P03 | Re-submit existing PENDING | One PENDING ID remains; previous and new payloads are independently recoverable. |
| P04 | Submit draft, then delayed old autosave | Draft is sealed, archived once; delayed request cannot recreate/overwrite it. |
| P05 | Same requestId retry and conflicting reuse | Same payload returns same committed result; conflicting payload409; no duplicate mutation. |
| P06 | Two tabs save expected revision 4 | One advances; other409; both tabs retain input; no silent overwrite. |
| P07 | Approve/reject/Admin edit with business/family/address/crop fields | Before-images, exact decision/reviewer metadata and unrelated fields survive. |
| P08 | Replace every media category repeatedly; eight concurrent product writes | Unique URLs; all current/historical files retain recorded size/SHA256; no unlink. |
| P09 | Change video→photos→video or explicit clear | Current display follows B07; every previous payload and file remains archived. |
| P10 | B12 asset migration/authorization/OTP toggle | Valid public profile media still resolves; private foreign access denied; no file loss. |
| P11 | OTP turns ON while form is dirty; verify and retry | Same input/hash and draft revision survive; no reset on auth error. |
| P12 | Old client and actual old server/SQL writer during rollout | Valid body/OLD/NEW archived by compatibility adapter or DB bridge; sealed head cannot be reopened; no silent request-body loss. |
| P13 | Apply every campaign migration; raw/cascade DELETE and snapshot UPDATE in protected chapter | Existing IDs/relationships/states/hashes exact; destructive operation denied or draft sealed with archive; failed transaction has no partial deletion. Nonprotected chapter policy tested separately. |
| P14 | Fixture bundle restored into scratch DB/volumes | DB JSON, status, reference graph and all file hashes match capture manifest. |
| P15 | Save during deploy, after deploy, then after image rollback | Every committed revision/submission/file survives; no stale DB restore. |
| P16 | Missing required volume, corrupt archive, missing referenced file | Backup verifier fails with exact missing/corrupt item; no false successful protection receipt. |
| P17 | Draft discard and new edit; late requests and snapshot history reader | Old payload retained, new edit revision increases; legacy raw snapshots render correctly. |
| P18 | Foreign chapter/member, invalid media path, failed transaction | No protected-state mutation; failed DB transaction publishes no false “Saved” receipt. |

Use synthetic IDs/fields/media in isolated Postgres. Never point these mutating tests at real Kronos.

Focused commands after test files exist:

```powershell
npx vitest run src/lib/__tests__/profile-preservation.test.ts src/lib/__tests__/upload-retention.test.ts
npx vitest run src/lib/__tests__/profile-preservation.integration.test.ts
npx playwright test --config playwright.bni-fixes.config.ts tests/profile-preservation.spec.ts --project=chromium
```

Run API/component paths named by B07/B10/B17 too. A fixture/import/Postgres failure is setup failure, not the expected TDD defect. No proposed test was executed during planning.

## 5. Backup, restore and release gate

**Create:** `scripts/verification/profile-preservation.ts` with commands `capture`, `compare`, `verify-bundle`; `scripts/backup/bni-profile-preservation.sh`; `scripts/tests/test-profile-preservation-backup.sh`. Enhance existing backup scripts/runbooks without modifying their unrelated retention policy. Use `BNI_PRESERVATION_ROOT` outside the repo; current runbook's dev-host base is `G:\BackupStaging\bni-staging`, but verify the active wrapper/target before using it.

- [ ] Resolve the actual serving host, database/compose project and mount identities. Fail on wrong chapter/host or absent required volume.
- [ ] Create a timestamped bundle: full logical DB dump, every referenced managed-file root (the five app volumes above by default), complete archive/file SHA256 manifest, and per-record canonical digests/reference graph. Raw values remain restricted; summary receipt includes counts/hash only.
- [ ] Account for continuous writes: the DB dump is MVCC-consistent; reconcile its referenced files against the copied archives and copy/retry any newly referenced file. Verify unchanged source bytes. No archive is “complete” solely because tar/pg_dump exited0. Preexisting missing media is reported explicitly and handled as a recovery finding, never fabricated.
- [ ] Copy bundle off the application VM and verify archive hashes. Existing hourly backup has up to an hour of exposure; it is not zero-loss or a proven restore.
- [ ] Restore into a new scratch DB and new scratch volumes. Run `capture/compare` there; require exact recoverability for every captured existing record/file. Corrupt archives and silently skipped volumes must fail.
- [ ] Before each live release, capture an incremental current manifest and a verified preservation bundle. Keep original campaign bundle and release bundles outside ordinary backup rotation until all issues are accepted.
- [ ] Deploy only additive, old/new-compatible schema. Check all container mounts retain the same volume identities, the LT20 asset survives, and actual public profile/read/review URLs still work.
- [ ] Compare baseline protected IDs/files plus changes committed during the interval. Unchanged rows match exactly; intentional member edits have immutable before/after history. New submissions increase the set and must survive. Never assert whole-database equality while people are legitimately submitting.
- [ ] If a protected record/file disappears or an unexplained hash change occurs, stop the release queue and preserve current state. Recover missing data from scratch with targeted inserts/files that cannot overwrite later valid data; reverify before resuming.

Code rollback retains expanded schema/ledger, database bridge/guards and volumes. A pre-preservation binary cannot safely write new revision-aware drafts/uploads; retain the last compatible preservation release as the rollback floor, or fix forward. Do not execute commented DOWN SQL on live data as routine rollback. Physical full database/volume disaster recovery is a separate incident procedure; it requires accounting for submissions after the backup and cannot be treated as an ordinary hotfix rollback.

## 6. Definition of done

All P01–P18 pass at their stated layer, a real bundle is restored and verified, all release receipts carry preservation comparisons, and public Kronos submissions continue through container replacement. A named volume, a count-only backup, or a successful UI load alone does not close this requirement.
