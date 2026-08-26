# Asynchronous PPT Generation and ZIP-Only Downloads

**Date:** 2026-08-26
**Status:** Approved 2026-08-26
**Target repository:** `tds/kronos`
**Target branch:** `main`, through a merge request
**Production baseline:** `51b140d57312e6dca788701032a0730a1f42cdd7`

## Summary

Replace Slide Manager's single long-running generate-and-download request with a
persistent, asynchronous job flow hosted by the existing PPT service. The PPT
service processes one generation at a time, deduplicates identical requests,
stores one completed artifact, and lets any authorized requester independently
download that artifact.

Every Slide Manager generation download is a ZIP, including a deck with no
external PPT attachments. The ZIP contract is:

```text
<meeting-name>.zip
└── main.pptx
```

When external PPT files are present, the same contract becomes:

```text
<meeting-name>.zip
├── main.pptx
└── presentations/
    ├── <slide-key-1>.pptx
    └── <slide-key-2>.pptx
```

The ZIP is created once with store mode rather than recompressing PPTX files,
because PPTX is already a ZIP-based compressed format. Downloads stream from
the saved ZIP with a known length, ETag, and byte-range support. Neither the
Next.js application nor the browser holds the complete artifact in memory.

## Problem statement

The current `/api/ppt/auto-generate` request performs all work before returning:

1. Next.js builds the complete meeting payload.
2. Next.js waits for the Python `/generate-full` endpoint.
3. Next.js fetches the completed PPTX and materializes it as a `Buffer`.
4. Next.js either returns that PPTX directly or creates a ZIP response.
5. The browser fetches the entire response into a `Blob` before starting the
   actual file download.

This creates several coupled failure modes:

- generation can exceed the Cloudflare Worker's 95-second request timeout;
- slow client downloads can be aborted by the same timeout even after the
  origin completed generation;
- repeated clicks or multiple users start overlapping expensive generations;
- large artifacts consume avoidable memory in both Next.js and the browser;
- a request with no external PPT files returns a plain `.pptx`, contrary to
  the required download contract;
- the existing cleanup runs only when a new generation starts, removes only
  old `.pptx` files, and has no count, byte, or free-disk protection.

The observed production shape makes parallel generation unsafe: the host has
4 vCPUs and 3.8 GiB RAM, while the PPT container is limited to 1 CPU and 3 GiB
and already uses roughly 935 MiB at idle. Recent decks have been about 130 MiB,
and historic media-heavy generation has driven Python and Next.js close to
their memory limits.

## Goals

- Return from a generation submission quickly, without holding an HTTP request
  open for rendering.
- Run at most one PPT generation at a time on the current server.
- Coalesce identical concurrent requests into one job and one artifact.
- Always give users a `.zip` containing `main.pptx`.
- Preserve the existing `presentations/<slide-key>.pptx` relative-link layout
  when external decks are attached.
- Allow multiple users to download the same completed file independently.
- Support slow or interrupted downloads with accurate length, ETag, and Range
  responses.
- Keep generation and download memory bounded by small working buffers rather
  than artifact size.
- Persist queued jobs, job state, and ready artifacts across PPT-service
  restarts.
- Bound retained artifacts by age, count, total bytes, and host free space.

## Non-goals

- Redis, RabbitMQ, S3-compatible storage, or a new worker service.
- Parallel PPT rendering on the current host.
- Cross-server queue coordination. If the PPT service is scaled beyond one
  instance, the queue must first move to Postgres or another shared coordinator.
- Changing slide content, slide ordering, scoring, or recognition rules.
- Recompressing media or changing the existing PPT rendering logic.
- Building a full job administration dashboard.
- Keeping generated artifacts permanently.

## Architecture

### Boundary and ownership

The Next.js application remains responsible for authentication, chapter access,
and constructing the effective generation snapshot from current application
data. The PPT service owns job persistence, queue serialization, rendering,
packaging, retention, and artifact streaming.

The existing named volumes provide the durable storage required for this
single-server design:

- `ppt_data:/app/data` stores job metadata and immutable request snapshots.
- `ppt_downloads:/app/static/downloads` stores temporary PPTX files and final
  ZIP artifacts.

No new database table or infrastructure service is required.

