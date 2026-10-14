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
on port 443, or exact `localhost` over HTTP/HTTPS on a chosen local port.
Production, userinfo, encoded authorities, lookalikes, trailing-dot hosts and
backslashes fail before requests. Redirects are never followed, including browser
redirects. Browser proof contexts also block service workers and WebSockets.
The gate independently blocks external sockets and cannot run arbitrary commands.
It cannot serve as a generic app lint/build wrapper anymore.

Python auth reads only process variables `STAGING_CA_EMAIL` and
`STAGING_CA_PASSWORD`. The login CLI also needs `STAGING_CHAPTER_ID`; optional
`STAGING_BASE_URL` defaults to staging. No secrets file, `.env` loader, netrc,
saved storage state, cookies, tokens or credentials are copied or written.
Have the owner populate those variables securely in the current shell; never
paste their values into a command, source file, screenshot, transcript or receipt.

The fallback is `%TEMP%\gogreen-acceptance-locks`; TEMP may be per-user or
per-session, so it does not guarantee coordination across users/worktrees.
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
driver lock. Choose actual relevant slide numbers or use `--title 'Weekly'` and
inspect the selected numbers. Package facts alone are not native rendering.

```powershell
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

```powershell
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
python -I scripts/acceptance/staging_deck.py --lane S-S1-3 --lease-id <lease-id> --chapter-id <Test-chapter-id> --meeting '14 October 2026' --sequence default --output artifacts/pathway-S/S1.3/live-new/deck
python -I scripts/acceptance/staging_lease.py release --lane S-S1-3 --lease-id <lease-id>
```

PowerShell examples containing angle-bracket placeholders must be edited before
execution. Attach `deck-receipt.json`, facts JSON, native `render-receipt.json`,
selected PNGs and the lease receipt. Version drift or any `INVALID.json` means
the output cannot be accepted as proof. Open the real deck in PowerPoint F5 for
Khushi's manual check; native export does not prove moving timers.

`staging_login.ts`: a separate live smoke login; it verifies the expected Test
chapter admin and closes the browser without saving auth state. Configuration
is environment-only; all CLI arguments (including `--help`) are rejected before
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
  redirect contracts use localhost or transport doubles, with external sockets blocked.
- SC3: scan the changed tool files for secrets; controller also runs the repo-wide
  secret detector before merge. Test fixtures use only visibly synthetic values.
- SC4: one real staging deck generated, read and rendered with these repo tools.
  Local fixture decks and fake COM tests cannot satisfy SC4.
