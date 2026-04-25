# Rules-Based Slides — Combined Execution Wrapper

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute this wrapper task-by-task.
>
> This is NOT a new specification. It is an execution wrapper that sequences tasks from two existing plans onto a single branch so they can run in ONE session via subagent-driven-development.

**Referenced plans (read both in full before starting):**
- [2026-04-17-rules-based-refactor-plan.md](2026-04-17-rules-based-refactor-plan.md) — Plan 1 (classification + relocation + `slide_21b`)
- [2026-04-17-rules-based-data-sources-plan.md](2026-04-17-rules-based-data-sources-plan.md) — Plan 2 (PALMS / SLIPS_AUDIT sources + Champions expansion)

**Goal:** Execute both plans sequentially on one branch, one MR, single subagent-driven session.

**Branch:** `feat/ppt-rules-refactor-combined` (off `main`, AFTER the concurrent `feat/ppt-slide-health-exclusivity` branch has been pushed + merged to main).

**Architecture:** Behaviour-preserving changes from Plan 1 land first (Tasks 1–8), then behaviour-changing data-source swaps and Champions expansion from Plan 2 (Tasks 9–14). Single MR at the end.

---

## Pre-flight (replaces Plan 1 Task 0 AND Plan 2 Task 0)

### Combined Task 0: Branch + baseline

**Step 1: Verify concurrent health/exclusivity branch is merged to main**

```bash
cd d:/Projects/GoGreen
git fetch origin
git log origin/main --oneline -30 | grep -iE "slide-health|template-divergence|exclusivity|SLIDE_SPEC_MAP"
```
Expected: at least one matching commit on `main` (most recent of `fd333f6`, `c831378`, `16a3526`, or equivalent). If NOTHING matches, STOP — do NOT start on unmerged concurrent work.

**Step 2: Branch from updated main**

```bash
git checkout main && git pull
git checkout -b feat/ppt-rules-refactor-combined
```

**Step 3: Verify baseline (all must pass before starting)**

Run in parallel:
- `npx tsc --noEmit` → exit 0
- `node --test tests/unit/*.test.mjs` → all pass, `# fail 0`
- `npx next build` → exit 0

If anything fails on `main`, STOP — fix the baseline first.

**Step 4: Capture prod PPT baseline for later comparison**

```bash
curl -s -o /tmp/ppt-before.pptx https://kronos.letsdoitsmartly.com/api/ppt/auto-generate -X POST
ls -la /tmp/ppt-before.pptx
```
Expected: file > 50KB. Keep for final diff in Combined Task 15.

---

## Task sequence

Execute in this exact order. Each row maps a combined task number to the full task text in its source plan. The implementer subagent for each task should receive the **full text** from the referenced plan task, plus the **deviations** noted here.

| # | Task | Source | Deviations from source |
|---|---|---|---|
| 1 | Extract `consecutive-green-members` helper (TDD) | Plan 1 Task 1 | None |
| 2 | Refactor `slide_21_green_smiley` to use helper | Plan 1 Task 2 | None |
| 3 | Implement `slide_21b_5_consecutive_months` | Plan 1 Task 3 | None |
| 4 | Catalog flips + integrity test | Plan 1 Task 4 | None |
| 5 | Relocate `slide_46_weekly_presentation` | Plan 1 Task 5 | None |
| 6 | Relocate `slide_66_referrals_testimonials` | Plan 1 Task 6 | None |
| 7 | Relocate `slide_58` + `slide_83–86` weekly-stat sums | Plan 1 Task 7 | None — source stays `MonthlyScore` here; Tasks 11 & 12 will swap sources next |
| 8 | Add `fiveConsecutiveGreen` count to `rules-based-counts.ts` | Plan 1 Task 8 | None |
| 9 | Extract `top-by-metric` pure helper (TDD) | Plan 2 Task 1 | None |
| 10 | Extract `previous-calendar-month` pure helper (TDD) | Plan 2 Task 2 | None |
| 11 | Switch `slide_58` to PALMS source | Plan 2 Task 3 | None — replaces code written in Task 7 |
| 12 | Switch `slide_83–86` to SLIPS_AUDIT + drop per-member boxes | Plan 2 Task 4 | SLIPS_AUDIT storage-shape investigation (Plan 2 Task 0 Step 3) must be done AS PART OF this task's first step, since we skipped Plan 2 Task 0 |
| 13 | Champions expansion (auto-generated, 4 PALMS categories) | Plan 2 Task 5 | Also perform Plan 2 Task 0 Step 4 (read Python champion template) at the start of this task |
| 14 | Sync `rules-based-counts.ts` with new data sources | Plan 2 Task 6 | Still a stub — dispatch only after user confirms new count-field names (see Open Items below) |
| 15 | Final verification + push workflow | Plan 1 Task 9 ∪ Plan 2 Task 7 | Combine the PPT spot-check lists from BOTH plans; one push, one MR |