### End-to-end flow

1. A user selects **Generate** in Slide Manager.
2. Next.js authenticates the user, verifies chapter access, builds the same
   effective slide payload used today, resolves external-PPT references, and
   computes a deterministic fingerprint.
3. Next.js submits the immutable snapshot and fingerprint to the PPT service.
4. The PPT service atomically creates a queued job, or returns the existing
   unexpired job with the same fingerprint.
5. Next.js returns `202 Accepted` with the job ID and status/download URLs.
6. The browser polls the authenticated status URL with bounded backoff.
7. The single PPT worker renders the intermediate `main.pptx`, builds a
   store-mode ZIP in a temporary path, verifies the ZIP, and atomically renames
   it to its final path.
8. The ready status exposes the final filename, byte length, ETag, slide count,
   rendered slide keys, and expiry time.
9. The browser starts a normal navigation download from the authenticated
   download URL. It does not fetch the complete file into a JavaScript `Blob`.
10. Next.js streams the internal PPT-service response to the browser while
    forwarding Range and validator headers. The stored ZIP is not copied or
    rebuilt per user.

### Job identity and deduplication

Next.js computes a SHA-256 fingerprint over a canonical JSON document that
contains:

- chapter ID;
- effective `generate-full` payload after generated data, saved configuration,
  enabled state, ordering, styles, custom definitions, cutoff data, seating,
  and meeting date have been merged;
- external attachment identities, each represented by the ZIP member name,
  normalized source path, file size, and nanosecond modification time;
- a generation-contract version constant.

Object keys are sorted recursively before hashing. Volatile values such as job
IDs, request timestamps, output filenames, and temporary paths are excluded.
Including the chapter ID prevents artifacts from being shared across chapter
authorization boundaries even if their content happens to match. Incrementing
the generation-contract version invalidates deduplication after a rendering or
packaging behavior change.

The PPT service maintains one fingerprint index for jobs that are `QUEUED`,
`RUNNING`, or unexpired `READY`. A matching submission returns that job with
`deduplicated: true`; it never appends a second queue item or regenerates the
artifact. A failed or expired job is not reused.

This gives the required concurrency behavior: if five users generate the same
event, the service performs one render and all five users observe the same job
and ready ZIP.

### State model

Jobs use the following states:

| State | Meaning |
|---|---|
| `QUEUED` | Immutable request accepted and waiting for the worker. |
| `RUNNING` | The single worker owns the job and is rendering or packaging. |
| `READY` | ZIP was integrity-checked and atomically published. |
| `FAILED` | Validation, rendering, packaging, or integrity verification failed. |
| `EXPIRED` | Retention removed the artifact; a new submission may generate again. |

Each job record contains at least:

- UUID job ID and SHA-256 fingerprint;
- chapter ID and sanitized download filename;
- state, phase, and optional queue position;
- created, started, completed, failed, and expiry timestamps as applicable;
- slide count and rendered slide keys, preserving the current authoritative
  Slide Manager numbering update;
- final ZIP path, byte length, and strong ETag;
- a sanitized user-facing error code/message and an internal diagnostic ID.

Job records live under `/app/data/ppt-jobs/<job-id>/`. The immutable request and
mutable state are separate JSON files. Every state write uses write-to-temp,
`fsync`, and `os.replace` so a service or host interruption cannot leave
partially written JSON as authoritative state.

### Queue and server protection

One background worker thread in the PPT-service process consumes a FIFO queue.
Only that worker invokes the PowerPoint builder; Flask request threads only
validate, enqueue, inspect state, or stream completed files.

The queue allows one `RUNNING` job and up to three distinct `QUEUED` jobs by
default. Deduplicated callers do not count as additional jobs. When the distinct
queue is full, a new fingerprint receives `429 Too Many Requests` with a
`Retry-After` value; existing jobs and their downloads remain available. The
limit is configurable but must not be increased in production without a fresh
capacity check.

Multiple downloads may run concurrently because they only read the same file.
Each response uses bounded stream buffers, so five downloads of a 130 MiB ZIP
store one 130 MiB artifact and transfer about 650 MiB over the network without
five generations or five full-memory copies. Available network bandwidth is
shared, so individual downloads may slow down; Range support makes interruption
recoverable.

