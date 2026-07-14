# Kronos Plan House Style — Authoring Specification

> **Synthesized 2026-06-17** from all PPT "round" plans R1–R16 (18 documents across `docs/plans/` and `docs/plans/archive/`).
> Prescriptive guide for authoring **new** implementation plans in the Kronos idiom. Where early rounds (R1–R5) and the mature form (R13–R16) differ, **the latest convention wins** — see §9.
> Companion to [docs/AGENT_EXECUTION_GUIDE.md](../AGENT_EXECUTION_GUIDE.md) (execution discipline) and [docs/plans/KICKOFF_PROMPTS.md](KICKOFF_PROMPTS.md) (prompt templates).

---

## 1. Canonical document skeleton

Sections marked **[always]** appear in every mature plan; **[conditional]** appear when the trigger applies.

```markdown
# PPT Round <N> — <Concise Title>                                   [always]

> **Predecessor**: R<N-1> shipped + verified. Latest gitlab/main HEAD: `<sha>`.   [always]
> **Plan date**: YYYY-MM-DD                                          [always]
> **Scope**: <one sentence — how many MRs, what they cover>          [always]
> **Supersedes**: <path>  (only if replacing an earlier draft)       [conditional]

## ⚠️ Already in production (as of <date> <sha>)                     [conditional — only if something landed mid-planning]

## ⛔ Hard Rules (read first — every MR follows them)                [always, R13+]

## Decisions Locked                                                  [always, R13+]

## Context                                                           [always]

## User Flow (Gate 1)                                                [conditional — any user-facing UI change; see §10]

## What already exists (reuse, don't rebuild)                        [conditional — feature work]

## Regression Protection Protocol                                    [always, R13+]

## Required Skill Stack (every MR — non-negotiable)                  [always]

## Pre-flight — DONE during planning (YYYY-MM-DD). Locked baseline below.   [always, R6+]
### Locked baseline (sub-blocks A, B, C … — HEAD sha, prod DB rows, file state)
### Drift gate at execution start

## Sequencing  /  Parallel Execution Plan                            [always — ASCII DAG]

## MR-A — <Title>                                                    [always, one per MR]
## MR-B — <Title>
…

## Pre-commit Gate (every MR)                                        [always]

## Cross-cutting regression checks (run after each MR)               [always]

## Cross-cutting "trap files"                                        [conditional — shared-file risk]

## Required reading for the execution chat                           [always, R6+]

## Open items — ALL RESOLVED YYYY-MM-DD                              [conditional — closes deferred decisions]

## Post-merge cleanup                                                [always]

## Fresh-Chat Execution Prompts                                      [always, R6+]
### Common autonomy directive (every MR)
### Common skill stack (every MR)
### MR-A prompt … (one blockquote per MR)
## Master orchestration prompt (one-paste-to-execute)               [conditional — multi-MR]
```

**Header form.** Title is an `# H1` ending in a concise feature phrase, em-dash separated when multiple things ship (`# PPT Round 16 + Public Scorecard Fixes`). Immediately under the title, a `>` blockquote metadata block with `**Predecessor**`, `**Plan date**`, `**Scope**`. For lightweight single-commit plans, add `**Goal:** / **Architecture:** / **Tech Stack:**` as bold inline labels (not headings) directly under the blockquote.

---

## 2. MR / task breakdown

**Numbering (latest style).** MRs are **lettered MR-A, MR-B, MR-C…**, reset per round. (Early rounds used a continuous global `M<n>` counter — M1…M32 — paired with stable change-codes `C<n>`. Do **not** use the M-number scheme for new plans; use letters.)

**Splitting rule (verbatim invariant).** `One MR = one branch = one worktree = one concern.` Don't bundle unrelated cleanups. Split by concern/domain, not by time. A single tightly-coupled feature that would create broken intermediate states stays as **one atomic MR** — state this explicitly: *"ONE atomic MR. N coordinated changes that must ship together — splitting them creates broken intermediate states."*

**Ordering.** State sequencing up front via an ASCII dependency DAG inside a code fence, plus a one-sentence rationale. Tag each MR by domain (`UI / UI+API / Py / DB / 1ln`). Independent MRs go in a single parallel "Wave A".

