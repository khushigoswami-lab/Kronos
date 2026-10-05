# PPT Service Architecture

This document describes the durable PPT-job contract implemented in this
repository at the time of writing. It is not evidence that the same code,
configuration, containers, or Cloudflare Worker are deployed. Verify live
identity and configuration before any operational action.

## Request paths

```text
Slide Manager or PPT Builder
  -> authenticated Next.js routes
       POST /api/ppt/auto-generate or /api/ppt/generate-bundle
       GET  /api/ppt/jobs/<jobId>
       GET  /api/ppt/jobs/<jobId>/download
  -> internal Docker-network PPT service
       POST /jobs, GET /jobs/<jobId>, GET /jobs/<jobId>/download
  -> persistent job metadata and ZIP volumes
```

Next.js authenticates and authorizes the caller for the selected chapter,
constructs an immutable render snapshot, resolves permitted attachment paths,
and derives a SHA-256 fingerprint scoped to chapter and generation-contract
version. The internal service does not accept arbitrary output locations.
Knowledge of a job UUID alone is not authorization at the public route.

Both submit routes return `202 Accepted`, including the job ID, current state,
deduplication flag, and public status/download URLs. Public status responses
are `Cache-Control: no-store`. The status route also performs the idempotent,
monotonic `Chapter.lastDeckNumbering` update for a ready job with slide keys.

## Durable queue and states

The service persists each request and record below `ppt_data:/app/data`:

```text
/app/data/ppt-jobs/<job-id>/request.json   immutable accepted snapshot
/app/data/ppt-jobs/<job-id>/job.json       durable state and artifact metadata
/app/data/ppt-work/                        private intermediate PPTX files
/app/static/downloads/<job-id>.zip         published ready artifact
```

`PPT_JOB_ROOT`, `PPT_JOB_WORK_ROOT`, and `PPT_JOB_DOWNLOAD_ROOT` configure
those roots; Compose maps `ppt_data` to `/app/data` and `ppt_downloads` to
`/app/static/downloads`. The archive directory is not a public static download
surface: authenticated Next.js routes proxy the internal download response.

States are `QUEUED`, `RUNNING`, `READY`, `FAILED`, and `EXPIRED`.

- A matching fingerprint reuses a `QUEUED`, `RUNNING`, or unexpired `READY`
  record. Failed and expired records are never reused.
- A newly admitted job starts `QUEUED`, renders as the sole `RUNNING` job,
  packages to a temporary ZIP, then becomes `READY` only after verification
  and atomic publication. Rendering/packaging failures become `FAILED` with a
  diagnostic ID; the detailed exception remains in service logs.
- On startup, valid ready ZIPs stay ready, queued jobs are reconstructed in
  FIFO creation order, and one interrupted running attempt is requeued. A
  second interrupted attempt fails rather than looping forever. Invalid ready
  artifacts fail, and stale temporary files are removed.
- Retention changes eligible `READY` records to `EXPIRED`; it never deletes an
  active download, a running job, or unrelated host files.

The queue has one worker thread and at most three distinct queued jobs by its
default configuration. This is a **single PPT-service instance** design. The
in-process worker lock does not coordinate separate containers or hosts. Do
not scale `ppt-service` above one instance while this design is in use.

The migration trigger is explicit: introduce coordinated persistence such as a
Postgres-backed queue and object storage before either (a) operating more than
one PPT-service instance or (b) moving artifacts off the current host. Until
then, a multi-instance rollout is unsupported.

## ZIP artifact and download contract

The only successful user artifact is a ZIP. It always contains non-empty
`main.pptx` at archive root, and includes external decks only as validated,
unique `presentations/<slide-key>.pptx` members. The service writes with
`ZIP_STORED`, reopens the temporary archive, runs `ZipFile.testzip()`, checks
expected members and `main.pptx`, calculates a strong SHA-256 ETag, and
atomically renames it to the final ZIP before setting `READY`.

For a ready job, the browser navigates to its authenticated download URL; it
does not load the artifact into JavaScript memory. The Next.js proxy preserves
the service stream and forwards `Range` and `If-Range`. Complete and valid
single-range responses provide `application/zip`, a sanitized `.zip`
`Content-Disposition`, exact `Content-Length`, strong `ETag`,
`Accept-Ranges: bytes`, and `Cache-Control: private, no-store`. Valid ranges
return `206` and `Content-Range`; an invalid range returns `416` with
`Content-Range: bytes */<size>`.

The browser polls status while a job is active, backs off from one to five
seconds with jitter, pauses polling in a hidden tab, and retains a direct
**Download ZIP** link after readiness. A refreshed page may resume known job
state, but durable server state is authoritative. Disconnecting a page or a
download does not cancel a shared job or delete its artifact.

## Retention and storage protection

Retention runs at service startup, hourly, and before admission of a distinct
job. The repository configuration is:

| Control | Value |
| --- | ---: |
| ready-artifact age | 24 hours (`86400` seconds) |
| retained ready artifacts | 10 |
| total ready ZIP bytes | 5 GiB (`5368709120`) |
| required free filesystem space | 15 GiB (`16106127360`) |
| queued distinct jobs | 3 |

