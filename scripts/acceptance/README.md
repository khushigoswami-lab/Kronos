# Shared acceptance tools (S1.3)

Run commands from the repository root in Windows PowerShell. These are the repo
copies of the reviewed seven tools. Original campaign artifacts stay untouched.
The default gate is offline; a local PASS never proves a staging deck or a manual
PowerPoint check.

## Setup on Khushi's Windows PC

Use Python 3.11 or newer, Node 20.19+ (or 22.12+), and installed Microsoft
PowerPoint for native rendering. Use a clean Python virtual environment:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install requests==2.34.2 python-pptx==1.0.2 pywin32==311
npm ci
python -I scripts/acceptance/run_gate.py
```

The gate needs Python `requests`/`python-pptx` and the existing locked Node
dependencies. It does not launch PowerPoint, a browser, or a staging request.
Its PowerPoint contracts use a fake COM driver, so native rendering remains a
separate proof. Capture the full gate command, exit and summary in Khushi's
Windows screenshot. `pywin32` and PowerPoint are needed only for real rendering.
If a browser is not installed, the controller can run `npx playwright install chromium`
before the separate live login command. No new npm dependency is needed.

## Safety and shared locks

Every HTTP boundary accepts only exact `staging.letsdoitsmartly.com` over HTTPS
on port 443. Live tools refuse localhost, including production SSH tunnels.
Library transport tests may explicitly opt into TEST-ONLY localhost with a
transport double; live CLIs expose no flag or environment switch for that mode.
Production, userinfo, encoded authorities, lookalikes, trailing-dot hosts and
backslashes fail before requests. Redirects are never followed, including browser
redirects. Browser proof contexts also block service workers and WebSockets.
The gate independently blocks all sockets/DNS and real COM entrypoints and cannot run arbitrary commands.
It cannot serve as a generic app lint/build wrapper anymore.

Python auth reads only process variables `STAGING_CA_EMAIL` and
`STAGING_CA_PASSWORD`. The login CLI also needs `STAGING_CHAPTER_ID`. It always uses the fixed staging
origin and ignores `STAGING_BASE_URL` and test-only environment switches. No secrets file, `.env` loader, netrc,
saved storage state, cookies, tokens or credentials are copied or written.
Have the owner populate those variables securely in the current shell; never
paste their values into a command, source file, screenshot, transcript or receipt.

There is no TEMP fallback. `staging_lease`, `staging_deck` and `render_slides`
require `GG_PROOF_LOCK_ROOT`; unset, blank, relative, malformed or UNC values
stop before health, authentication, lease/deck operations or COM.
Before starting tools, operators must set `GG_PROOF_LOCK_ROOT` to the same
absolute local shared path across all users, worktrees and both pathways on that
machine. Keep one lease and one native PowerPoint driver at a time.
Never reclaim stale locks automatically. COM cleanup failure writes a persistent
blocker and invalidates partial PNGs.

For this PC's legacy transition, every operator must use:

```powershell
$env:GG_PROOF_LOCK_ROOT = 'G:/Projects/GoGreen/artifacts/ppt-tuesday-20261013/tools/.locks'
```

On Khushi's PC, choose one absolute local shared path and use it across all users
and worktrees there. Quiesce any legacy tools using a different root before switching;
the builder does not inspect or modify existing locks. These are local filesystem
locks, not a distributed lock across Windows PCs. The controller must coordinate
one staging generation globally when Khushi and the owner use different PCs.
These file locks coordinate sessions on THIS PC only; they do not coordinate
Khushi's PC. Before any generation, the controller must serialize the staging
generation lease globally and announce the lane, authorized SHA, chapter and
lease window in the MR. Obtain the controller's morning handoff before generation;
finish/release and announce completion before another PC starts. A local lease
alone does not authorize a cross-machine generation.

### Clock and whole-generation completion contract

Lease admission needs both wall time before `expires_at` and Windows interrupt
time before the boot-bound deadline recorded at acquisition. The interrupt clock
uses `QueryInterruptTimePrecise` (100 ns units, includes sleep, independent of wall
clock adjustment). Units do not promise 100 ns accuracy or sampling resolution.
The boot GUID comes from `NtQuerySystemInformation` class 90, a Windows native
ABI rather than a portable Python interface. The implementation requires success
and the tested 32-byte structure; unavailable APIs or an unexpected ABI fail
closed. Boot GUID changes, interrupt-clock rollback, missing/corrupt certificates
or witnesses, and unavailable page pinning retain the lease and refuse admission.
Do not copy leases across machines or manually reconstruct their clock files.

The exact final sampled wall value is published under a separate named mutex to
a local file-backed shared mapping prepared and pinned with `VirtualLock` before
sampling. Same-machine mapped views are coherent. A fresh process uses the same
mapping even after every writer view has closed; it cannot forget the final wall
sample merely because it followed a JSON fsync. No blocking timestamp-file write
or further wall sample follows that publication. An independent interrupt-clock
check follows it, so publication delay cannot extend the lease. The raw Python
float wall comparison rejects every representable observed decrease, without
tolerance. At current epoch magnitudes float precision also limits distinguishable
wall values; inspect the local clock probe instead of assuming nanosecond accuracy.

A forward wall jump below expiry remains valid and raises the shared floor;
later rollback below that floor fails closed. A jump to/past expiry fails even
if the interrupt deadline has not arrived. A frozen/backward wall cannot extend
the independent deadline. Sleep consumes that deadline. Reboot invalidates the
old certificate rather than relying on dirty mapped-page persistence through
power loss. No sampled-clock scheme detects a down-and-up excursion that occurs
entirely between samples, or a decrease remaining above every observed floor.
The offline probes validate process coherence and local API behavior; they do
not simulate an actual reboot, suspend, power loss or hardware clock failure.
Legacy `now=` injections still supply wall time; dual-clock tests inject boot
identity and elapsed time independently, without deriving either from wall time.

Use `staging_deck.py` for real generation. Before authentication or transport it
reserves one immutable lease-bound operation under the same control lock used by
release/cancellation. `lease-operations/<lease-id>/` is a persistent intent even
if initial JSON publication fails. An operation cannot be replayed with a new
output directory, and an abandoned reservation does not expire away. The separate
kernel semaphore covers response parsing/close, polling, download, ZIP extraction,
receipt publication, archive unlink, session close, generation-file-lock cleanup,
and final completion publication/validation. HTTP callbacks can take the control
lock; that lock is not held throughout the operation. Generation publishes
FINALIZING with acceptance UNKNOWN. **Every operation directory, including legacy
COMPLETE, blocks release/cancellation and replay until explicit controller
reconciliation.** A recreated semaphore, absence of a process or successful lock
acquisition cannot prove that a previous invocation completed.
Ordinary request guards may still return a matching RESERVED lease snapshot;
that is authorization within its one reservation, never terminal evidence or
permission to reserve/replay another generation.

Cleanup delay past expiry or any completion exception fails the entrypoint and
voids its deck receipt, independently attempting `INVALID.json`. FAILED
intent blocks release/replay even if diagnostic JSON publication fails. Filesystem
refusal preventing all invalidation writes/removals requires controller inspection;
it never authorizes release. Preserve the operation identity, checkpoint, clock
certificate/witness and invalid evidence for explicit controller reconciliation.
No automatic recovery command or stale-operation timeout is provided. Standalone
`DeckClient` tests inject guards; library use does not replace this reservation.

### Terminal results and explicit controller completion (FIX5)

Disk publication and a later function return/process exit are not atomic. Moving
a COMPLETE write after one more check only moves the interruption window. The
tools therefore retain durable UNKNOWN at every terminal boundary. Lease-bound
deck receipts are non-accepting from their **initial** publication; generation
never returns a provisional receipt. Release and cancellation create
`staging-finalization/` before receipt publication or lease deletion. Directory
creation itself excludes every new owner, even with incomplete JSON or no central
lease file. No automated path removes either finalization blocker.

Release validates after publication (including fsync/replace/temp cleanup),
actual lease unlink, control-lock cleanup and the last clock guard. All failures,
including OSError after a side effect, attempt independent durable diagnostics and
invalidation while retaining exclusion. Failed diagnostics cannot accept UNKNOWN.
An unlink attempt is not a cleanup-success receipt. Preserve the first failure,
inspection receipts, journals and exact remaining files.

| Actual CLI exit | Meaning for its caller |
| --- | --- |
| 0 | Ordinary command completed (e.g. acquire/assert); never terminal proof acceptance |
| 2 | Policy/validation failure; inspect and retain exclusion |
| 3 | Unexpected failure; details suppressed; inspect and retain exclusion |
| 4 plus RECONCILE | Preparation ended without a known failure; UNKNOWN pending explicit controller disposition |
| Killed/abnormal/unknown exit | Completion unproven; UNKNOWN, no automatic replay |

Python callers receive `ReconciliationRequired` after otherwise clean generation,
release or cancellation. It is a distinct `ProofError` subclass, never an invalid
receipt returned as success. Lease-bound `DeckClient.generate` returns no receipt;
the staging entrypoint must finish its outer cleanup and signal reconciliation.
Unbound library fixtures retain their separate receipt contract. Never substitute
an unbound client for the staging entrypoint. Acquisition/assertion retain their
ordinary healthy behavior.

The following is a bounded **manual controller** contract, not a recovery command
or a builder action. Quiesce other drivers and coordinate cross-PC ownership.
Keep the exact owned child handle and wait for its actual exit. PID absence,
stdout, a prepared marker, or exit 4 alone cannot prove completion. If the parent
loses its exit observation, retain UNKNOWN; never reconstruct a success receipt.

1. After the actual generation child exits 4, inspect its exact immutable
   lease/operation IDs, single job checkpoint, FINALIZING without FAILED, absence
   of INVALID, complete resolved health journal at the authorized SHA, deck hashes,
   boot/time evidence and actual archive/session/lock cleanup. Establish driver
   quiescence. Record a separate controller disposition with the observed exit,
   facts, remaining limits and raw hashes. Preserve the raw UNKNOWN receipt;
   under the existing control mutex atomically rename that exact operation
   directory to `<lock-root>/lease-operation-history/<lease-id>/`, retaining all
   bytes. This fixed history location permanently blocks a second reservation
   for the same lease, even if history is incomplete. Do not use an arbitrary
   archive destination or remove the reservation first. Keep the central lease,
   clock and health records. This does not grant staging/native
   acceptance. Missing or uncertain facts retain exclusion.
2. If the same lease is still healthy and within its original window, run release
   once and wait on its actual child. After exit 4 inspect the exact bound handoff
   intent/prepared receipt, journals/time evidence, absence of failure diagnostics
   and actual central-lease/control-lock cleanup. Record a separate handoff-only
   controller disposition and hashes. Only then archive that exact handoff
   directory. Keep raw receipts and first failures intact. If release cannot be
   established, retain UNKNOWN; do not repeat it to infer the previous outcome.
3. A new owner may acquire a new lease only after that explicit disposition. An
   expired original window requires controller reconciliation, not a renewed
   window or automatic cancellation escape.

An abnormal/interrupted attempt can receive a separate controller handoff-only
disposition after quiescence and inspection. It cannot claim the interrupted
operation completed or accept its deck. Preserve/archive the exact occupied
state and blockers under that explicit decision; never delete history or convert
a raw UNKNOWN/invalid receipt to PASS. The actual-entrypoint/observer tests cover
both the normal two-step workflow and synthetic handoff-only disposition. They
provide no live proof or authority to perform these actions on a shared root.

## Offline examples (one per non-live tool)

`run_gate.py`: default offline Python and Node contracts. A receipt is optional
and its directory must be fresh.

```powershell
python -I scripts/acceptance/run_gate.py
python -I scripts/acceptance/run_gate.py --evidence artifacts/pathway-S/S1.3/offline-receipt-new
```

`proof_common.py` is a library. Check the policy without contacting the host:

```powershell
python -I -c "import sys; sys.path.insert(0, 'scripts/acceptance'); from proof_common import guard_url; print(guard_url('https://staging.letsdoitsmartly.com/api/health'))"
```

`deck_client.py` is a library. Check a pinned relative request without HTTP:

```powershell
python -I -c "import sys; sys.path.insert(0, 'scripts/acceptance'); from deck_client import RequestPolicy; print(RequestPolicy('https://staging.letsdoitsmartly.com', 'Test-chapter-id').url('GET', '/api/health'))"
```

`pptx_facts.py`: read a downloaded deck; optional card manifest binds member
references to explicit slide/shape IDs. Without it, member order is NOT PROVEN.

```powershell
python -I scripts/acceptance/pptx_facts.py artifacts/pathway-S/S1.3/live-new/deck/main.pptx --output artifacts/pathway-S/S1.3/live-new/facts.json
```

`render_slides.py`: real native PowerPoint export on Windows, with the central
driver lock. Close PowerPoint (including F5/manual proof windows) before starting;
the tool refuses an active application or a nonempty presentation collection. It
closes only its own returned presentation and Quits only after successful Close
and an empty collection. Uncertain startup or concurrent user decks never Quit.
Choose actual relevant slide numbers or use `--title 'Weekly'` and
inspect the selected numbers. Package facts alone are not native rendering.

```powershell
$env:GG_PROOF_LOCK_ROOT = 'G:/Projects/GoGreen/artifacts/ppt-tuesday-20261013/tools/.locks'
python -I scripts/acceptance/render_slides.py artifacts/pathway-S/S1.3/live-new/deck/main.pptx --slides 1,2 --output artifacts/pathway-S/S1.3/live-new/png
```

## Live staging examples (controller / Khushi only)

These commands contact staging. Builders running offline checks must not run
them. Replace Test chapter ID, meeting date and lease ID with the controller's
actual values. Use a fresh run directory, hold staging at the authorized SHA,
and leave sufficient lease time for generation. A lease lasts at most 30 minutes.

`staging_lease.py`: acquire before any deck generation; record its lease ID and
version. Release after proof. Expiry/drift voids evidence; failure preserves the
lease for controller inspection. `status` is local; `assert` and `release` read health.
Any observed authorization drift, expiry or clock rollback immediately writes
the first invalid receipt and retains the occupied lease bytes. That invalid
failure receipt is never overwritten, including by release or cancellation; it blocks
further authorization and valid release even if health or the clock recovers.
Release raises on invalid authorization and leaves the first failure receipt
available for inspection; it cannot turn that receipt into accepted evidence.
The explicit `cancel-expired --actor ORC --lease-id <lease-id>` workflow can
prepare removal of an expired matching lease only when no unresolved operation
or finalization blocker exists. It ends with exit 4 and durable handoff exclusion;
it cannot complete controller reconciliation. Cancellation writes its separate
`lease-cancellations/<lease-id>.json` receipt and preserves the first invalid
`lease-receipts/<lease-id>.json` receipt. It is never evidence acceptance.
Clock observations persist in `lease-observations/<lease-id>.json`, bound to
the lease ID, lane and acquisition time outside the unchanged lease file.
Acquisition, authorization, release and cancellation serialize observations and
receipt publication under `staging-lease-control.lock`. A competing process
stops while that mutex is occupied, including during a slow health probe;
no process reclaims it automatically. The JSON observation is an audit snapshot;
it alone cannot remember a wall sample taken after its last fsync.

The exact final wall floor lives in `lease-clock-floor/<lease-id>.bin`, a coherent
local file-backed Windows mapping bound to the complete lease snapshot. Its page
is made writable and pinned with `VirtualLock` before time is sampled. A separate
fail-fast named kernel mutex protects reading/updating the IEEE-754 wall floor.
Every accepted wall observation, including the last one after blocking cleanup,
updates this resident shared page. There is no subsequent wall-timestamp file
write or new unrecorded wall sample. A fresh process sees the floor even after
the writer exits and all its views close. Never delete the floor to recover.

The lease also records its Windows boot GUID and an independent elapsed deadline.
The actual implementation uses `QueryInterruptTimePrecise` from `KernelBase` on
Server 2022; it counts sleep in 100 ns units and is independent of adjustable wall
time. `SystemBootEnvironmentInformation` supplies the GUID; wall-minus-uptime is
not a boot identity. After publishing to the shared page and releasing its kernel
mutex, the guard samples only this independent clock. Delays in memory publication
cannot extend expiry or create a forgotten later wall sample. Both wall expiry
and elapsed expiry reject ordinary operations. Boot change and elapsed rollback
invalidate the lease; unsupported APIs or failed pinning stop admission.

There is **no rollback tolerance**: comparison of representable wall samples is
exact. On this Python runtime wall time reports 100 ns resolution, but the float
representation at contemporary epoch values has roughly 238 ns spacing. Sampling
latency does not become a permitted rollback window. Forward wall jumps remain
allowed before expiry, without extending the elapsed deadline. An excursion that
is never sampled cannot be diagnosed as an observed rollback. Dirty mapped pages
are coherent on this PC in the same boot; power-loss persistence of the final
sample is not promised. A changed boot fences every old lease regardless of disk
flush. No distributed or cross-PC guarantee is added.

Keep the immutable lease, mapping, audit sidecars and receipts together for
controller inspection. Old leases without a boot certificate cannot be upgraded
by the live CLI. The legacy `now=` injection remains available to deterministic
wall-clock tests; tests of elapsed time/boot also supply the separate `clock=`
provider. Neither injection is exposed as a CLI or environment override.
The staging entrypoint reserves each client health read with
`LeaseManager.health_observation(lane, lease_id)` **before transport**. A numbered
slot under `lease-health/<lease-id>/` records the full immutable lease snapshot
and starts PENDING. The reservation and lease removal share the control mutex;
admission, release and expired cancellation stop while any slot is pending.
Thus an in-flight/late response cannot be overtaken by successful release.
The response's actual SHA is atomically published into its slot before attempting
the control mutex and before response cleanup. Mutex contention may stop the
invocation, but cannot discard B: fresh managers consume the journal before
admission/removal and persist the first invalid receipt. They never substitute
a second fetch for the supplied observation. Even A -> B -> A permanently stops
this lease, before POST or after download, including a well-formed B in an
unhealthy response. Manager health probes also record drift before cleanup.
Standalone `observe_health(lane, lease_id, version)` calls publish before trying
the mutex; concurrent client transports must use the reservation context above.
Unbound library clients retain their ordinary post-probe guard; the staging
entrypoint always supplies the complete lease-bound transaction.

Slot creation and pending/resolved JSON publication fail closed. A crashed,
cancelled, malformed or incomplete health read can leave a pending slot that
requires controller inspection; no subsequent A or expired cancellation silently
clears it. A replacement ID/lane cannot consume another lease's observation.
The journal retains at most 4096 numbered slots per lease, with fail-fast mutex
contention and no lock stealing. Preserve slots alongside receipts during
manual recovery. There is no health-transaction replay or generation resubmission.

Each staging entrypoint reserves one whole generation under the control mutex
before health/authentication transport or a generation POST. Its durable
`lease-operations/<lease-id>/operation.json` binds an immutable operation ID and
lease snapshot. Creating the operation directory is itself a blocker, even if
publishing its JSON fails. Release and cancellation reject every operation
directory: RESERVED, FINALIZING, legacy COMPLETE, FAILED, missing or malformed
records. An abandoned operation never expires away, and no operation can be
replayed using a different output.

The operation covers response parsing/close, checkpoints, polling, downloads,
ZIP extraction/hashing, receipt publication, archive unlink, session close and
generation-lock cleanup. The named kernel semaphore associated with
`executing.lock` spans that work and FINALIZING publication/clock checks.
Durable operation exclusion persists after semaphore release or process death;
the semaphore provides live exclusion and never witnesses acceptance.
The control mutex is not held across client HTTP callbacks. A FAILED directory
is an independent durable blocker if failure-diagnostic JSON publication fails.
Only explicit controller reconciliation can resolve an abandoned/failed operation;
ordinary expired cancellation cannot clear it.

Archive cleanup runs inside guarded completion. The outer entrypoint catches
receipt publication, archive/session/lock cleanup and finally exceptions, voids
the deck receipt, and publishes `INVALID.json`. Invalidation attempts are
independent: failure to publish INVALID does not preserve a valid receipt. A
persistent filesystem refusal is reported and the operation remains blocked for
controller reconciliation. No failed entrypoint may be treated as deck evidence.

Release and expired cancellation recheck ownership, the exact shared clock floor
and expiry after each potentially blocking receipt publication. Durable handoff
exclusion survives lease removal, control-lock cleanup and final validation.
Clock observation publication itself is included: sample fresh time
after its fsync/replace, journal and ownership reads, remember that sample in the
resident witness, then validate elapsed expiry without another wall sample.
Authorization also samples after
control-lock cleanup; bound deck publication has a final admission guard.
If publication outlives expiry or rolls the clock back, a non-accepting UNKNOWN
receipt records the first failure. The lease stays occupied when failure precedes
its unlink; if unlink already happened, the independent durable handoff still
blocks every new owner. OSError has the same exclusion/invalidation boundary.
Cancellation receipts are always invalid evidence; the first invalid receipt is
preserved byte for byte. An UNKNOWN cancellation receipt without a failure reason
may be replaced by its first failure. A published attempt alone does not prove
removal: inspect actual remaining state and the observed command outcome.
Cancellation permits continued expiry, never rollback even when time remains
after expiry. See the FIX5 controller completion contract above.

```powershell
$env:GG_PROOF_LOCK_ROOT = 'G:/Projects/GoGreen/artifacts/ppt-tuesday-20261013/tools/.locks'
python -I scripts/acceptance/staging_lease.py acquire --lane S-S1-3 --purpose 'S1.3 repo deck proof' --max-minutes 30
python -I scripts/acceptance/staging_lease.py status
```

`staging_deck.py`: authenticate using the populated process environment, verify
the lease before each request, generate exactly one job, poll READY and download
the pinned job. Do not automatically resubmit. `--sequence default` omits the
sequence ID; `current` sends null; an explicit saved deck ID is also supported.
Chapter, sequence, fresh output, meeting, timeout, credential availability and
local lease ownership are validated before any health/login/network call.

```powershell
$env:GG_PROOF_LOCK_ROOT = 'G:/Projects/GoGreen/artifacts/ppt-tuesday-20261013/tools/.locks'
python -I scripts/acceptance/staging_deck.py --lane S-S1-3 --lease-id <lease-id> --chapter-id <Test-chapter-id> --meeting '14 October 2026' --sequence default --output artifacts/pathway-S/S1.3/live-new/deck
```

Observe the actual command exit. Exit 4 requires the generation disposition in
the FIX5 contract before release; every other nonzero/unknown exit requires
failure inspection. Do not put generation and release in an unattended sequence.
After the exact operation has been inspected and archived under that disposition:

```powershell
python -I scripts/acceptance/staging_lease.py release --lane S-S1-3 --lease-id <lease-id>
```

Observe this actual exit separately. Even exit 4 retains the durable handoff
blocker until the explicit release disposition; no new owner may start yet.

PowerShell examples containing angle-bracket placeholders must be edited before
execution. Attach `deck-receipt.json`, facts JSON, native `render-receipt.json`,
selected PNGs, raw lease receipt and the separate controller dispositions. Raw
UNKNOWN/invalid receipts alone cannot be accepted. Version drift or any `INVALID.json` means
the output cannot be accepted as proof. Open the real deck in PowerPoint F5 for
Khushi's manual check; native export does not prove moving timers.

`staging_login.ts`: a separate live smoke login; it verifies the expected Test
chapter admin and closes the browser without saving auth state. Configuration
is environment-only; no Playwright trace is started and no HAR is configured.
The direct browser context does not inherit the app test runner trace setting.
All CLI arguments (including `--help`) are rejected before
browser launch. Set compiler options through the environment so the command
works in Windows PowerShell 5.1 as well as PowerShell 7.

```powershell
$env:TS_NODE_COMPILER_OPTIONS = '{"module":"CommonJS","moduleResolution":"node"}'
npx ts-node scripts/acceptance/staging_login.ts
```

For a browser proof script, import `stagingLogin`, call it with your browser and
explicit `chapterId`, and create pages from the returned guarded context. Close
the context/browser in `finally`. Do not bypass its guards with independent
browser contexts or direct HTTP clients. All redirects and external assets are
blocked, so inspect the intended page route if navigation fails.

File tools accept only local deck/evidence paths. HTTP URLs and UNC/SMB paths
are refused before file or COM access; download the deck into a local run folder.

## Acceptance boundaries

- SC1: owner PC offline gate plus Khushi's separate Windows screenshot.
- SC2: Python/Node guard regressions assert no transport on production inputs;
  redirect contracts use transport doubles, with all sockets and real COM blocked.
- SC3: scan the changed tool files for secrets; controller also runs the repo-wide
  secret detector before merge. Test fixtures use only visibly synthetic values.
- SC4: one real staging deck generated, read and rendered with these repo tools.
  Local fixture decks and fake COM tests cannot satisfy SC4.


## Coordinator follow-ups and manual recovery

Generated receipts, deck bundles, PNGs and sibling `.download-*`/`.deck-*`
outputs belong under `/artifacts/`, which is ignored by Git. Already tracked
artifacts stay tracked; do not add downloaded chapter content with `git add -f`.

Read-only `staging_lease.py status` already reads the local lease without health.
It does not diagnose every abandoned mutex or COM blocker. Stale-lock status and
recovery improvements remain pending: `exclusive_lock` writes metadata before its
cleanup `try`, and release/cancel-expired require working staging health. When
health is down, they preserve the lease. Never remove locks merely because they
are old or the lease expired.

For controller-directed manual recovery: stop every proof driver/session on this
PC, obtain the cross-machine generation handoff, and confirm the recorded PID is
no longer running and no staging job or PowerPoint driver remains. Read status and
inspect the exact configured root's `staging-lease-control.lock`,
`staging-generation.lock`, `powerpoint-render.lock`, `staging-lease.json` and
`powerpoint-render.blocked.json` as applicable. Preserve copies and hashes in a
private artifact run, mark interrupted evidence INVALID, and record the incident
in the MR. Only after controller inspection, manually remove the specific stale
file(s) by literal path; never remove the whole root, a live owner's lock, or
historical receipts. Reacquire a fresh lease at the authorized SHA before a new
proof. Do not treat manual removal as successful release or proof acceptance.

Lease health reads use at most three transport attempts (20 seconds per attempt,
250 ms between attempts). Connection/timeouts and interrupted response bodies may
retry; TLS errors, HTTP status errors, redirects, invalid JSON, unhealthy status/DB
and malformed versions fail immediately. A healthy changed SHA fails the lease
comparison immediately. Lease ownership and expiry are checked again before each
retry and after the read; retries do not extend the lease. No generation POST is
retried or resubmitted.

Expired matching ORC cancellation uses a separate retry guard: it permits an
invalid receipt, but requires unchanged matching ownership, continued expiry
and a clock at least as high as every persisted observation, before each retry
and after health returns. Renewal, replacement or rollback retains the lease.
These cancellation checks never authorize an ordinary admission or release.

Immediately after a valid job ID is admitted, generation atomically writes a
sibling `<output-name>.job-status.json`, outside the still-fresh deck directory.
It contains only job ID, allowlisted job status, pinned health version and
`evidence_valid: false`. Validated polling statuses update it. It contains no
credentials, request payload, chapter/member data or response URLs and remains
available when a later health check or download fails. It is an inspection
checkpoint, never a successful download receipt or proof. An existing checkpoint
stops a new invocation before HTTP so the earlier identity cannot be overwritten.
Controller recovery of an existing READY job remains a separate operation; these
tools add no resume command. Preserve the checkpoint and failed attempt; do not
choose a new output merely to resubmit the same generation. ZIP validation,
atomic extraction and the final `deck-receipt.json` retain their existing roles.

Still pending for later work: health is checked on each 1 MiB download chunk
(the lease/expiry check should remain while avoiding that extra health read);
transitive Python dependencies need a pinned requirements file with hashes;
COM has no timeout or explicit DisplayAlerts policy. If COM hangs, controller
inspection is required; do not kill a user-owned PowerPoint. Cross-PC exclusion
is a controller protocol, not a distributed guarantee from these files.

Owner-only outside this MR: resource-group ordering and missing Zoho build
variables. Builder changes here do not configure either. The controller must
integrate the four fixes with the existing S1.1 retry, obtain exact-head CI and
Argon delta review, and execute staging/native proof only after merge. Offline
GREEN establishes none of those approval or deployed acceptance gates.
