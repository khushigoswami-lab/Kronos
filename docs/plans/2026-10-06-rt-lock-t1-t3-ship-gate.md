# R&T lock — T1 must not ship without T3

> **Plan date**: 2026-10-06
> **Branch**: `feat/rt-lock-2130` (base `next` 4ddbfebc)
> **Scope**: ship gate and hand-over notes for the T1 commit and its review fixes. Not a plan; the design lives with the task brief.

## Rule

**T1 (the RT_LOCK job, quiet-period claim gate, isolated main loop) is not shippable on its own. Do not merge it, and do not deploy it, until T3's claim-time filter has landed in the same release.**

Owner rule: on the day before the meeting a fetch always runs at 21:30 IST and locks what goes into the R&T slides. Other updates may still happen afterwards, but nothing after the lock may change the R&T data for that meeting's deck.

## Why T1 alone breaks that rule

T1 deletes the post-claim guard (`decideCutoffWindowAction` / `computeRescheduleAfterWindow`). Its replacement is only an ordering gate: before the cutoff, and until the lock job finishes, the worker claims only `RT_LOCK` jobs. Nothing yet stops an ordinary job from importing PALMS or SLIPS_AUDIT after the lock has finished. With the live Kronos settings (cron mode, schedule timezone `UTC`, crons `0 6 1-7 * *` / `0 6 8-24 * *` / `0 6,18 25-31 * *`, chapter Asia/Kolkata, Wednesday, offset -1, `21:30`):

1. **Wed 7 Oct 06:00Z (11:30 IST).** The cron tick queues `SCHEDULED [PALMS,SPONSOR,VISITOR,SLIPS_AUDIT]`. The old code held it until Thu 00:01. Now it runs on the meeting day, after the lock, and re-imports PALMS and SLIPS_AUDIT.
2. **Tue 13 Oct 16:00Z (cutoff tick, cron mode).** `lastScheduledAt` (7 Oct) is before the previous slot (13 Oct 06:00Z), so the tick queues a `SCHEDULED` 4-type job. It is held behind the 14 Oct lock and then imports PALMS and SLIPS_AUDIT after it.
3. **Meeting-day mode.** The cutoff tick queues a `SLIPS_AUDIT` job right behind the lock, and then one about every two hours through the meeting day.

Each of these is a post-lock R&T write until T3's filter exists.

## What T3 must deliver before T1 ships

