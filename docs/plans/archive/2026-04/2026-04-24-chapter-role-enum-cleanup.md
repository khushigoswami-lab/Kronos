# ChapterRole Enum Cleanup — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> **Prerequisite:** Read [AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) first — it covers environment setup, branch creation, pre-commit gates, MR flow, deploy watching, rollback response, and memory updates. This plan only covers what's **specific** to this cleanup.

**Goal:** Delete the dead `ChapterRole` enum + `Member.chapterRole` column and all references, now that the DB-driven `RoleDefinition` + `ChapterDesignation` system is the authoritative source of role assignments (live since 2026-04-14).

**Architecture:** Two-phase cleanup in a single MR. Phase A strips all code references so the API no longer writes to the column. Phase B runs a destructive Prisma migration that drops the column and the enum type. Ordering inside the MR matters only for local dev — in prod, Prisma runs migrate-deploy BEFORE the app container swap, so the brief window where an old container might try to write `chapterRole` to a column-less DB is the only real risk. Rollback script handles it if it trips.

**Tech Stack:** Prisma 5 migrations, Next.js App Router API routes, zod validation, React Hook Form, Playwright API test.

**Plan-specific prerequisites (beyond the shared guide):**
- **Local Postgres via docker compose.** Task 7's `npx prisma migrate dev` needs a live local DB. If the stack isn't running: `docker compose up -d db` (just the db service is enough for migrations). If there's a stale schema from a previous aborted attempt: `docker compose down -v && docker compose up -d db` wipes and recreates.
- **Prisma migration folder naming.** This repo uses date-prefixed names (`20260417b_sync_member_profile_schema`, `20260420_add_template_key_override`). If `prisma migrate dev --name drop_chapter_role --create-only` generates a different timestamp prefix, rename the folder to match: `mv prisma/migrations/<generated_ts>_drop_chapter_role prisma/migrations/20260424_drop_chapter_role` (adjust date to actual run day).
- **Playwright fallback.** Task 5's Playwright run requires browsers installed (`npx playwright install chromium`) AND a running dev server (`npm run dev` in a separate terminal). If either is missing, **skip the local run** — the pre-commit type-check in [AGENT_EXECUTION_GUIDE.md §3](../AGENT_EXECUTION_GUIDE.md#3-per-task-pre-commit-gate) catches syntax issues, and CI runs the full Playwright suite.
- **No VM SSH required.** This plan does not touch infra. Prod verification is a single UI action ("save a member") that the **user** runs post-deploy.

**Context — why this is safe:**
- Confirmed 2026-04-24: `Designations` (via `ChapterDesignation` + `RoleDefinition`) is the authoritative source of who holds which role. PPT generator, displays, auto-generate — all read from the new tables.
- Greped `.chapterRole` in src/ — every remaining hit is a **write-side** reference (form default, zod schemas, POST/PUT payloads, unused hook type field). Zero reads in production code paths.
- The test at `tests/ppt-builder.spec.ts:339` asserts `data.members.find(m => m.chapterRole)` against `/api/ppt/members` — but that endpoint's Prisma `select` does not include `chapterRole` ([src/app/api/ppt/members/route.ts:14-33](src/app/api/ppt/members/route.ts#L14-L33)), so the assertion has likely been stale since the select was tightened. Part of this cleanup is replacing that assertion with something that actually checks a live invariant.

**Scope boundaries:**
- ✅ Remove `chapterRole` field + enum from schema, column from DB.
- ✅ Remove all 7 code references (form, validation, hooks type, API POST/PUT, UI Select, stale test assertion).
- ❌ Do NOT touch the new `RoleDefinition` / `ChapterDesignation` / designations page code — it's the replacement, not part of this cleanup.
- ❌ Do NOT add a feature-flag or backwards-compat shim. The column is already shadow — there is nothing to compat-shim.

