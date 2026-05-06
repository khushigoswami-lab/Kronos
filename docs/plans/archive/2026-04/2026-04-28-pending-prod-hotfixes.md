# Pending prod hot-fixes & follow-up build (post-demo, fresh chat)

> Created 2026-04-28. **All items shipped 2026-04-29** — kept here for trace
> + post-merge verification checklist. Move to `docs/plans/archive/2026-04/`
> once verified in prod.
>
> | # | Item | Shipped via |
> |---|------|------------|
> | 1 | Persist template-KeyError container hot-patch via a proper MR | **MR !72** (commit 6689b3a) |
> | 2 | Silver Sponsor per-slide videos with name-labeled upload UI (option C) | **MR !79** (commit 0b6d284) |
> | 3 | Fix 16 MB `.pptx` upload (Next.js 16 body-size cap) | **MR !72** (bundled with #1) |
> | 4 | "Recalculate Scores" button on `/admin/chapters` | **MR !77** (commit 9cf148c) |
> | 5 | Seed missing `SlideDefinition` rows for Club Recognition | **MR !74** (commit eb4a129) |
> | 6 | PPTX auto-compression + cap bumps + public-profile video transcode (added during planning) | **MR !75** (commit 8f1b5e8) |
> | 7 | Drop duplicate phones-on-silent slide_02b (added during planning) | **MR !76** (commit 9985d4e) |
>
> **Bonus shipped 2026-04-29 outside this plan**: PowerTeam Announcement
> slide + Blank Template clone source — **MR !71** (commit 2adb79e).

---

## Live patches currently in the running container (will be wiped on next deploy!)

- Host: `ssh bni@192.168.2.25`
- Container: `bni-tlr-ppt-service-36`
- Patched file inside container: `/app/app.py`

The local source-of-truth for these patches is already committed in the worktree
at `.worktrees/fix-template-keyerror/` on branch `fix/ppt-template-keyerror`
(branched off `gitlab/main` at `84e2f3d`).

Until that branch ships through MR + deploy, **any rebuild of the ppt-service
container reverts these fixes** and `/slide-manager` + `/ppt-builder` Auto
Generate both break again.

---

## Item 1 — Persist `fix(ppt-service): tolerate missing template on DESIGNATION slides`

### Root cause

`slide_49b_silver_sponsor_video` was switched from `DATA_DRIVEN` → `DESIGNATION`
in MR !70 (C13 — Silver Sponsor video sequence). The `meeting_config.py` entry
for that slide intentionally omits `template` because DESIGNATION slides take
their template from `RoleSlideMapping.templateKey` injected by Node as
`_template_key` on the slide data.

But `app.py` read `slide_def['template']` unconditionally in two places:

1. `/slide-schemas` endpoint (line 520) → 500 INTERNAL SERVER ERROR →
   `/slide-manager` shows "Could not load schema: Failed to load slide schemas"
2. `/generate-full` endpoint (line 678 / 681 after the patch) → KeyError
   bubbles up as `'template'` to the user when clicking **Auto Generate**

### The patch (already applied to container; need to commit + ship)

```diff
@@ /slide-schemas serializer (~ line 520)
-            'template': s['template'],
+            'template': s.get('template'),

@@ /generate-full slide loop (~ line 678 → 681 after patch)
-            default_template = slide_def['template']
+            # DESIGNATION slides may intentionally omit `template` in
+            # meeting_config — their template comes from RoleSlideMapping.templateKey
+            # injected as `_template_key` on each emitted slide data dict.
+            default_template = slide_def.get('template')

@@ same loop, after `template = data.get('_template_key') or default_template`
+                if not template:
+                    # Slide_def has no static template AND Node sent no
+                    # _template_key — typically a DESIGNATION slide whose role
+                    # has no members assigned (or no role mapping at all).
+                    # Skip silently rather than KeyError'ing the whole deck.
+                    continue
```

### Steps to persist

```bash
cd .worktrees/fix-template-keyerror
git status                        # confirm only ppt-service/app.py changed
git add ppt-service/app.py
git commit -m "fix(ppt-service): tolerate missing template on DESIGNATION slides

slide_49b_silver_sponsor_video (and any other DESIGNATION slide whose
meeting_config entry omits 'template' on purpose) was crashing both
/slide-schemas and /generate-full with KeyError: 'template'. Use .get()
in both readers and skip render if neither static nor _template_key
is available — same effect as the slide being disabled.

Hot-patched into bni-tlr-ppt-service-36 on 2026-04-28T10:08Z during a
live demo; this commit just persists the patch so the next image build
doesn't revert it."
git push -u gitlab fix/ppt-template-keyerror
```

Open MR `fix/ppt-template-keyerror` → `main` on GitLab CE:
`https://192.168.2.30/tds/kronos/-/merge_requests/new?merge_request[source_branch]=fix/ppt-template-keyerror`

After merge + deploy, hot-fix #2 below ([16 MB upload](#item-3--fix-16-mb-pptx-upload-internal-server-error))
should ride along in the same MR if the fresh chat wants — but easier to keep
one-fix-per-MR.

---

## Item 2 — Silver Sponsor per-slide videos with name-labeled upload UI (option C)

### What the user actually wants

Today's C13 ships sponsor cards in the right place but **video** for each sponsor
is sourced from `MemberProfile.productServiceVideo` — which is the **wrong
source**. That field is for the public profile / weekly intro media, not for the
sponsor slot.

The user wants per-slot video uploads, labeled by the assigned sponsor's name,
that produce per-sponsor video slides in the deck:

```
slot 1 (slide_07 = "Silver Sponsor 1"):
  → Sponsor 1 card slide
  → Sponsor 1 video slide (full-bleed) — only if uploaded
  → Sponsor 2 card slide
  → Sponsor 2 video slide — only if uploaded
slot 2 (slide_49 = "Silver Sponsor 2"):  same pattern
slot 3 (slide_49b = "Silver Sponsor 3"): same pattern
```

### Slide-manager UI design (per Silver Sponsor 1/2/3)

```
Sponsor Videos (linked to assigned members):
  ┌─────────────────────────────────────────┐
  │ Deep Patel — Torque Elevators           │
  │ [Upload Video]  ✓ deep-video.mp4 (12 MB)│
  ├─────────────────────────────────────────┤
  │ Darshan Panchal — DIVINE PROJECTS       │
  │ [Upload Video]  (no video)              │
  └─────────────────────────────────────────┘
```

- Labels pulled live from `ChapterDesignation` for the role linked to this slide
- Stored as `SlideDefinition.config.sponsor_videos = { [memberId]: "/uploads/..." }`
  (keyed by memberId so reorders / member swaps don't break the linkage)

### Implementation plan

| Step | File | Change |
|------|------|--------|
| 1 | `src/lib/uploads/slide-content-upload.mjs` | Already supports `video` category — no change |
| 2 | `src/app/(dashboard)/slide-manager/fields/SponsorVideosField.tsx` (NEW) | Custom field renderer: fetch designations for the role linked to this slide, render N video uploads with member names as labels |
| 3 | `src/app/(dashboard)/slide-manager/fields/index.tsx` | Register `case "sponsor_videos": <SponsorVideosField …/>` |
| 4 | `src/hooks/useSlideSchemas.ts` | Add `"sponsor_videos"` to the field-type union |
| 5 | `ppt-service/meeting_config.py` | Add a `sponsor_videos` field-type entry on each of the 3 silver sponsor slides — purely so `/slide-schemas` exposes it |
| 6 | `src/lib/ppt/generators/designation-core.mjs` | In `emitSponsorSequence()`, **prefer** `slideDef.config.sponsor_videos[member.id]` over `member.productServiceVideo` when emitting `__unit: "video"` items |
| 7 | `prisma/migrations/20260429_silver_sponsor_video_slot/migration.sql` (NEW) | Optional: backfill empty `{ sponsor_videos: {} }` into the 3 silver sponsor slides' `config` (idempotent). Not strictly required because `Object.entries(undefined)` is guarded |
| 8 | `tests/unit/silver-sponsor-videos.test.mjs` (NEW) | Assert the generator picks per-slot uploads over profile videos |

### Files in scope (existing references)

- C13 ground truth: `src/lib/ppt/generators/designation-core.mjs:149-189` — `emitSponsorSequence()` is what currently reads `member.productServiceVideo`
- C13 migration that set up the 3 slots: `prisma/migrations/20260428_silver_sponsor_video_split/migration.sql`
- C13 plan + lineage: `docs/plans/2026-04-27-ppt-pages-overhaul.md` (under "Plan C13 — Silver Sponsor video interleaving")
- Python sponsor sequence template: `ppt-service/templates_sponsors.py` (`build_sponsor_unit`)
- Slide catalog entries (labels + display order): `src/lib/ppt-slides.ts`
- Role definitions seed: `src/lib/role-defaults.mjs`
- Designations page (where current assignments live): `src/app/(dashboard)/designations/page.tsx`
- ChapterDesignation order (the sort key): `src/lib/ppt/generators/designation-core.mjs:49-63`

### Test plan

1. `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run test:node`, `python -m pytest ppt-service/tests/`
2. Manually upload a video for Deep Patel via `/slide-manager` → "Silver Sponsor 1" → confirm it lands in `SlideDefinition.config.sponsor_videos["<deep-uuid>"]`
3. Auto Generate → open the deck → confirm: Deep card → Deep video → Darshan card → (no video, skipped)
4. Profile video (`MemberProfile.productServiceVideo`) takes effect for unrelated weekly slides — make sure we didn't break that path

### Acceptance

- 6 sponsors across 3 slots can each have an independent video uploaded from `/slide-manager`
- Upload UI shows the sponsor's full name + company so admin knows which is "first" vs "second"
- Reordering sponsors in `/designations` reorders the upload slots in `/slide-manager` automatically (memberId-keyed storage)
- Sponsors without videos simply skip the video slide (no blank or placeholder slide in the deck)
- `MemberProfile.productServiceVideo` continues to be ignored by silver sponsor slides (decoupled)

---

## Item 3 — Fix 16 MB `.pptx` upload "Internal Server Error"

### Root cause

`/api/chapters/:chapterId/slide-content/:slideId/upload` 500s on a 16 MB pptx.
Prod app logs show:

```
Request body exceeded 10MB for /api/chapters/.../slide-content/.../upload.
Only the first 10MB will be available unless configured.
See https://nextjs.org/docs/app/api-reference/config/next-config-js/middlewareClientMaxBodySize
Error uploading slide-content file: TypeError: Failed to parse body as FormData.
```

Next.js 16 introduced a **default 10 MB body limit** on App Router routes via
the middleware client. The upload validation in
`src/lib/uploads/slide-content-upload.mjs` allows pptx up to **250 MB**, video
up to **600 MB**, image up to **10 MB** — but the framework cuts off the
multipart body at 10 MB before any of that runs. Result: `formData()` throws,
500 reaches the client.

### Live container hotfix already applied (2026-04-28 ~14:25 IST)

`/app/server.js` inside `bni-tlr-app-69` was sed-edited to bump
`proxyClientMaxBodySize` from `10485760` (10 MB) → `629145600` (600 MB).
Container was restarted; health check + smoke tests confirm app is up.

Backup of original `/app/server.js` lives at
`/app/server.js.bak.before-bodylimit` inside the container — restorable in <30s
if needed.

**Important note about the config key name:** the prod log error message
references `middlewareClientMaxBodySize` per the docs URL, but the **actual
runtime key in Next.js 16.1.1 is `proxyClientMaxBodySize`** — verified by
grep'ing the inlined nextConfig JSON in `/app/server.js`. The proper MR must
use whichever name the installed Next.js version honours; if both are valid,
prefer `proxyClientMaxBodySize` since that's what's actually consumed at
runtime in 16.1.1.

This patch will be wiped on the next image rebuild — must be persisted by the
proper config edit below.

### The fix

Add to `next.config.ts`:

```ts
const nextConfig: NextConfig = {
  // …existing config…
  experimental: {
    cpus: 2,
    workerThreads: false,
    // Verified at runtime in 16.1.1 — the actual key is `proxyClientMaxBodySize`.
    // Docs URL references `middlewareClientMaxBodySize`; check the installed
    // version's accepted keys before merging. Use a plain integer (bytes) if
    // the string form '600mb' isn't accepted.
    proxyClientMaxBodySize: 629145600, // 600 MB — covers VIDEO_MAX_BYTES
  },
  // …
};
```

(Use `'600mb'` to align with the highest per-route validation cap. Can drop to
`'300mb'` if we want headroom for pptx+video pre-transcode but not anthems.)

### Why a global setting and not per-route

Next.js 16's body-size cap lives at the framework boundary — there is no
per-route override for App Router routes. The route handler can't even start
processing until the framework has decided whether to forward the body. The
PR that introduced this limit
([Next.js docs reference](https://nextjs.org/docs/app/api-reference/config/next-config-js/middlewareClientMaxBodySize))
explicitly directs callers to set it in `next.config`.

### Files in scope

- `next.config.ts` — add `experimental.middlewareClientMaxBodySize`
- `src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts` — no change needed (already has `runtime = "nodejs"` + `maxDuration = 300`)
- `src/lib/uploads/slide-content-upload.mjs` — no change (its caps stay authoritative for actual size validation)

### Test plan

- Upload a 16 MB `.pptx` via `/slide-manager` → "Networking Education Slides" or "Feature Presentation 1" → confirm 200 + URL returned
- Upload a 250 MB `.pptx` → confirm 200 (not blocked by either Next or validator)
- Upload a 251 MB `.pptx` → confirm proper 413 from validator (not framework 500)
- Re-test the small-file path: upload a 2 MB image → still 200

---

## Item 4 — "Recalculate Scores" button on `/admin/chapters` (SUPER_ADMIN only)

### Why

`POST /api/chapters/:chapterId/scores/recalculate` already exists and is
correctly gated to SUPER_ADMIN, but **no UI calls it**. Today it's only
reachable via curl. Score recalc is needed any time the chapter `annualFee`
changes (TYFCB scoring threshold scales with the fee), and that fee is edited
on `/admin/chapters` — so the button belongs right next to the fee field.

Auto-recalc still happens automatically after every BNI fetch
([api/internal/bni-fetch/submit](src/app/api/internal/bni-fetch/submit/route.ts))
and CSV import ([src/lib/import/processor.ts](src/lib/import/processor.ts)) —
this button is the manual escape hatch for the case where data was already
fetched before the fee changed.

CHAPTER_ADMIN: still cannot trigger this (intentional — they don't see
`/admin/chapters` at all; the route is gated to SUPER_ADMIN at the middleware
layer).

### Implementation

| File | Change |
|------|--------|
| `src/app/admin/chapters/page.tsx` (or whichever component renders the chapter row) | Add a `<Button variant="outline">Recalculate Scores</Button>` per chapter, opens a confirm dialog ("Recompute all monthly scores for `<name>`? This may take 10–30s.") |
| `src/hooks/useChapters.ts` (or new `useRecalculateScores.ts`) | TanStack mutation wrapper around `POST /api/chapters/:id/scores/recalculate`; on success toast `"Recalculated: ${monthsProcessed} months, ${membersProcessed} members"` |
| `src/app/api/chapters/[chapterId]/scores/recalculate/route.ts` | No change — already correctly returns `{ monthsProcessed, membersProcessed, chapterName }` and is SUPER_ADMIN-only |
| `tests/unit/recalculate-scores-button.test.tsx` (NEW) | Confirms confirm-dialog gate, success toast, error handling |

### UX detail

Recalc is **synchronous** today. Currently OK — Kronos at 80 members × 5
months runs in <5s. If we onboard a chapter with multi-year history (~50+
months), this could be 30s+. Defensive option for later: switch to
fire-and-forget with a polling status endpoint. Not needed now.

### Acceptance

- SUPER_ADMIN sees a "Recalculate Scores" button on each chapter row at `/admin/chapters`
- Clicking opens a confirm dialog naming the chapter
- On confirm: button shows a spinner, request fires, success toast shows month/member counts, dialog closes
- Error path: toast with the API error message, no UI lockup
- CHAPTER_ADMIN: button never appears (page is SUPER_ADMIN-only at middleware)

---

## Item 5 — Club Recognition (Silver / Vilfredo / Double Diamond) missing from generated deck

### Symptom

User reports: Club Recognition (Auto: Silver / Gold / Vilfredo / Diamond) "doesn't
seem to be working post the last deploy". Confirmed against the latest generated
deck (`/app/static/downloads/BNI_Kronos_Meeting_9226ea1a.pptx`, 11:32 IST,
2026-04-28): zero slides matching "silver club", "vilfredo", "double diamond",
or "diamonds" anywhere in the 269-slide deck — even though `meeting_data.json`
clearly contains:

```
slide_18_silver_club:        people: 6 (Stavan, Vivek, Prashant, Chirag, Jinal, Vishakha)
slide_19_vilfredo_club:      people: 5 (Arpi, Hegins, Dhrumil, Vyomesh, Nandesh)
slide_20_double_diamond_club: people: 2 (Purvi, Viral)
```

The generator (`src/lib/ppt/generators/rules-based.ts`) is producing the data
correctly. Python is dropping the slides at the enabled-filter stage.

### Root cause

The 3 Club slides have **no `SlideDefinition` row** in the Kronos chapter's DB:

```sql
SELECT "slideKey", "isEnabled", "slideType" FROM "SlideDefinition"
WHERE "chapterId"='612ceca3-d861-473f-981e-45e24f249c9b'
  AND "slideKey" IN ('slide_18_silver_club','slide_19_vilfredo_club','slide_20_double_diamond_club','slide_21_green_smiley','slide_37_champions','slide_46_weekly_presentation');
```

Returns: only `slide_21_green_smiley`, `slide_21b_5_consecutive_months`,
`slide_37_champions`, `slide_46_weekly_presentation`. The 3 Club slides are
absent. They exist in the TS catalog at
[src/lib/ppt-slides.ts:67-69](src/lib/ppt-slides.ts#L67) (RULES_BASED, multi_person),
but never got seeded into the chapter.

Why this only broke after MR !70: C10 added "strict mode" to Python's
`should_render_slide()` ([ppt-service/app.py:70-99](ppt-service/app.py#L70)):

- **Pre-MR-!70**: missing slide_id defaulted to `True` → club slides rendered fine
- **Post-MR-!70**: missing slide_id defaults to `False` → club slides skipped

The Node side `buildEnabledDict()` ([src/lib/ppt/build-enabled-dict.mjs](src/lib/ppt/build-enabled-dict.mjs))
builds the strict-mode dict from `allSlideDefs` (every SlideDefinition row).
Since the Club slides have no row, they get no entry in the dict, Python's
strict mode treats unknown slide_ids as `False`, deck loses the slides.

This is **C10 behaving exactly as intended**, just with an unseeded-data
prerequisite that wasn't caught.

### Fix (proper, via MR — not a one-shot SQL hotfix)

#### Part A — Idempotent migration to seed missing RULES_BASED slides for ALL existing chapters

`prisma/migrations/20260428b_seed_missing_rules_based_slides/migration.sql`:

```sql
-- Seed SlideDefinition rows for RULES_BASED slides that exist in the TS
-- catalog but never got into a chapter's SlideDefinition table. Targets
-- the Club Recognition trio specifically (the ones currently missing
-- from prod). Idempotent — ON CONFLICT DO NOTHING per (chapterId, slideKey).
--
-- Why isEnabled=true:
--   - These slides existed pre-MR-!70 with default-true behavior and chapters
--     had no UI surface to toggle them off. So "enabled" preserves the
--     historical render behavior. Chapters that don't want them can flip
--     them off via /slide-manager — same as any other slide.

INSERT INTO "SlideDefinition"
  (id, "chapterId", "slideKey", label, "slideType", section, "templateKey",
   "displayOrder", "isEnabled", "isCustom", config, "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  c.id,
  s.slideKey,
  s.label,
  'RULES_BASED'::"SlideType",
  'Clubs & Recognition',
  'multi_person',
  s.displayOrder,
  true,
  false,
  '{}'::jsonb,
  NOW(),
  NOW()
FROM "Chapter" c
CROSS JOIN (VALUES
  ('slide_18_silver_club',         'Silver Club Members (>=4 lifetime sponsors)',         18),
  ('slide_19_vilfredo_club',       'Vilfredo Club Members (>=8 lifetime sponsors)',       19),
  ('slide_20_double_diamond_club', 'Double Diamond Club Members (>=12 lifetime sponsors)', 20)
) AS s(slideKey, label, displayOrder)
ON CONFLICT ("chapterId", "slideKey") DO NOTHING;
```

#### Part B — Fix the latent seed bug

[`src/lib/seedRoleDefaults.ts:138-162`](src/lib/seedRoleDefaults.ts#L138) (the
sync branch) inserts **any newly-added catalog slide as `isEnabled: false`**.
That means **every future RULES_BASED slide added to `SLIDE_CATALOG` will
silently fail to render for existing chapters** until someone manually toggles
it on.

Two sub-options for how to fix:

- **B1 (minimal)**: When syncing new RULES_BASED slides, default `isEnabled: true`
  (these are auto-populated by generators, no chapter customization needed).
  All other slide types stay `false` (admin opts in).
- **B2 (cleaner)**: Same as B1, but also extend the sync to handle any
  RULES_BASED slide already-disabled in DB but expected to be enabled by the
  generator's documented contract. Probably overkill — admin can re-toggle.

Pick B1 unless the fresh chat sees other surprises during testing.

#### Files in scope

| File | Change |
|------|--------|
| `prisma/migrations/20260428b_seed_missing_rules_based_slides/migration.sql` (NEW) | Part A migration above |
| `src/lib/seedRoleDefaults.ts` (line 157) | Part B: in the sync branch, set `isEnabled: slide.type === "RULES_BASED" ? true : false` |
| `tests/unit/seed-default-slides-rules-based.test.mjs` (NEW) | Confirms newly-synced RULES_BASED slides default to enabled |

### Verification

1. After migration applied: `SELECT "slideKey","isEnabled" FROM "SlideDefinition" WHERE "slideKey" IN ('slide_18_silver_club','slide_19_vilfredo_club','slide_20_double_diamond_club') ORDER BY "slideKey";` → 3 rows × n chapters, all `isEnabled=true`.
2. Click Auto Generate → download deck → verify Silver Club / Vilfredo / Double Diamond slides appear at deck positions 18/19/20 (or wherever displayOrder lands them) with the right member rosters and photos.
3. Toggle one off in `/slide-manager` → save → regenerate → confirm it disappears (proves the strict-mode filter still works correctly for opted-out cases).

### Acceptance

- All 3 Club slides render in the deck with correct rosters
- DB query above shows 3 enabled rows per chapter
- Future RULES_BASED slides added to `SLIDE_CATALOG` (e.g. Gold Club, 3-Diamonds, 4-Diamonds when their Python configs land) automatically enable themselves on next chapter touch
- C10 strict-mode behavior preserved for non-RULES_BASED slides

---

## Already applied (no action needed; for context)

### MR !70 (commit `84e2f3d`, deployed pipeline 168)

| # | What | Where the code lives |
|---|------|----------|
| 1 | `csv-import` rows in `MonthlyScore` are sticky (PALMS recalc skips them) | `src/lib/scoring/calculator.ts` |
| 2 | `resolveAssetPaths` self-corrects poisoned `/app/uploads/...` paths | `src/lib/ppt/bundle.ts` + `src/app/api/ppt/route.ts` |
| 3 | C13 Silver Sponsor video sequence (3 slots × 2 sponsors via `sponsor_video_sequence`) | DB migration `20260428_silver_sponsor_video_split`, `src/lib/role-defaults.mjs`, `src/lib/ppt-slides.ts` |
| 4 | C4 type-union completeness in `useSlideSchemas.ts` (added `pptx`, `visitor_list`, `slot_list`, `number`) | `src/hooks/useSlideSchemas.ts` |
| 5 | C10 catalog-wins in `buildEnabledDict` (re-activation works) | `src/lib/ppt/build-enabled-dict.mjs` |

### One-shot prod data fixes (idempotent if needed again)

| What | Effect |
|------|--------|
| `psql -f /tmp/evolution-import-clean.sql` (397 UPSERTs, INSERTs only) | 247 csv-import rows in `MonthlyScore` for 2025-10..2026-03; 7 Green Smiley qualifiers (Arpi/Arpit/Dhaiwat/Gaurang/Karan/Kinnari/Mit) |
| `python3 /tmp/normalize_meeting_data_paths.py` inside `bni-tlr-ppt-service-36` | 300 poisoned paths in `meeting_data.json` rewritten back to `/uploads/...` URL form |

Backup of pre-normalization meeting_data: `/app/data/meeting_data.json.bak.20260428_095458` inside `bni-tlr-ppt-service-36`.

The `gen-evolution-sql-from-prod.js` script writes 2 header lines (`Matched: 83,
Unmatched: 1` / `Unmatched: ['Amey Upadhye']`) to stdout before the SQL — strip
them with `grep ^INSERT` before piping to `psql -f`. The cleaned file was at
`/tmp/evolution-import-clean.sql` on the dev host.

---

## Quick context the fresh chat will need

- Stack: Next.js 16 + React 19 + Prisma 5 + Python Flask (`ppt-service`) + Postgres + Traefik, all Docker, deployed via GitLab CE pipelines on a single VM.
- Dev host: `d:\Projects\GoGreen` on Windows Server 2022, bash shell.
- Worktrees live at `.worktrees/<topic>/` — see `git worktree list`.
- Single git remote `gitlab` at `https://192.168.2.30` (self-signed TLS — every `curl` needs `-k`; `GITLAB_TOKEN` env var holds the PAT).
- Prod VM: `ssh bni@192.168.2.25` (passwordless sudo, key-auth only).
- App container: `bni-tlr-app-69`. PPT-service container: `bni-tlr-ppt-service-36`. DB container: `bni-tlr-db-1` (Postgres 15, db `bni_tlr`, user `bni_user`).
- Kronos chapter UUID: `612ceca3-d861-473f-981e-45e24f249c9b`
- Standing project conventions live in `CLAUDE.md` — read first.
- Workflow guide: `docs/AGENT_EXECUTION_GUIDE.md` (worktree → per-task pre-commit gate → MR → deploy watch).
- Use the skill stack on item 2 specifically: `superpowers:using-git-worktrees`, `superpowers:subagent-driven-development`, `superpowers:test-driven-development`, `superpowers:verification-before-completion`, `frontend-design:frontend-design`, `ui-ux-pro-max`.

## Suggested execution order in the fresh chat

1. Sanity-check that the live demo is over and the user is back at the keyboard.
2. **Item 1** — open MR for the `fix/ppt-template-keyerror` worktree (single-file commit; ~10 min including pipeline).
3. **Item 3** — bump `middlewareClientMaxBodySize` in `next.config.ts`, ship as small MR. Watch out: `experimental.middlewareClientMaxBodySize` is documented in the URL inside the prod log error message, double-check the exact key name against the installed Next.js 16 docs in `node_modules/next/` if needed.
4. **Item 2** — the build. Worktree `feat/silver-sponsor-per-slot-videos`, follow the implementation steps table above, ship as a single MR with tests + a Prisma migration if you choose to seed.
5. After all 3 land + deploy: ask user to verify each in prod, then move this plan to `docs/plans/archive/2026-04/`.
