# MR-R2 release floor and immutable image identity

- Base: `14056e37e1e9e8bf93d9b04050333b2d0d0dfe60`
- Source head: `3f7463ca2835ee6f023bb5a0203c8233cc5d2461`
- Branch/worktree: `fix/bni-release-floor-ids` / `.worktrees/bni-release-followup`

The deploy rotation now protects the accepted receipt's current and previous
tags for every service, even when they are old cached tags. Deploy and rollback
capture each pulled image's local immutable ID and require both the expected
`.Config.Image` reference and container `.Image` ID before draining or
accepting. Rollback now checks the restarted worker before smoke/receipt.

## Evidence

- Red: `bash scripts/tests/test-deploy-helpers.sh` before the shared assertion
  change: 21 tests, 1 failure — matching image tag with wrong immutable
  container ID was accepted.
- Green: `bash scripts/tests/test-deploy-helpers.sh && bash -n scripts/lib/release-safety.sh scripts/deploy-zero-downtime.sh scripts/rollback.sh scripts/tests/test-deploy-helpers.sh scripts/tests/test-release-failure-paths.sh`
  passed: 22 tests, 0 failures; includes an old cached PPT accepted/previous
  floor among more than three tags and matching-tag/wrong-ID rejection.
- Green: `bash scripts/tests/test-release-failure-paths.sh` passed: 26 tests,
  0 failures; includes matching-tag/wrong-ID worker failures for both forward
  deploy and rollback, with accepted app/PPT replicas retained.

No live host, registry, migration, or GitLab mutation occurred.

## Remaining independent gates

Root independent source review, required GitLab CI, and controlled staging
verification of pulled IDs and rollback-floor retention remain required before
any release.