**Per-MR sub-structure (fixed order).** Each MR is a `## MR-X — <Title>` section containing:

```markdown
**Branch**: `feat/<kebab-topic>`           (feat/ fix/ chore/ prefix)
**Worktree**: `.worktrees/r<N>-mr-x/`
**Goal**: <one sentence>

### Pre-flight DB checks            (read-only SQL + explicit ABORT-on-mismatch condition)
### Files                           (each line prefixed NEW/MODIFY/RENAME/VERIFY/Do-NOT-touch
                                     + exact path + line numbers + inline code/SQL blocks)
### TDD-first task order            (numbered 1..N; commit-1 = baseline; last = MR open + prod verify)
### Verification                    (numbered, observable acceptance checks)
### Rollback                        (exact command — git revert <merge-sha> and/or DOWN SQL)
```

For a large MR, decompose into lettered halves (`Half A … Half G`) or numbered sub-tasks (`C1–C5`, `D1–D4`), each with a labeled code block and short rationale. Use `**Before:** / **After:**` labeled fences for surgical edits, and per-case `**Effect:**` / `**Net result**` tables for branching behavior.

**Granularity.** Tasks are small and surgical — a one-line role flip up to one new slide type; ~5–9 files per MR. Every test file is listed as an explicit `CREATE` row in the Files block so the test surface is locked before coding.

---

## 3. Skill stack usage

Declare the stack once in `## Required Skill Stack (every MR — non-negotiable)`, then reference it in each per-MR prompt. The **full mature stack**:

```
superpowers:using-superpowers
superpowers:executing-plans
superpowers:using-git-worktrees
superpowers:subagent-driven-development
superpowers:dispatching-parallel-agents
superpowers:test-driven-development
superpowers:systematic-debugging
superpowers:verification-before-completion
superpowers:requesting-code-review
superpowers:finishing-a-development-branch
simplify
```
**Append for UI MRs only:** `frontend-design:frontend-design` + `ui-ux-pro-max`.

**Lifecycle mapping:**
- **Planning:** plan is written under `superpowers:writing-plans` discipline; all discovery done *during* planning.
- **Per-MR start:** subagent invokes the full stack via the Skill tool **before writing any code**. `test-driven-development` is mandatory.
- **During:** `systematic-debugging` for investigation stages; `dispatching-parallel-agents` for Wave fan-out.
- **Before merge:** `requesting-code-review` + `verification-before-completion` (evidence before claiming done).
- **Finish:** `finishing-a-development-branch`.

Include a **Skill cheat sheet** table mapping `MR | Subagents | TDD (count) | Verify | UI design` for at-a-glance scanning.

---

## 4. TDD discipline

TDD is a first-class, named gate **and** a structural section. Every MR has a `### TDD-first task order` (or `### Tests (TDD)`) block. The canonical cadence, stated literally:

> Write the failing test BEFORE implementing. Run → **expect FAIL** (name the exact failure message / old value the assertion trips on). Then implement → **PASS**. Then run the full suite → **no regressions**.

**Rules:**
- Commit-1 of every MR is the **baseline capture** (see §5), not code.
- Name each test file with its exact path; encode the new value in the name when renaming (`test_..._max_font_30` → `_max_font_40`).
- Enumerate cases inline with expected values: `null → 26, 0 → 26, undefined → 26, 8 → 8, 27 → 27 (no cap)`.
- Dual-stack: parallel **Vitest** (`tests/unit/*.test.ts|mjs`) + **pytest** (`ppt-service/tests/test_*.py`) for any change spanning both surfaces.
- Pre-existing tests must pass **unmodified** — they encode a behavioral contract; if they break, the change is wrong.
- Explicitly state when a test adds no value (pure data migration, trivial Suspense fix) and lean on `npm run build` / a migration smoke test instead.

**Copyable template (per-MR task order):**
```markdown
### TDD-first task order (within MR-X)
1. **Capture baseline** (per §Regression Protection). Commit as commit-1.
2. **Schema + migration** — add column, prepend DOWN SQL comment, apply locally.
3. **Write failing test** `tests/unit/<name>.test.ts` — assert <X>. Run → expect FAIL ("<exact msg>").
4. **Implement** → run test → PASS.
5. **Full suite** → expected: no regressions.
6. **Pre-commit gate** + commit.
7. **Push + MR + deploy** → verify in prod.
```