### Startup and restart recovery

At PPT-service startup, the queue manager scans persisted job records and final
artifacts before accepting work:

- valid `READY` jobs with matching artifact metadata stay ready;
- `QUEUED` jobs return to FIFO order by creation time;
- a job left `RUNNING` is reset to `QUEUED` and retried once, because the prior
  process cannot still own it in the single-container design;
- a second interrupted attempt becomes `FAILED` to prevent a crash loop;
- incomplete `.tmp` files are removed;
- a `READY` record with a missing or invalid ZIP becomes `FAILED`.

Queue startup is idempotent. A process-level lock prevents two worker loops in
the same service process. This design assumes exactly one PPT-service container,
matching current production deployment.

## Packaging contract

### Always ZIP

Both Slide Manager download entry points—automatic generation and the shared
bundle path—must enforce the same ZIP-only contract. The current plain-PPTX
fallback in `buildBundleResponse` is removed. Internal rendering may create a
temporary `.pptx`, but no user-facing successful response has PPTX content type
or a `.pptx` download filename.

The archive always has `main.pptx` at its root. The `presentations/` directory
is represented only when it contains external attachments; an empty directory
entry is not required.

If a declared external attachment is missing or unreadable at submission time,
the request fails validation instead of publishing a deck with a dangling
relative hyperlink.

### Efficient and atomic creation

Python creates the archive with `zipfile.ZipFile(..., compression=ZIP_STORED)`.
PPTX files are already compressed ZIP containers, so another DEFLATE pass costs
CPU for little reduction and delays availability.

The worker writes `<job-id>.zip.tmp`, closes it, reopens it, runs
`ZipFile.testzip()`, verifies the expected member names, and confirms
`main.pptx` is non-empty. It then calculates the strong ETag, atomically renames
the file to `<job-id>.zip`, persists `READY`, and only then deletes the
intermediate PPTX. On any failure, the final filename is never exposed and the
job becomes `FAILED`.

## API contracts

### User-facing Next.js API

All new `/api/ppt/jobs/...` handlers perform explicit session and chapter
authorization because `/api/ppt` is excluded from the broad middleware matcher.
Knowledge of a UUID is not treated as authorization.

#### Submit

`POST /api/ppt/auto-generate`

Successful new and deduplicated submissions return `202 Accepted`:

```json
{
  "jobId": "uuid",
  "status": "QUEUED",
  "deduplicated": false,
  "statusUrl": "/api/ppt/jobs/uuid",
  "downloadUrl": "/api/ppt/jobs/uuid/download",
  "expiresAt": null
}
```

A deduplicated `RUNNING` or `READY` job returns its current status in the same
shape. Invalid input returns `400`, unauthorized/forbidden access returns
`401`/`403`, a full distinct-job queue returns `429`, and storage pressure that
cannot be corrected by retention returns `507`.

#### Poll status

`GET /api/ppt/jobs/<job-id>`

The response includes state, phase, queue position when known, timestamps,
slide count when known, error details for `FAILED`, and artifact metadata for
`READY`. Status responses use `Cache-Control: no-store`.

#### Download

`GET /api/ppt/jobs/<job-id>/download`

For `READY`, the response includes:

- `Content-Type: application/zip`;
- `Content-Disposition: attachment; filename="<sanitized-name>.zip"`;
- exact `Content-Length` for `200`, or selected range length for `206`;
- strong `ETag`;
- `Accept-Ranges: bytes`;
- `Cache-Control: private, no-store`.

The handler supports a single RFC byte range and `If-Range`, returning `206`
and `Content-Range` for a valid range or `416` with `Content-Range: bytes
*/<size>` for an invalid range. It forwards those headers to the internal PPT
service and streams the body without calling `arrayBuffer()`, `Buffer.from()`,
or `blob()`.

Non-ready jobs return `409` with current state; expired or unknown jobs return
`410` or `404` respectively. Authorization is checked before revealing which
case applies.

### Internal PPT-service API

The app communicates with these endpoints only over the existing Docker
network:

- `POST /jobs` validates and creates/deduplicates a job.
- `GET /jobs/<job-id>` returns persisted job state.
- `GET /jobs/<job-id>/download` streams a complete or ranged ZIP.