- `applyRtLockToClaimedJob(job, now)` in the claim path: inside the window, with an effective lock whose id is not `job.id`, drop `PALMS` and `SLIPS_AUDIT` from the claimed job (persisted `reportTypes`, so the app's `validateNewClaim` agrees), log it, and complete the job when nothing is left.
- The same filter when jobs are created (`evaluateCronSchedule`, `evaluateMeetingDaySchedule`) and in "Fetch now" (`bni-fetch` route), so the queue does not fill with jobs that will be gutted.
- The submit-route guard (`assertRtLockAllowsImport`) as the last line of defence.
- Manual "Fetch now" after a successful lock still runs the other report types but not SLIPS_AUDIT or PALMS for the locked meeting. If the lock job did not succeed, the first successful run containing SLIPS_AUDIT for that meeting after the cutoff becomes the lock (promotion).

## How the gate is recorded in the tests

`worker/src/__tests__/rt-lock-simulation.test.ts`, describe block **"SHIP GATE (T1 needs T3)"**. The three scenarios above are fake-clock simulations of the live Kronos row, written as `test.fails` with the required behaviour ("no job other than the lock imports PALMS/SLIPS_AUDIT between the lock finishing and the end of the meeting day"). They are green today because the gap exists. When T3 closes it they start passing, vitest reports "Expect test to fail", and the T3 author must convert them to plain `test`. They were also run as plain tests to confirm they fail for the right reason (the 11:30 IST job, the 13 Oct cutoff-tick job and the meeting-day SLIPS_AUDIT jobs each start after the lock with locked types).

## Hand-over: who writes the Slips Audit proof

The effective-lock predicate (`isEffectiveRtLockRow`) needs `rtLock.slipsMeetingDate` (and `slipsOutcome`) next to the import receipts. As of the review fix this is written by production code in T1, not by T2/T3:

- **Source.** `downloadSlipsAuditReport` reports `slipsMeetingDate` (the date of the BNI row it actually read) and `slipsOutcome` (`IMPORTED` or `MEETING_COMPLETE`) on its `DownloadResult`. The R&T lock reads Slips Audit in strict mode: only the row for exactly the lock's meeting counts, a Complete row means nothing to import, and a missing row fails the attempt. Other callers are unchanged.
- **Write path 1 (retries).** `processJob` persists the stamp into `resultData.rtLock` right after the Slips Audit download and before the submit, only while this worker owns the claim.
- **Write path 2 (completion).** `handleJobResult` merges the stamp into the final `resultData` for `RT_LOCK` jobs (`stampRtLockProof`), after `mergeWorkerResultData` has carried the app's receipts, and logs "RT lock job completed and is an effective lock" or a warning listing what is missing.
- **App side (T2).** The app's copy of `isEffectiveRtLockRow` must read exactly these keys: `rtLock.meetingDate`, `rtLock.slipsMeetingDate`, `rtLock.slipsOutcome`, and `bniWorkerSubmissionReceipts.{PALMS,SLIPS_AUDIT}.result.success`. Promotion (T3) must stamp the same keys on a non-lock job; `slipsStampFromResults` and `withRtLockSlipsStamp` in `worker/src/queue/rt-lock.ts` are written for that reuse.

## Known gaps that stay open (not part of this fix)

- The retry-skip rule still skips a report whose latest history row is the download-time success, even when its submit failed (design item MF1 a/b). Effect on the lock: a lock job whose Slips Audit submit failed can finish without a Slips Audit receipt. It then fails the effectiveness check, is logged as "not an effective lock", and the existing one-replacement rule creates a second lock job 15 minutes later. That is visible and safe, but it is slower than it should be.
- VISITOR is not part of the lock job, so the unsupported VISITOR submit (MF2) does not affect the lock. It still affects ordinary 4-type jobs.

## T2 landed: the deck cutoff follows the lock

- `resolveDeckCutoff` (`src/app/api/ppt/auto-generate/cutoff.ts`) is what `POST /api/ppt/auto-generate` now calls. With no meeting date it returns `NONE` (unfiltered, as before). Otherwise the meeting is read on the chapter's own calendar (`chapterLocalYmd`), and `findEffectiveRtLock` looks for the earliest COMPLETED job whose `resultData` passes `isEffectiveRtLockRow` for that meeting. Found: the deck cutoff is that job's `completedAt` (`source: RT_LOCK`). Not found: the computed slip cutoff, Tue 21:30 IST for Kronos (`source: COMPUTED`). The route logs `source`, `lockJobId` and `computedCutoff`.
- **Real scope, stated plainly: T2 does not lock R&T by itself.** Moving the cutoff from the computed 16:00Z to the lock's `completedAt` only affects `RawActivityData` rows FIRST inserted between the computed cutoff and the lock's completion, for example a member's first SLIPS_AUDIT or MONTHLY row of the month. The table has `@@unique([memberId, reportMonth, reportType])` (`prisma/schema.prisma:258`), so each (member, month, type) is a single row that the submit route upserts in place (`submit/route.ts`, `memberId_reportMonth_reportType`), and `importedAt` (`@default(now())`) is never bumped on update. Consequences: for existing members the lock's own in-place values were already visible under the computed cutoff, so T2 changes nothing for them; and any write after the lock that updates an existing row in place still reaches the deck, because that row keeps its old `importedAt` and stays inside the cutoff. Only T3 (no post-lock PALMS or SLIPS_AUDIT writes in the window) closes that, so R&T is NOT locked after T2 alone.
- Where this is pinned: `src/lib/ppt/__tests__/rt-lock-deck.test.ts`. Its fixtures keep one row per (member, month, type) and express the lock's effect as first-time inserts (bala). The "rows first inserted after the lock stay out" test covers only that case. The "KNOWN LEAK (T3)" test (`it.fails`, same pattern as the T1 SHIP GATE tests) updates an existing row in place after the lock and asserts the deck must not change. It is green today because the deck does change. It performs the write itself, so T3's guards will not flip it; when T3 lands, convert it into the guard's own test, or delete it if the R&T numbers are snapshotted per meeting (design risk 2).
- The app predicate (`src/lib/bni-automation/rt-lock.ts`) is a copy of the worker's and reads exactly the keys listed in the hand-over above. Both sides run the same fixture table; change them together.
- An invalid meeting date is still a 400. A failing lock lookup is deliberately a 500: a transient database error must not produce a deck on the other cutoff without anyone noticing.
- Scope: only the generated deck honours the lock. The preview and probe routes and the `rules-based-counts` callers (slide-health, slide-numbering) still read live, unfiltered numbers (design risk 4).
- Known caveat, not changed here: `completedAt` is stamped with the worker's clock (`new Date()` in `completeJob`) while `RawActivityData.importedAt` is the database's `now()`. They share a host in production, so skew is nil; if they ever drift, the design's optional hardening (write `completedAt` with the database clock) closes it.
- Both previously skipped cutoff suites (`rules-based-generator-cutoff`, `rules-based-counts-cutoff`) are enabled again with the mocks the builder now needs.