---

## 5. Hard Rules / Decisions Locked / Regression Protection

These three sit at the top, in this order, after the metadata blockquote.

**`## ⛔ Hard Rules (read first — every MR follows them)`** — a numbered list (typically 9–10) of **bold-lead-phrase imperatives**, referenced elsewhere by number (`per §Hard Rules #7`). Recurring rules verbatim:
1. **Verify before acting.** If reality contradicts the plan, STOP and call AskUserQuestion. Pre-flight DB queries mandatory before any migration. *"The plan is a contract; reality is the source of truth. When they conflict, ask."*
2. **Baseline before code change.** Commit-1 of every MR is the baseline.
3. **No-regression on existing output** — regenerated decks must be **byte-identical** to baseline for the same input.
4. **Schema-additive only.** No DROP, no RENAME. Add, don't remove.
5. **Reversible migrations.** Every Prisma migration carries UP + explicit DOWN SQL in a comment block.
6. **No `--no-verify`**, no skipped tests, no skipped hooks.
7. **One MR = one branch = one worktree = one concern.**
8. **Timezone-aware** (where relevant).
9. **One final report at end.**
(Use a `⛔` emoji on the heading. `⚠️` for the "Already in production" reconciliation block.)

**`## Decisions Locked`** — a Markdown table, columns `| MR | Decision | Choice |` (or `| Decision | Value | Reason |` for tightly-pinned numeric plans). One row per pre-resolved choice, each with a concrete default and terse justification, file:line references where relevant. Pin exact magic numbers with `old → new` arrow notation (`0.95" → 1.10"`). Record rejected alternatives. Stamp provenance inline: `(confirmed via AskUserQuestion YYYY-MM-DD)` / `(per user spec YYYY-MM-DD)`. The autonomy directive cross-references this: *"§Decisions Locked is final. Do NOT re-ask."*

**`## Regression Protection Protocol`** — declared *non-negotiable*, tied to a user statement. Structure:
1. **Per-MR baseline BEFORE any code** — exact bash/SQL to produce a baseline `.pptx`, `pg_dump` of affected tables, slide-numbering JSON snapshot, or UI screenshots; committed to `tests/fixtures/baseline/r<N>-<mr>-pre.*` as commit-1 (`chore: baseline pptx for MR-X`).
2. **Post-change verification BEFORE merge** — regenerate, slide-by-slide XML/pptx diff (*"ONLY N slides should differ"*), re-dump + diff, attach diffs to the MR.
3. **Strict invariants** — schema-additive, reversible, pre-flight queries with ABORT-and-report, PUBLISHED data read-only (server guard + asserting test).
4. **Per-MR Rollback** — exact `git revert <merge-sha>` and/or DOWN SQL.

Back it with a `## Cross-cutting regression checks` list naming **prior-round invariants by MR id** (R4 M8 Power Slot interleave, R9 section blocks, etc.) that must still pass, and a `## Cross-cutting "trap files"` table (`File | Why it's a trap | Mitigation`) for shared files.

---

## 6. Verification gates

Three tiers, all present:

**(1) Pre-commit gate — `## Pre-commit Gate (every MR)`**, a single fenced command, stated once and repeated in each prompt:
```bash
npm run lint && npx tsc --noEmit && npm run test:unit && npm run build
```
Additive per stack: Python MR → `cd ppt-service && python -m pytest tests/ -x -q`; worker MR → `cd worker && npm test`; PPT MR → unzip-and-diff slide XML vs baseline.

**(2) CI watch.** Push → create MR via GitLab API (`curl -k` + `PRIVATE-TOKEN`) → enable **MWPS** (Merge-When-Pipeline-Succeeds) → poll `/api/v4/projects/1/pipelines/<id>` → merge on green. **No manual approval gate** (per CLAUDE.md fully-automated merge+deploy).