The request snapshot contains pre-resolved paths under explicitly allowed
mounted roots. The PPT service rejects path traversal, paths outside those
roots, unsafe ZIP member names, duplicate members, and non-PPTX external files.
The service never accepts an arbitrary output path from the caller.

## Browser experience

`usePptAutoGenerate` changes from a long binary fetch to a submit/poll/download
state machine:

```text
preparing -> queued -> rendering -> packaging -> ready -> download_started
                                                   \\-> error
```

- Submission returns quickly and the UI shows queue or rendering state.
- Polling starts at one second and backs off to five seconds, with jitter.
- Polling pauses while the tab is hidden and resumes immediately when visible.
- Refreshing the page can resume a known job ID stored for that chapter and
  meeting date; server state remains authoritative.
- Once ready, the hook clicks a normal authenticated download link. It does not
  read the response into a Blob.
- The UI retains a visible **Download ZIP** link if automatic download is
  suppressed or the user wants to retry.
- A failed job shows the sanitized reason and allows a fresh submission.
- Repeated Generate clicks while the same fingerprint is active resolve to the
  same job rather than starting more work.

The status UI reports generation phase and elapsed time, but it does not claim
byte-level download progress. The browser owns the direct file transfer and its
native download UI. This tradeoff is required for bounded browser memory and
reliable resume behavior.

## Cloudflare Worker behavior

The Worker must stop applying one fixed abort deadline to the entire lifetime
of a streamed response. Replace `AbortSignal.timeout(95_000)` with an explicit
`AbortController` and timer that protects only time to origin response headers.
Clear that timer immediately after `fetch()` resolves with headers, before
returning the response stream.

The asynchronous submit and status requests should return headers in seconds.
The download endpoint returns headers as soon as authorization and range
validation finish, so a slow user's body transfer can continue beyond 95
seconds without the Worker aborting it.

Worker deployment is an external production configuration/code change. Its
exact current source and deployment path must be captured and reviewed during
implementation planning; it is not assumed to be versioned in this repository.

## Retention and disk safeguards

Completed ZIPs are temporary cache artifacts. Cleanup runs at service startup,
on a fixed hourly schedule, and before accepting a distinct new job. It is not
dependent on successful generation.

The enforced limits are:

- maximum age: 24 hours after completion;
- maximum retained ready artifacts: 10;
- maximum total retained ready ZIP bytes: 5 GiB;
- minimum host filesystem free space after cleanup: 15 GiB.

Cleanup first expires artifacts older than 24 hours, then evicts the oldest
remaining `READY` jobs until all count, total-byte, and free-space limits are
satisfied. It skips `RUNNING` jobs, temporary output actively owned by the
worker, and artifacts with an active download response. Failed job diagnostics
may retain small metadata for 24 hours, but no failed intermediate PPTX or ZIP
is retained.

If one newly created artifact alone exceeds the 5 GiB hard ceiling, it is not
published as `READY`; the temporary output is removed and the job fails with a
storage-limit error. If cleanup cannot restore 15 GiB free because space is
consumed outside managed PPT artifacts, new distinct jobs receive `507` without
deleting unrelated files.

The current `.pptx`-only, generation-triggered cleanup is replaced by this
policy. Intermediate PPTX files are deleted only after ZIP integrity checks and
atomic publication succeed.

## Error behavior

- Validation failures occur before queue admission and do not consume a slot.
- Generation and packaging exceptions become `FAILED` with a stable diagnostic
  ID; full stack traces stay in service logs.
- A user disconnect or closed browser does not cancel a queued/running job,
  because other users may share it.
- A download disconnect does not alter job state or delete the artifact.
- A retry after a network failure downloads the same artifact and may use a
  Range request.
- A retry after `FAILED` creates a new job; failed fingerprints are not reused.
- Cleanup and queue recovery errors are logged and surfaced by health detail,
  but must not corrupt valid ready artifacts.

## Observability

Structured application logs must include job ID and fingerprint prefix but no
user-sensitive slide payload. Required events are submission, deduplication,
queue admission/rejection, render start/end, packaging start/end, ready,
failure, download start/end/range, recovery, expiry, and cleanup bytes reclaimed.

