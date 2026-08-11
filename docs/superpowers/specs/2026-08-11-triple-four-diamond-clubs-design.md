# Triple and Four Diamond Club Recognition Design

**Date:** 2026-08-11
**Status:** Approved functional design; written specification awaiting review
**Target repository:** `tds/kronos`
**Target branch:** `main`, through a merge request only

## Summary

Extend the existing automatic Clubs & Recognition PPT flow with two exclusive
lifetime-sponsorship tiers:

- Triple Diamond Club: 18 through 23 lifetime sponsorships.
- Four Diamonds Club: 24 or more lifetime sponsorships.

Members continue to qualify for only their highest tier. Empty tiers do not
produce a PowerPoint slide or consume a slide number. The existing production
data requires no manual member assignment: at the time of verification,
Triple Diamond had zero active qualifiers and Four Diamonds had one.

This is a narrow extension of the current rules-based system. It does not add a
manual recognition workflow, change scoring, or change member activity data.

## Source-of-truth semantics

Club qualification uses the latest monthly `RawActivityData` row's
`rawRowData.lifetimeSponsorships` value. This is the lifetime Sponsor Report
aggregate already used by the existing Silver, Vilfredo, and Double Diamond
slides. It is not the rolling six-month `sponsorships` scoring field and it is
not a new induction-event model.

The generator evaluates thresholds from highest to lowest and assigns each
member to exactly one tier:

| Lifetime sponsorships | Highest tier | Rendered in this change |
|---:|---|---|
| 24+ | Four Diamonds Club | Yes |
| 18-23 | Triple Diamond Club | Yes |
| 12-17 | Double Diamond Club | Existing slide |
| 8-11 | Vilfredo Club | Existing slide |
| 6-7 | Gold Club | No; existing unsupported gap remains |
| 4-5 | Silver Club | Existing slide |
| 0-3 | No club | No |

Health counts must use these same exclusive partitions. In particular, health
must not continue reporting 18+ members as Double Diamond or 6-7 members as
Silver when the generator assigns them to a higher unsupported/supported tier.
This alignment does not add a Gold Club slide.

This feature preserves the current membership scope: the generator and health
query the same latest-month raw rows and do not add a new `Member.status`
filter. The worker's current import matching remains responsible for which
members have current raw rows. Status-filtering or historical-row cleanup is a
separate concern.

## Slide identities and presentation

Add two canonical, non-custom slide definitions:

| Slide key | Label | Type | Template | Section |
|---|---|---|---|---|
| `slide_20a_triple_diamond_club` | Triple Diamond Club Members (18-23 lifetime sponsors) | `RULES_BASED` | `multi_person` | Clubs & Recognition |
| `slide_20b_four_diamonds_club` | Four Diamonds Club Members (24+ lifetime sponsors) | `RULES_BASED` | `multi_person` | Clubs & Recognition |

The rendered titles are `Triple Diamond Club` and `Four Diamonds Club`.
Both reuse the existing club `multi_person` layout, people-card shape, photo
handling, and descending lifetime-sponsorship ordering. No new visual template
or Slide Manager editor is required.

The new slides sit immediately after Double Diamond in this order:

1. Double Diamond Club
2. Triple Diamond Club
3. Four Diamonds Club

## Components

### Rules generator

Update `CLUB_TIERS` in `src/lib/ppt/generators/rules-based.ts`:

- Map the 24+ tier to `slide_20b_four_diamonds_club` and label it Four
  Diamonds Club.
- Map the 18+ tier to `slide_20a_triple_diamond_club` and label it Triple
  Diamond Club.
- Preserve highest-threshold-first evaluation and highest-tier-only
  assignment.
- Preserve the existing generated `people` payload and descending sort.

No scoring calculation, importer, worker report, or member table changes are
needed.

### TypeScript catalog and Python renderer

Add both slides to `SLIDE_CATALOG` in `src/lib/ppt-slides.ts` as
`RULES_BASED`/`multi_person` entries.

Add matching `MEETING_SLIDES` definitions to
`ppt-service/meeting_config.py`. Each definition has a title field and a
`person_list` people field, matching the three existing supported club slides.
The slide keys, titles, section, template, and field names must match across
Node and Python.

### Existing-chapter database migration

Add one committed Prisma SQL migration that creates the two
`SlideDefinition` rows for every existing chapter:

- `isEnabled = true`
- `isCustom = false`
- `slideType = RULES_BASED`
- `templateKey = multi_person`
- `config = {}`
- section and labels exactly as specified above

The migration inserts the slides immediately after the chapter's Double
Diamond slide and preserves the relative order of later slides. The ordering
algorithm is explicit:

1. Preflight every chapter and count the two target keys.
2. A chapter with neither target is eligible for insertion; a chapter with
   both is already complete and is a no-op.
3. A chapter with exactly one target is an invalid partial state. Fail before
   mutating any chapter rather than guessing at order.
4. For each eligible chapter, shift every later non-target slide by two,
   insert Triple at `doubleDiamondOrder + 1`, and insert Four at
   `doubleDiamondOrder + 2`.
5. Enforce `(chapterId, slideKey)` conflict protection on both inserts.

This makes a complete re-run idempotent while preserving deterministic
ordering and preventing a partial seed from silently creating duplicate or
ambiguous `displayOrder` values. The migration changes no `Member`,
`RawActivityData`, `MonthlyScore`, designation, or role-mapping rows.

The rows must remain non-custom. Older application/PPT images ignore unknown
non-custom slide IDs, which makes the additive migration safe if application
images roll back. They must not be sent to older Python images as synthesized
custom slides.

### Empty-tier suppression