**(3) Verify-in-prod (mandatory).** Each MR ends with a numbered prod checklist: `ssh bni@<host> 'docker compose ps'`, regen deck via `curl` auto-generate trigger, `docker exec psql` re-query, `python-pptx` blob/coordinate inspection, Playwright headless UI round-trip, open `.pptx` in PowerPoint/LibreOffice. Quote the rule verbatim: *"Verify in prod before claiming done — code compiling isn't the same as the feature working."* Close with a capitalized **REGRESSION GATE** step. Failure policy: *"If any step fails: dispatch a fix subagent, ship a hotfix MR, re-verify. No user pause."*

---

## 7. Umbrella + per-MR prompt template

Put everything under `## Fresh-Chat Execution Prompts`. Factor out three shared blocks, then one blockquote per MR, then (multi-MR) a master prompt.

**Common autonomy directive (copyable template):**
```markdown
### Common autonomy directive (every MR)
> **Decisions locked**: §Decisions Locked at the top of this plan is final. Do NOT re-ask about anything covered there.
> **No assumptions** for anything NOT in §Decisions Locked: call AskUserQuestion. Routine implementation choices — pick sensibly.
> **No regressions**: follow §Hard Rules + §Regression Protection — capture baseline before code change, diff after, attach diffs to MR.
> Send ONE final report at end. Do not bypass tests, lint, or pre-commit hooks (`--no-verify` is forbidden).
```

**Common skill stack** + note: *"UI MRs append `frontend-design:frontend-design` + `ui-ux-pro-max`."*
**Common pre-commit gate** = the §6 command.

**Per-MR prompt (copyable template):**
```markdown
### MR-X prompt
> Execute MR-X from plan `docs/plans/YYYY-MM-DD-ppt-round<N>-<topic>.md`.
> Branch `feat/<topic>` at `.worktrees/r<N>-mr-x/`. [Run AFTER MR-<dep> merges.]
> **Context**: <one-line recap, referencing §Already-in-production if relevant>.
> **Pre-flight**: <numbered read-only checks>.
> **Files**: NEW … MODIFY … VERIFY …
> **Critical / Semantic callouts**: <gotchas>.
> **Skills**: <full literal list>.
> **Regression Protection**: capture baseline pre-change; verify byte-identical output for the same input; attach diff to MR.
> **TDD-first**: write the failing test BEFORE implementing. Run → expect FAIL. Then implement → PASS. Full suite after.
> **Parallelism**: dispatch subagents — (1) … (2) … (3) …
> Pre-commit gate as common. Autonomy as common directive. Verify in prod, then report.
```

**Master orchestration prompt** (multi-MR): one top-level blockquote summarizing all MRs + the dependency order, offering execute-all-here vs separate-chat-per-MR, structured as Step 0 (skill stack) → Step 1 (pre-flight / >24h drift gate) → Step 2 (Wave A dispatch, one bullet per MR with worktree+branch) → Step 3 (end-to-end prod verification), closing with a bolded **AUTONOMY MANDATE — DO NOT WAIT FOR ME** and a destructive-action carve-out. End with *"Read it once at start, then execute. Begin with Step 0."*

---

## 8. Recurring distinctive conventions (author signature)