The PPT service health response adds non-sensitive queue detail: worker alive,
running job present, queue depth, ready artifact count/bytes, and free disk
bytes. Alerting infrastructure changes remain outside this repository; the
fields and logs make later monitoring integration possible without redesign.

## Testing and acceptance

Implementation follows test-driven development.

### Python unit and integration tests

- canonical job state transitions and atomic state writes;
- one worker serializes distinct jobs;
- simultaneous identical submissions create one job and invoke generation once;
- queue limit counts distinct fingerprints but not deduplicated callers;
- startup recovery requeues one interrupted run and fails a second interruption;
- no-attachment generation creates a valid ZIP containing only `main.pptx`;
- attachment generation creates exact `main.pptx` and `presentations/...`
  members using `ZIP_STORED`;
- missing attachment fails validation;
- final publication occurs only after `testzip()` and member verification;
- intermediate PPTX deletion occurs only after successful publication;
- cleanup enforces age, count, byte, and free-space rules and skips active files;
- complete, partial, suffix, invalid, and `If-Range` download cases return the
  correct status and headers.

### Next.js tests

- submit builds a stable fingerprint for identical effective input and changes
  it when render-affecting data or attachment metadata changes;
- session and chapter authorization applies to submit, status, and download;
- `202`, `400`, `429`, `507`, and internal failure responses map correctly;
- status responses are not cached;
- download Range and validator headers are forwarded and the body is streamed;
- no download path materializes the artifact with `arrayBuffer`, `Buffer`, or
  Blob;
- automatic and shared bundle flows always expose a `.zip` filename and ZIP
  content type.

### Browser tests

- Generate submits once, polls through queued/running/ready, and starts the
  normal ZIP download;
- two clients for one fingerprint receive one job ID;
- refresh resumes status for the saved chapter/date job;
- ready state exposes a reusable **Download ZIP** link;
- failure and queue-full states are actionable and do not leave the button
  permanently disabled.

### Production acceptance

After normal build/test/deploy validation, production acceptance must prove:

1. A meeting with no external PPT attachments downloads a ZIP whose only member
   is `main.pptx`.
2. A meeting with external PPT attachments downloads the required
   `presentations/` members and their hyperlinks resolve after extraction.
3. Two concurrent Generate actions for the same event produce one generation,
   one job ID, and one stored ZIP.
4. Two distinct events queue and render sequentially, never concurrently.
5. At least five concurrent downloads read the same stored ZIP without material
   PPT-service or Next.js memory growth.
6. A throttled download lasting longer than 95 seconds completes successfully.
7. An interrupted download resumes with `206 Partial Content` and a matching
   ETag.
8. A controlled PPT-service restart preserves a ready job and safely recovers a
   queued/interrupted job.
9. Cleanup removes only managed expired/old artifacts and leaves at least 15 GiB
   free when managed artifacts can satisfy that threshold.

## Rollout and rollback boundaries

The implementation plan must order the deploy so no mixed-version request can
enter an unsupported API contract. The PPT-service job API and storage recovery
land before the UI switches from synchronous binary handling. The Worker timer
change is validated separately at the edge.

Rollback must preserve durable job/artifact volumes and must not delete user
uploads. Rolling back the app UI can temporarily restore the previous sync API
only if the compatible PPT endpoint remains available; rolling back the PPT
service must not interpret job metadata as meeting configuration. Exact deploy,
health, smoke-test, and rollback commands belong in the implementation plan and
remain subject to the normal production approval gate.

## Alternatives considered

### In-memory queue in Next.js

Rejected because Next.js process restarts would lose jobs, multiple app
instances could duplicate work, and holding large generated artifacts in app
memory repeats the current pressure point.

### Postgres queue plus dedicated worker or object storage

Technically scalable, but not selected for the current single-server service.
It adds schema, worker, storage, deployment, and operational complexity before
the current workload needs multi-host coordination. It remains the migration
path if generation is later scaled horizontally or artifacts move off-host.

### Increasing the 95-second timeout

Rejected as the primary solution. It only moves the failure boundary, keeps
expensive work coupled to a client connection, does not deduplicate users, and
does not solve full-memory browser downloads. The edge timeout is instead
limited to time-to-headers while generation becomes asynchronous.
