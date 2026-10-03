# MR-E B11/SW17 — traffic-period default checkpoint

- Base: `4140c98a0fdf61a04ea1d1809816d81022e5cb2d`
- Implementation head: `a3fbaebf334ac3adadb5b82f6f2938198cea4240`
- Branch: `fix/bni-traffic-period-default`
- Scope: rolling traffic windows, dashboard/chapter/public readers, public score pages, and PPT traffic readers. No schema, importer, score recalculation, billing-tenure, renderer, champion, release, or live changes.

## Behavior implemented

- A chapter’s meeting/cutoff clock selects the In progress six-month window. October 2026 produces Past Apr–Sep, In progress May–Oct, and Projected Jun–Nov; January rollover produces Jul–Dec, Aug–Jan, and Sep–Feb.
- The dashboard, authenticated traffic endpoint, public score endpoint, public leaderboard/member pages, data-driven deck, and rules-based traffic/club reader use that chapter-scoped current window. Their lookups cannot take a newer Chapter B score for Chapter A.
- Supported explicit Past/Projected windows remain valid. Stale, malformed, and partial queries reset to In progress; dashboard and public pages present a reset status. A current window with no scores stays empty and is not relabelled from an older import.
- The canonical public redirect keeps `?period=` exactly as the reviewed B implementation requires.

## TDD and verification evidence

Red runs:

1. `node_modules/.bin/vitest run src/lib/utils/__tests__/traffic-periods.test.ts --maxWorkers=1 --no-file-parallelism --reporter=verbose` failed 4/4 before the rolling resolver exports existed.
2. `node_modules/.bin/vitest run src/lib/ppt/__tests__/data-driven-welcome-meta.test.ts --maxWorkers=1 --no-file-parallelism --reporter=verbose` failed the new no-global-latest assertion before the data-driven reader was made chapter/current scoped.

Green run:

```text
node_modules/.bin/vitest run src/lib/utils/__tests__/traffic-periods.test.ts src/app/api/chapters/[chapterId]/scores/traffic-lights/route.test.ts src/app/api/public/[token]/scores/route.test.ts src/app/public/[token]/period-consumers.test.tsx src/lib/ppt/__tests__/data-driven-welcome-meta.test.ts src/lib/ppt/__tests__/rules-based-counts-club-tiers.test.ts --maxWorkers=1 --no-file-parallelism --reporter=verbose
```

Result: 6 files passed, 22 tests passed. It covers October/January windows, latest-import independence, explicit historical selection, malformed/stale/partial reset, empty current output, Chapter A older/Chapter B newer isolation, member no-fallback, canonical token redirect query preservation, and PPT current-month scope.

Additional checks passed:

```text
node_modules/.bin/tsc --noEmit
node_modules/.bin/eslint [all 17 MR-E source/test paths]
git diff --check
```

The first TypeScript pass identified a stale dashboard `endMonth` identifier after the resolver refactor; it was changed to `effectiveEndMonth` and the rerun passed.

## Integration and staging gates pending

- Root will merge the reviewed B public-page change first, then rebase/resolve this known same-file but non-overlapping integration. The copied canonical redirect/query behavior must remain intact.
- Root-owned CI, independent review, and controlled staging checks remain pending. No live deployment, migration, seed, import, data restore, or score recalculation was run from this worktree.