- **Planning/execution split** in the header: `> Mode: Planning only. Execution + verification happen in a SEPARATE fresh chat.`
- **"Pre-flight DONE during planning"** — all discovery completed in the planning turn, frozen as a `### Locked baseline`, so *"the execution chat needs ZERO additional lookups / discovery."*
- **Date-stamped freezing**: `(locked YYYY-MM-DD)` / `(verified YYYY-MM-DD)` / `(RESOLVED YYYY-MM-DD)` / `CONFIRMED LIVE` on every settled fact.
- **`### Drift gate at execution start`**: re-verify HEAD + line numbers only if >24h elapsed; halt only on drift.
- **Evidence-cited, forensic prose**: exact artifact names (`BNI_Kronos_Meeting_<hash>.pptx`, slide counts, UTC timestamps), clickable repo-relative links with line ranges (`[fn() at templates_weekly.py:149-472](path#L149)`), URL-escaped Next.js route-group paths.
- **Real infra values inlined**, even correcting wrong guesses (`bni-tlr-db-1 NOT kronos-db-1`); `curl -k` for self-signed TLS; SSH/psql/curl trigger commands ready to paste.
- **`## Open items — ALL RESOLVED`** table (`Item | Resolution`) asserting *"100% locked; execution chat needs ZERO additional discovery."*
- **ASCII art** for both the dependency DAG and UI mockups inside code fences.
- **AUTONOMY MANDATE — DO NOT WAIT FOR ME** with an explicit destructive-action carve-out.
- **Orchestrator-only discipline**: main agent dispatches; *"No raw deck inspection in main context."*
- **Conventional commits** ending with the `Co-Authored-By: Claude …` trailer; narrative commit messages that re-explain the bug-class and what stays unchanged.
- **`## Post-merge cleanup`** pre-writes the exact `MEMORY.md` update string and the archive path `docs/plans/archive/YYYY-MM/`.
- **No-truncation / title-case / seating-order / exact-match** PPT conventions and CLAUDE.md rules quoted verbatim as justification.

---

## 9. Evolution — match the latest style (R13–R16)

| Aspect | Early (R1–R5) | **Latest (R13–R16) — USE THIS** |
|---|---|---|
| Work unit IDs | `C1–C12` changes; global `M1–M32` MR counter; dual `Task N (Cn)` | **Lettered `MR-A…MR-G`, reset per round** |
| Hard Rules | none — constraints inline / in a "Decision Summary" table | **Dedicated `⛔ Hard Rules` numbered list** + `Decisions Locked` table |
| Regression | ad-hoc verification cascade; no baseline capture | **`Regression Protection Protocol` with commit-1 baseline + byte-identical diff + per-MR rollback** |
| Skill stack | partial / sometimes absent | **Full superpowers stack incl. requesting-code-review, finishing-a-development-branch, simplify; UI skills appended per-MR** |
| Prompts | single "For Claude" blockquote; no per-MR prompts | **`Fresh-Chat Execution Prompts`: common directives + one blockquote per MR + master prompt** |
| Discovery | "context-first, spec-pending" (R1) | **All discovery done during planning; `Locked baseline` + `Drift gate`** |
| Verification | lint/tsc/test/build gate (R2+) | same + **MWPS CI watch + mandatory verify-in-prod + REGRESSION GATE step** |
| Decisions | "(confirmed)" tags | **Date-stamped `(locked YYYY-MM-DD)` everywhere + `Open items — ALL RESOLVED`** |

**For a new plan:** open with the metadata blockquote → `⛔ Hard Rules` → `Decisions Locked` → `Context` → `Regression Protection Protocol` → `Required Skill Stack` → `Pre-flight / Locked baseline` + `Drift gate` → `Sequencing` (ASCII DAG) → lettered `MR-A…` sections (each: Branch/Worktree/Goal/Pre-flight/Files/TDD-first task order/Verification/Rollback) → `Pre-commit Gate` → `Cross-cutting regression checks` → `Required reading` → `Open items — ALL RESOLVED` → `Post-merge cleanup` → `Fresh-Chat Execution Prompts` (common directive + common skill stack + common gate + per-MR blockquotes + master orchestration prompt). Stamp every settled fact with a date, pin every number, and assert that the execution chat needs zero additional discovery.


---

## 10. User Flow section (added 2026-07-14 — company UI/UX process, Track C)

Any plan whose MRs change user-facing flow includes a `## User Flow (Gate 1)` section between `Context` and `Regression Protection Protocol`, containing:

- **The job in one sentence** (user + goal + constraint), e.g. "A member updates their profile photo from a WhatsApp link in under 2 minutes."
- **The straight-line path** as numbered steps.
- Each step marked with its surviving reduction-question verdict: **Remove / Default / Defer / Automate / Keep**.
- **Unhappy paths**: first-run/empty, zero results, error, no permission.
- For member/public-facing screens: the **UX Council** judge's top findings (procedure + portable prompt in [docs/process/uiux-track-c.md](../process/uiux-track-c.md)).

Plans with no user-facing change state `No user-facing flow change` in `Context` instead — the section is then omitted.