Cleanup expires by age first, then evicts the oldest ready artifacts until
count, bytes, and free-space requirements hold. If managed artifacts cannot
restore the free-space floor, new distinct submissions receive `507`; it does
not remove user uploads or unrelated files. A single ZIP larger than the hard
byte limit is not published.

## Health and observability

`GET /health` on the PPT service returns normal service status plus a `pptJobs`
object with `workerAlive`, `runningJob`, `queueDepth`, `readyArtifacts`,
`readyBytes`, `freeDiskBytes`, `lastCleanupAt`, and `cleanupHealthy`. Inspect
these fields after startup and throughout acceptance; a generic HTTP 200 alone
does not demonstrate queue or storage readiness.

Structured service logs include a job ID and fingerprint prefix, never the
render payload. Expected events include submission/deduplication, queue
rejection, render and packaging boundaries, ready/failure, range download,
startup recovery, expiry, and reclaimed cleanup bytes. Retain the acceptance
job IDs, timestamps, response headers, health captures, and relevant logs in
the approved change record.

## Edge boundary

Cloudflare Worker source is dashboard-managed, not repository-managed here.
The intended edge behavior is a 95-second timer for time to origin response
headers only; it must be cleared once `fetch()` resolves with headers so a
streamed body can exceed 95 seconds. The Worker implementation, deployment ID,
route attachment, and rollback version must be captured from Cloudflare during
an approved edge change. See `docs/runbooks/ppt-async-generation-rollout.md`.

## Renderer and theme reference

The job worker calls `full_generation.generate_full_deck()`, which preserves
the existing renderer behaviour and returns slide count plus normalized
`slide_keys`. The compatibility `/generate-full` route remains internal legacy
behaviour; new browser generation paths use the job API above.

The renderer is split across `theme.py`, `templates_person.py`,
`templates_content.py`, `templates_weekly.py`, `templates_misc.py`, and
`slide_templates.py`. The base template is
`ppt-service/static/assets/kronos_theme.pptx`; its layout 11 provides the
header/footer chrome. `theme_background.jpeg` is applied as the slide
background, and templates should use the `SAFE_*` bounds in `theme.py`.

`_add_rounded_photo()` supplies the shared round-rectangle photo treatment,
including the white depth fill and light-gray border. Per-count member layout
and pagination remain tuned implementation details in
`templates_person.py`; verify that source before changing a slide layout.

`meeting_config.py` supplies the default catalog, while the app passes custom
definitions and ordered enabled state in the immutable job snapshot. Member
photo mounts, slide content, profile uploads, audio, and static uploads are
read through the server-configured attachment-root allowlist. The worker
rejects attachment paths outside that allowlist.

### Round-2 rendering rules (Weekly / R&T selected masters)

- **Header/footer band reservation.** `resolveManagedLayoutGeometry`
  (`src/lib/ppt/managed-layout-geometry.ts`) reserves a header or footer band
  only when something is drawn in it: chapter text, or an enabled band that
  has an asset or an explicit height. `ChapterTheme.headerEnabled` and
  `footerEnabled` default to true, so an unbranded chapter must not lose 1.0
  in of slide; reserving blank bands used to squash managed masters (the
  Weekly/R&T timer came out 1.3 x 1.127). Export, the layout editor canvas,
  the editor right rail and the target-layout validation all pass the
  `headerAssetId`/`footerAssetId` so every call site follows the same rule.
- **Timer is square.** `_add_countdown_badge` fits the square countdown
  movie/poster to the slot's short side and centres it; it never stretches.
- **Portraits are cover-cropped.** `_add_rounded_photo(fit='cover')` is the
  default: without member crop settings the source is cropped to the box
  aspect (`crop_x=0.5`, `crop_y=0.35`, zoom 1, so faces keep their headroom),
  skipped when the aspect already matches within 0.005. `fit='stretch'` keeps
  the legacy placement. Explicit member crop settings are unchanged.
- **Photo shape.** `master_layout.apply_photo_shape()` maps a slot's
  `photoShape` (pill, rect, circle, rounded_rect, ...) to the preset
  geometry; both `linked_layout.py` and the Weekly/R&T selected-master
  renderer use it. `pill` stays the default.
- **Run-level fonts.** Master text styles are written on every run as well as
  on the paragraph defaults (`a:pPr/a:defRPr`), which PowerPoint can ignore.
  A stat slot (referrals, 1-2-1s, CEUs) renders as one text box with the
  value in `defaultFont` and the label in `labelFont`, honouring the slot's
  `align`, `verticalAlign` and `textFrame`; the text stays `"N\nLabel"`.
  Body slots may therefore carry `align`, `verticalAlign` and `labelFont`.
- **Fit rule (never truncate).** `_fit_member_size` in `templates_weekly.py`
  measures name, category, company and next presenter with per-character
  advance tables for Calibri and Arial, Regular and Bold (read from the
  fonts' `hmtx`; any other family is measured as Arial), less the slot's
  text-frame insets, and picks the largest whole-point size up to the slot's
  font size at which the text fits on one line in the slot width. If even the
  8 pt floor (`_MIN_MEMBER_FONT_PT`) needs wrapping, the text wraps inside the
  slot height, going below 8 pt only when the wrapped lines cannot fit; it is
  never cut. Pair kerning is not modelled, so the size is never larger than
  PowerPoint's own one-line limit and at most a point smaller (checked on 597
  Weekly/R&T deck strings).