**Deploy-window risk (read before execution):**
- Prod deploy order is: `prisma migrate deploy` → app swap. Between those two steps (~30 seconds), the OLD container is serving requests against a DB that has already dropped the `chapterRole` column. If a user clicks "Save member" during that window, the OLD container's POST/PUT will 500 (column doesn't exist).
- Mitigations: (a) staff-only endpoint used rarely, (b) deploy window is <60 seconds, (c) rollback.sh catches post-swap failures and reverts. Memory `project_deploy_head1_bug` confirms rollback works.
- Alternative if you want zero risk: **split into two MRs** — MR1 ships code-only (strip references, leave column), MR2 drops column after MR1 has been in prod for a deploy cycle. Adds ~1 day of waiting; removes the 60-second risk window.
- **Default assumption in this plan: single MR.** If you want the split, stop after Task 6 (before the migration task), commit+push as MR1, then come back to Task 7 after MR1 is in prod.

---

### Task 0: Worktree + branch setup

Follow [AGENT_EXECUTION_GUIDE.md §2](../AGENT_EXECUTION_GUIDE.md#2-starting-a-plan-worktree-setup) with worktree `.worktrees/drop-chapter-role/` and branch `chore/drop-chapter-role-enum`:

```bash
# From repo root (d:\Projects\GoGreen)
git worktree add .worktrees/drop-chapter-role -b chore/drop-chapter-role-enum
cd .worktrees/drop-chapter-role
git remote -v   # expect only gitlab
npm ci
docker compose up -d db   # local Postgres — needed for Task 7 migration
```

This plan **does touch frontend** (MemberForm.tsx removal). Before starting Task 1, invoke both `frontend-design:frontend-design` and `ui-ux-pro-max` skills per [AGENT_EXECUTION_GUIDE.md §2a](../AGENT_EXECUTION_GUIDE.md#2a-required-execution-skills-the-full-stack) — even though this is a removal, confirming the remaining form looks balanced after the field goes away is worth the design-skill check. (The removal is a single Select block; the skills' main value here is sanity-checking that the adjacent Status field spacing doesn't look orphaned.)

Expected: clean worktree, fresh branch off main, local DB running and ready for Prisma operations. If `docker compose up -d db` reports an already-running container, check its state is consistent (`npx prisma migrate status`) before continuing; if stale, `docker compose down -v && docker compose up -d db` wipes.

---

### Task 1: Remove `chapterRole` from the Members form UI

**Files:**
- Modify: [src/components/forms/MemberForm.tsx](src/components/forms/MemberForm.tsx)

**Step 1: Delete the import**

Remove line 17:
```typescript
import { CHAPTER_ROLES, CHAPTER_ROLE_LABELS, type ChapterRole } from "@/lib/validations/member";
```

**Step 2: Remove the field from the form schema**

Delete line 27 from `memberFormSchema`:
```typescript
chapterRole: z.enum(CHAPTER_ROLES).nullable().optional(),
```

**Step 3: Remove the default value at line 81**

Delete the line:
```typescript
chapterRole: defaultValues?.chapterRole || null,
```

**Step 4: Remove the watcher at line 87**

Delete:
```typescript
const chapterRole = watch("chapterRole");
```

**Step 5: Remove the entire Chapter Role Select block at lines 178-200**

The whole `<div>` wrapped in `{showStatus && (...)}` that renders the Chapter Role dropdown. Keep the Status Select immediately following it — they're separate blocks.

**Step 6: Save, then type-check to catch any still-referenced bits**

Run: `npx tsc --noEmit` (there is no `npm run type-check` script in package.json — use the binary directly).

Expected: any residual `chapterRole` reference inside MemberForm.tsx surfaces. Fix until clean.

**Step 7: Commit**

```bash
git add src/components/forms/MemberForm.tsx
git commit -m "$(cat <<'EOF'
refactor(members): remove dead Chapter Role dropdown from MemberForm

The 9-item ChapterRole enum was superseded by DB-driven RoleDefinition +
ChapterDesignation on 2026-04-14. The dropdown still wrote to a column
that nothing reads anymore. Removing the UI; schema + column drop follow.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Remove `chapterRole` from zod validation schemas

**Files:**
- Modify: [src/lib/validations/member.ts](src/lib/validations/member.ts)

**Step 1: Delete the exports at lines 3-27**

Remove:
- `export const CHAPTER_ROLES = [...] as const;` (lines 3-13)
- `export type ChapterRole = (typeof CHAPTER_ROLES)[number];` (line 15)
- `export const CHAPTER_ROLE_LABELS: Record<ChapterRole, string> = {...};` (lines 17-27)

**Step 2: Delete the field from `createMemberSchema` at lines 53-56**

Remove:
```typescript
chapterRole: z
  .enum(CHAPTER_ROLES)
  .nullable()
  .optional(),
```

**Step 3: Delete the field from `updateMemberSchema` at lines 95-98**

Remove the same 4-line block.

**Step 4: Type-check**

Run the pre-commit gate per [AGENT_EXECUTION_GUIDE.md §3](../AGENT_EXECUTION_GUIDE.md#3-per-task-pre-commit-gate): `npm run lint && npx tsc --noEmit`

Expected: PASS. MemberForm.tsx is already clean from Task 1; nothing else imports `CHAPTER_ROLES` / `CHAPTER_ROLE_LABELS` / `ChapterRole` (verify with `git grep CHAPTER_ROLES` returning zero hits).

**Step 5: Commit**

```bash
git add src/lib/validations/member.ts
git commit -m "$(cat <<'EOF'
refactor(members): remove CHAPTER_ROLES exports and chapterRole zod fields

Drops the 9-item enum constants, the typed alias, the label map, and
the chapterRole field from both createMemberSchema and updateMemberSchema.
Part of the ChapterRole enum retirement — DB column drop follows.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Remove `chapterRole` from the API route write paths

**Files:**
- Modify: [src/app/api/chapters/[chapterId]/members/route.ts:142](src/app/api/chapters/[chapterId]/members/route.ts#L142) (POST handler)
- Modify: [src/app/api/chapters/[chapterId]/members/[id]/route.ts:146](src/app/api/chapters/[chapterId]/members/[id]/route.ts#L146) (PUT handler)

**Step 1: Delete the POST write**

In `src/app/api/chapters/[chapterId]/members/route.ts`, remove line 142:
```typescript
chapterRole: data.chapterRole ?? null,
```

**Step 2: Delete the PUT write**

In `src/app/api/chapters/[chapterId]/members/[id]/route.ts`, remove line 146:
```typescript
...(data.chapterRole !== undefined && { chapterRole: data.chapterRole }),
```

**Step 3: Type-check + lint**

Run: `npm run lint && npx tsc --noEmit`

Expected: PASS. The data destructure no longer has `chapterRole` (it was removed from the zod schemas in Task 2), so these writes becoming dead code is consistent.

**Step 4: Commit**

```bash
git add src/app/api/chapters/
git commit -m "$(cat <<'EOF'
refactor(api): stop writing chapterRole in member POST/PUT handlers

The field is gone from the zod schemas as of the previous commit, so
this is just removing the now-unreachable write lines. Column drop
follows in a subsequent commit.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Remove `chapterRole` from the useMembers hook type

**Files:**
- Modify: [src/hooks/useMembers.ts:16](src/hooks/useMembers.ts#L16)

**Step 1: Remove the field from the `Member` type**

Delete line 16:
```typescript
chapterRole: string | null;
```

**Step 2: Type-check + build**

Run: `npm run lint && npx tsc --noEmit && npm run build` (build catches prod-mode-only errors; important because this hook type is used by dashboard components).

Expected: PASS. No consumer of `useMembers` accesses `.chapterRole` (confirmed by `git grep '\.chapterRole'` in src/ returning zero hits after Tasks 1-3).

**Step 3: Commit**

```bash
git add src/hooks/useMembers.ts
git commit -m "$(cat <<'EOF'
refactor(hooks): drop chapterRole field from useMembers Member type

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Replace the stale chapterRole assertion in the Playwright test

**Files:**
- Modify: [tests/ppt-builder.spec.ts:338-340](tests/ppt-builder.spec.ts#L338-L340)

**Step 1: Understand what's there**

Current block (stale — `m.chapterRole` is never set since the endpoint's `select` doesn't include it):
```typescript
// Check member has role info
const memberWithRole = data.members.find((m: any) => m.chapterRole);
expect(memberWithRole).toBeDefined();
```

**Step 2: Replace with an assertion that actually checks a live invariant**

The test's intent seems to be "the /api/ppt/members endpoint returns meaningful member records." Replace the 3 lines with:

```typescript
// Members carry identity + company context used by PPT slides
const sample = data.members[0];
expect(sample.firstName).toBeTruthy();
expect(sample.lastName).toBeTruthy();
expect(sample.company).toBeTruthy();
```

Rationale: the selector at [src/app/api/ppt/members/route.ts:14-33](src/app/api/ppt/members/route.ts#L14-L33) guarantees these fields. Role assignment verification is already done by the immediately-following test `should return auto-generate preview from /api/ppt/auto-generate` which checks `data.byRole["President"]`, `data.byRole["Vice President"]`, etc. — no need to duplicate it here.

**Step 3: Run the Playwright test file locally (OPTIONAL)**

Requires: dev server running (`npm run dev` in a separate terminal) + Playwright browsers installed (`npx playwright install chromium` if first time).

```bash
npx playwright test tests/ppt-builder.spec.ts --grep "should return member names" --project=chromium
```

Expected: the updated test passes against the running dev server.

**If Playwright isn't set up locally:** SKIP this step. The type-check in Step 4 catches syntax errors; CI runs the full Playwright suite on MR open.

**Step 4: Type-check to catch syntax errors**

Run: `npx tsc --noEmit`

Expected: PASS.

**Step 5: Commit**

```bash
git add tests/ppt-builder.spec.ts
git commit -m "$(cat <<'EOF'
test(ppt-builder): replace stale chapterRole assertion with identity check

The /api/ppt/members Prisma select doesn't include chapterRole, so the
old assertion was effectively dead. Role coverage is already handled
by the /api/ppt/auto-generate test that follows.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Full-app verification before touching the DB

**Files:** None — verification step.

**Step 1: Clean check**

Run: `git grep -n 'chapterRole\|ChapterRole\|CHAPTER_ROLES' src/ tests/ prisma/schema.prisma`

Expected output: exactly 3 matches, all in `prisma/schema.prisma`:
1. `enum ChapterRole {` declaration (line ~63)
2. The 9 enum values
3. `chapterRole ChapterRole?` field on Member (line ~179)

Any hit outside `prisma/schema.prisma` means Tasks 1-5 missed a spot — go back and fix before proceeding.

**Step 2: Full local verification**

Run: `npm run lint && npx tsc --noEmit && npm run build`

Expected: all pass. Build is important — it catches production-mode-only errors.

**Step 3: Run the unit test suite**

Run: `npm run test:unit`

Expected: all pass. (Playwright tests are CI-run; don't block here.)

**Step 4: If using the two-MR split — STOP HERE**

If you want the safer two-phase rollout described in the plan header, this is the boundary. Push the branch, open MR 1 titled "chore(members): remove ChapterRole code references", let it merge + deploy, then come back for Task 7 in a fresh branch.

If going single-MR: proceed to Task 7.

---

### Task 7: Drop the column and the enum via Prisma migration

**Files:**
- Create: `prisma/migrations/20260424_drop_chapter_role/migration.sql`
- Modify: [prisma/schema.prisma:63-73](prisma/schema.prisma#L63-L73) (enum) and [prisma/schema.prisma:179](prisma/schema.prisma#L179) (field)

**Step 1: Remove the field from the Member model**

Delete the field line from schema.prisma (around line 179):
```prisma
chapterRole  ChapterRole?
```

**Step 2: Remove the enum declaration**

Delete the whole `enum ChapterRole { ... }` block at lines 63-73.

**Step 3: Generate the migration**

Run: `npx prisma migrate dev --name drop_chapter_role --create-only`

The `--create-only` flag lets you inspect the generated SQL before applying. Expected generated SQL (approximate):

```sql
-- AlterTable
ALTER TABLE "Member" DROP COLUMN "chapterRole";

-- DropEnum
DROP TYPE "ChapterRole";
```

If Prisma writes something extra (e.g. re-ordering columns, renaming constraints), scrutinize it — those are the risky bits, not the two statements above.

**Step 4: Match the repo's migration-folder naming convention**

Prisma generates a folder like `prisma/migrations/20260424091530_drop_chapter_role/`. The repo convention is shorter date-only prefixes (`20260417b_*`, `20260420_*`). Rename:

```bash
# Replace <generated_ts> with the actual timestamp folder Prisma created
mv prisma/migrations/<generated_ts>_drop_chapter_role \
   prisma/migrations/20260424_drop_chapter_role
```

Also update the entry in `prisma/migrations/migration_lock.toml` if Prisma wrote one referencing the old folder name — open the file and rename any reference.

**Step 5: Apply locally**

Run: `npx prisma migrate dev`

Expected: migration applies cleanly to local dev DB. Prisma automatically runs `prisma generate` afterwards, so the TS client stops exposing `chapterRole`.

If the migration fails with `column "chapterRole" does not exist` it means the local DB is ahead of the schema somehow — reset with `docker compose down -v && docker compose up -d db && npx prisma migrate deploy` and retry.

**Step 6: Full verification again**

Run: `npm run lint && npx tsc --noEmit && npm run build && npm run test:unit`

Expected: all pass. Prisma-typed queries no longer include `chapterRole` in return types, which is why the type-check is especially load-bearing here — it catches any code path that still referenced the field via a Prisma query.

**Step 7: Commit**

```bash
git add prisma/
git commit -m "$(cat <<'EOF'
chore(db): drop Member.chapterRole column and ChapterRole enum

Destructive forward-only migration. Column was shadow data since the
RoleDefinition + ChapterDesignation system landed 2026-04-14; verified
zero live reads in src/ (only the code references removed in prior
commits, which had not yet reached the DB).

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Pre-merge local smoke (OPTIONAL but recommended)

Requires: full stack running locally. If the agent doesn't have the full dev stack available (e.g. no `.env` with secrets), skip this task and mark the local smoke as "deferred to user" in the MR description.

**Step 1: Spin up the full stack with the new migration**

```bash
docker compose up -d --build
# Wait ~60 seconds for app to boot; Prisma migrate deploy runs as part of app start.
curl -sf http://localhost:3000/api/health
```

Expected: 200 OK.

**Step 2: Golden-path smoke through the UI (user runs this, not the agent)**

The agent cannot drive a browser. Tell the user to:
1. Navigate to Members page → open any member → save without changes. Expect: successful save, no "Chapter Role" dropdown visible.
2. Navigate to Designations page → verify role list loads correctly.
3. Navigate to PPT Builder → click "Auto-generate" → expect roles populated (President, Vice President, etc.).
4. Navigate to Members page → "Add Member" → create a throwaway test member. Expect: form has no Chapter Role field, save succeeds.

**Step 3: If a UI step fails, rollback locally and diagnose**

```bash
git reset --hard HEAD~7   # rolls back all plan commits
docker compose down -v    # wipes the local DB
docker compose up -d --build
```

Don't push a broken branch. Diagnose, re-plan, re-execute.

---

### Task 9: Open the MR + watch deploy + update memory

Follow [AGENT_EXECUTION_GUIDE.md §4-§8](../AGENT_EXECUTION_GUIDE.md#4-mr-creation) for the full flow. The plan-specific bits:

**MR title:** `chore(members): retire ChapterRole enum and column`

**MR body:**
```markdown
## Why
Phase 2 of the 2026-04-14 migration to DB-driven roles. `RoleDefinition` +
`ChapterDesignation` have been the authoritative source of role assignments
for 10 days; the old `ChapterRole` enum + `Member.chapterRole` column are
fully shadow data. Confirmed 2026-04-24: zero live reads in src/.

## What
- Remove Chapter Role dropdown from MemberForm.
- Remove CHAPTER_ROLES / ChapterRole exports + field from member zod schemas.
- Stop writing chapterRole in POST/PUT member API handlers.
- Drop the field from useMembers Member type.
- Replace stale chapterRole assertion in ppt-builder.spec.ts with a live
  identity check.
- Destructive Prisma migration drops `Member.chapterRole` column and
  `ChapterRole` enum type.

## Deploy-window note
Prod runs `prisma migrate deploy` before the app swap. There's a ~30-60s
window where the OLD container could attempt a member POST/PUT against a
column-less DB and 500. Given (a) member CRUD is staff-only and rarely
touched, (b) rollback.sh catches post-swap failures, (c) no FKs reference
this column — single-MR is acceptable. If it trips, the retry succeeds.

## Verification
- [x] git grep 'chapterRole\|ChapterRole' src/ tests/ → clean
- [x] Local: lint + tsc --noEmit + build + test:unit all green
- [x] Local docker smoke (or deferred to user): Members save works,
  Designations page intact, PPT auto-generate populates roles
- [ ] CI pipeline green
- [ ] Prod deploy lands without rollback
- [ ] Post-deploy smoke (user): save a test member in prod, no 500
```

**Deploy watch:** [AGENT_EXECUTION_GUIDE.md §5](../AGENT_EXECUTION_GUIDE.md#5-watching-the-deploy).

**If rollback triggers:** [AGENT_EXECUTION_GUIDE.md §6](../AGENT_EXECUTION_GUIDE.md#6-if-the-deploy-rolls-back). For THIS plan specifically: a rollback means either (a) an OLD-container member-save hit the column-less DB during the window (see deploy-window note — user retries succeed, not a code fix), OR (b) the migration itself failed to apply, which would mean the DB state diverged from schema expectations. (b) is serious — stop and investigate with the user before any retry.

**Post-deploy smoke (user runs):**
- Open `https://kronos.letsdoitsmartly.com/members` → edit any member → save. Expect no 500.
- If 500: capture the toast error, revert the Prisma migration reference (not easy — would need a restore-column migration), and escalate.

**Memory update on success** (per [AGENT_EXECUTION_GUIDE.md §8](../AGENT_EXECUTION_GUIDE.md#8-memory-update-on-success)):
1. Edit `C:\Users\Administrator\.claude\projects\d--Projects-GoGreen\memory\project_pending_features.md` — remove the "Phase 2 cleanup still pending" paragraph. Keep the seating-arrangement section as that work remains.
2. Edit `MEMORY.md` line: `- [Pending Features](project_pending_features.md) — Seating layout page` (drop the "Phase 2 enum cleanup" mention since it's done).

---

## Out-of-scope follow-ups

1. **Members import from CSV** — If there's any CSV import/export that mentions a chapterRole column, it'll need a header rename. Not seen in grep; not in scope.
2. **Migration hygiene** — The `prisma/migrations/` folder uses date-prefixed names (`20260417b_*`, `20260420_*`). Match that convention when Prisma generates `20260424_drop_chapter_role/`. If Prisma picks a different timestamp, rename manually.