The rules generator already omits data for an empty tier, but persisted enabled
slides can otherwise reach Python with only default title data and produce an
empty title slide.

Add a targeted auto-generation guard for the two new Diamond slide keys. A new
tier is enabled for a generated deck only when its final payload contains a
non-empty `people` array. The guard applies after generator/config/manual-data
merging so an explicitly supplied non-empty `people` payload remains valid.

Do not add a generic `RULES_BASED` empty-data rule. Other entries have distinct
contracts, and `slide_21b` is currently classified as rules-based while using a
static configured value.

Apply the same targeted final-payload check in all three enabled-dictionary
paths: `/api/ppt/auto-generate`, `/api/ppt/generate-bundle`, and `/api/ppt`.
This intentionally suppresses an empty Triple/Four payload even when the
caller is the manual builder or bundle flow; any non-empty caller-supplied
`people` array still renders. No other slide key is affected.

### Health and numbering

Extend `RulesBasedCounts` and its query result with:

- `tripleDiamondClub`: count of 18-23.
- `fourDiamondsClub`: count of 24+.

Align existing club ranges with the generator:

- Silver: 4-5.
- Vilfredo: 8-11.
- Double Diamond: 12-17.

Add both new slide keys to the rules-based health map. Zero qualifiers produce
`NO_DATA`; one or more produce `OK`. Notes identify the exact threshold and
continue to explain that missing lifetime data requires a fresh worker fetch.

Slide numbering uses zero rendered slides for an empty Triple/Four tier and one
rendered slide for a populated tier. The current expected production result is
zero positions for Triple and one position for Four.

## Data flow

1. The existing BNI worker imports the lifetime Sponsor Report aggregate into
   `rawRowData.lifetimeSponsorships`.
2. Auto-generation reads the latest monthly raw rows.
3. The club generator assigns each member to the highest exclusive tier.
4. It emits a `people` payload only for populated supported tiers.
5. The enabled-dictionary guard suppresses an empty Triple/Four slide.
6. Python renders each enabled populated tier with `multi_person`.
7. Health and numbering use the same exclusive thresholds and zero-slide
   behavior.

## Error and compatibility behavior

- Missing, blank, or non-numeric lifetime sponsorship data is treated as zero
  for club assignment and does not qualify a member.
- An empty tier is an expected state, not an error.
- No deck should be generated during the short mixed-version production
  rollout. A new app talking to an old PPT container can safely omit the new
  slides until the PPT-service swap completes.
- Production acceptance begins only after the complete deploy job is green.
- Automatic image rollback does not reverse Prisma migrations. The two
  additive non-custom rows may remain, but old images ignore them. The deploy
  script also takes a pre-migration database backup.

## Testing

Implementation follows test-first development. Required coverage:

1. Generator threshold tests at 17, 18, 23, and 24, proving exclusive
   Double/Triple/Four assignment and highest-tier-only behavior.
2. Catalog integrity tests for both TypeScript entries, both Python entries,
   exact keys/templates/labels, and the migration seed.
3. Health tests for zero and non-zero Triple/Four counts and the corrected
   Silver/Double partitions.
4. Numbering tests proving empty tiers consume zero positions and populated
   tiers consume one.
5. Auto-generation tests proving an empty Triple/Four payload is disabled and
   a non-empty `people` payload remains enabled.
6. Python meeting-config/template tests for both new slides.
7. TypeScript lint/typecheck, Vitest, Node tests, Python tests, and production
   build are all run before the merge request. Lint, typecheck, build, Vitest,
   Python tests, and every Diamond-targeted test must pass. The Node-suite gate
   is no new failures relative to the exact documented six-test baseline.

Baseline note: current `main` has six stale assertions in
`tests/unit/seed-role-defaults-silver-sponsors.test.mjs`. They expect the old
`sponsor_video_sequence` mapping, while production intentionally uses
`presenter_card` plus separate video slides. Silver Sponsor runtime is working
and is outside this feature. The Diamond change must introduce no additional
failures; the pre-existing six failures are reported separately and are not
silently modified in this branch.

## Delivery and production acceptance

Work occurs in the isolated `feat/triple-four-diamond-clubs` branch based on
the verified current `gitlab/main` commit. Delivery is through a merge request;
there is no direct push to `main` and no manual production SQL.

After approval and merge, the existing `main` pipeline:

1. Builds immutable app, PPT-service, and worker images.
2. Takes a pre-migration database backup.
3. Runs `npx prisma migrate deploy` in a temporary app container.
4. Rolls the app and PPT service and verifies their image tags.
5. Restarts the worker and runs the external health smoke test.

Production acceptance requires all of the following:

- The deploy job completes without rollback.
- `/api/health` returns healthy.
- Slide Manager lists Triple Diamond and Four Diamonds in Clubs & Recognition,
  ordered after Double Diamond.
- Slide health reports Triple as `NO_DATA` and Four as `OK` for the currently
  verified member list.
- A newly generated production deck contains no empty Triple Diamond slide.
- The deck contains exactly one Four Diamonds slide with the current qualifying
  member.
- The qualifying member appears only in Four Diamonds, not Double or Triple.
- Slide numbering has no gap for the omitted Triple slide.

## Non-goals

- Adding or rendering Gold Club for 6-7 lifetime sponsorships.
- Changing the Silver Sponsor A-F designation/video system.
- Adding a manual club assignment or club override UI.
- Changing the BNI worker's report source or historical sponsorship totals.
- Adding club recognition to Traffic Lights, CSV, PDF, public scoreboard, or
  member-profile reporting.
- Refactoring all rules-based slide suppression or the generic recognition
  architecture.