---

## Subagent dispatch protocol

Per superpowers:subagent-driven-development:

1. **Controller** (this session) reads both source plans + this wrapper ONCE at the start, extracts full text for each of the 15 tasks, and creates a TodoWrite with all 15 entries.
2. **Per task:** dispatch implementer subagent with full task text + scene-setting context (which combined-task # this is, what preceded it, what file state to expect). Answer questions if any.
3. **Spec compliance review:** dispatch spec-reviewer subagent after implementer commits. Re-loop until `✅`.
4. **Code quality review:** dispatch code-quality-reviewer subagent. Re-loop until `✅`.
5. **Mark complete** in TodoWrite, advance to next task.
6. **After Task 15:** dispatch final reviewer for the whole branch, then invoke `superpowers:finishing-a-development-branch`.

**Critical:** do not dispatch more than one implementer in parallel — tasks share state (branch, DB, same `rules-based.ts`/`data-driven.ts` files).

---

## Deviations from either plan taken as a whole

1. **No intermediate push/merge between Plan 1 and Plan 2.** Plan 2's preconditions (and its Task 0 Steps 1–2) are satisfied by the fact that Tasks 1–8 ran on the same branch. Skip them entirely.
2. **No intermediate prod verification.** Plan 1's Task 9 Step 2 is merged with Plan 2's Task 7 Step 2 in this wrapper's Combined Task 15.
3. **Branch name** is `feat/ppt-rules-refactor-combined`, NOT the two per-plan branch names. Everywhere either plan says `feat/ppt-rules-classification-refactor` or `feat/ppt-rules-data-sources`, substitute the combined name.
4. **Single MR** with a title summarising both scopes, e.g. *"refactor(ppt): classification alignment + PALMS/SLIPS data sources + champions expansion"*. Description should link to both source plans.

---

## Open items needing user input BEFORE starting Task 14

Plan 2's Task 6 (new count-field names in `rules-based-counts.ts`) was left as a stub in the audit. Before dispatching Task 14's implementer, the user must decide:

- Field name for the PALMS-based slide_58 count (suggested: `palmsReferralsLastMonth`).
- Field name(s) for the SLIPS_AUDIT-based weekly-stat counts (suggested: `slipsAuditLatestMembers` — just a count of members in the latest snapshot).
- Field names for the 4 champion counts OR a single `championCategoriesPopulated: number` (0–4).

**Action:** controller pauses before Combined Task 14 and asks user. Do NOT freelance field naming.

---

## Open items that the executing session handles inline

- **[Q-A]** slide_58 second stat box (keep/drop "Active Members"): defaults to KEEP. Executing session asks user only if the value becomes ambiguous.
- **[Q-B]** SLIPS_AUDIT weekly-keying: investigated in Combined Task 12 Step 1 via SSH read-only query; if genuinely ambiguous, STOP and ask user.
- **[Q-C]** Champion template tied-name rendering: investigated in Combined Task 13 Step 1 by reading `ppt-service/templates_person.py`; if template changes would be needed, STOP and flag to user (Python changes are out of scope).

---

## Final commit message / MR template

Commit messages per-task follow each source plan's `git commit -m "…"` snippet verbatim. The final squash-merge title for the MR:

```
refactor(ppt): align rules-based classification + switch to PALMS/SLIPS sources + expand champions

Bundles two plans in one branch:
- docs/plans/2026-04-17-rules-based-refactor-plan.md
- docs/plans/2026-04-17-rules-based-data-sources-plan.md

See combined execution wrapper: docs/plans/2026-04-17-rules-based-combined-execution.md

All 7 RULES_BASED slides now live in src/lib/ppt/generators/rules-based.ts.
slide_21b implemented. slide_58/83-86 switched to PALMS/SLIPS_AUDIT. Champions
expanded to 4 auto-generated categories (Most Referrals / 1-2-1s / Visitors / TYFCB).
```
