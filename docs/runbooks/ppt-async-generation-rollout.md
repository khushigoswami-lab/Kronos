# PPT asynchronous generation rollout and edge runbook

This runbook is for an approved production change window only. It documents
the repository contract; it neither verifies nor changes production. Keep the
application/container rollout and the Cloudflare Worker change behind separate
approvals. Do not delete `ppt_data`, `ppt_downloads`, or user-upload volumes in
either direction.

## Approval gates and change record

Obtain and record these separate approvals before acting:

1. **Application/PPT-service rollout:** approved image tag, window, rollback
   tag, acceptance test chapter/session, and permission to update containers.
2. **Cloudflare Worker edit:** approval to edit the dashboard-managed
   `kronos-maintenance-worker`, including the captured rollback version. This
   does not follow automatically from container approval.
3. **Acceptance traffic:** approval for the selected real or test meeting,
   the authenticated test session, and a 10 MiB range transfer.

The change record must contain the git commit/image tags, UTC timestamps,
operator, Docker/Cloudflare identities, pre/post health JSON, job IDs,
download headers, elapsed times, logs, and the rollback outcome if used. Never
put session cookies or source containing secrets into the record.

## Preflight: container contract and evidence

Before deployment, read and save evidence for all of the following:

- Confirm the production host, compose project, current image tag, and exactly
  one running `ppt-service` container. This implementation permits one
  PPT-service instance only; do not use a scale-to-two swap for it.
- Confirm named volumes `ppt_data` and `ppt_downloads` are present and will be
  preserved. The durable paths are `/app/data/ppt-jobs`, `/app/data/ppt-work`,
  and `/app/static/downloads`.
- Record `docker compose ps`, current container image IDs, `df -B1` for the
  filesystem backing `ppt_downloads`, and `GET http://localhost:5051/health`
  from inside the PPT-service network/host. Record `pptJobs.workerAlive`,
  `runningJob`, `queueDepth`, `readyArtifacts`, `readyBytes`, `freeDiskBytes`,
  `lastCleanupAt`, and `cleanupHealthy`.
- Confirm the service environment has the job roots, attachment-root allowlist,
  queue limit `3`, retention `86400`, max ready `10`, max bytes `5368709120`,
  minimum free bytes `16106127360`, and cleanup interval `3600`.
- Confirm a selected authenticated acceptance session can submit and poll a
  job. Before any Worker deployment, prove the submit and status endpoints
  return response headers promptly. Record the HTTP status and elapsed time;
  they should be `202` and `200`/terminal state respectively, not a body
  download.

The repository's existing generic deployment script currently performs an app
scale swap followed by a PPT-service scale swap. That sequence conflicts with
this single-instance queue contract and with service-before-UI compatibility.
Do not run it unchanged for this release. An approved deployment procedure
must use the following order and preserve the volumes.

## Approved application/container rollout order

1. Build, test, review, and make the approved images available; record their
   immutable tag. No database migration is expected for this feature.
2. Quiesce PPT admission before touching `ppt-service`. Use the approved
   traffic control to prevent new generation submissions; this feature has no
   service pause endpoint. Record each current job ID, state, phase, and queue
   position. Prefer to let the sole `RUNNING` job finish and drain the queue.
   If the window cannot wait, the recorded `QUEUED` jobs remain durable and a
   `RUNNING` job is recovered once at startup; record that controlled recovery
   decision. A brief PPT-admission outage is expected during this handoff.
3. Stop the old `ppt-service` process/container **before** starting the new
   one, retaining `ppt_data` and `ppt_downloads`. Verify the old container has
   exited and no PPT job worker remains before continuing; do not use a scale
   swap and do not start a second manager against the same volumes.
4. Start exactly one new `ppt-service` container using the approved tag and
   preserved volumes. Inspect `/health` and logs after its startup recovery.
   Do not continue if
   `workerAlive` is false, `cleanupHealthy` is false, or storage is below the
   configured free-space floor. Confirm any existing ready ZIP still has the
   recorded metadata before switching the UI.
5. Reopen PPT admission only after the new service is healthy and recovery
   evidence has been recorded. Deploy the new Next.js `app` container(s) only
   after the compatible PPT
   service is healthy. The new UI submits/polls jobs, so it must never be
   exposed ahead of the job API. Keep the existing application available until
   its replacement passes `/api/health`.
6. Restart the unrelated `bni-worker` only if the approved deploy mechanism
   requires its matching image; it is not part of PPT queue acceptance.
7. Recheck the public app health and run the acceptance sequence below.

If the approved deployment automation cannot enforce that order and the
one-instance constraint, stop and obtain an approved automation change; do not
work around it by running a mixed or doubled service topology.

## Application acceptance and observability

Using the approved authenticated test session, capture the response headers
and body metadata for the following:

1. Submit a no-attachment deck. It must return `202`, a job ID and public
   status/download URLs. Poll until `READY`; the ZIP must contain only
   `main.pptx` and use store mode. Keep the job ID and `slideKeys` evidence.
2. Submit a deck with approved external PPT attachments. Its ZIP must contain
   `main.pptx` and exactly the expected `presentations/<slide-key>.pptx`
   members; verify the relative links after extraction.
3. Submit the same effective event twice concurrently. Record a single job ID
   and deduplication evidence. Submit two distinct events and record FIFO
   queueing with never more than one `RUNNING` job.
4. Download a ready ZIP normally and with a valid `Range`/`If-Range`. Record
   `Content-Type: application/zip`, `.zip` content disposition, exact
   `Content-Length`, strong `ETag`, `Accept-Ranges: bytes`, `206`, and
   `Content-Range`. An invalid range must produce `416` with
   `Content-Range: bytes */<size>`.
5. Observe `/health` before, during, and after tests. Record queue depth,
   worker/running state, ready count/bytes, free disk bytes, and cleanup
   health. Preserve corresponding structured logs: submission, deduplication,
   render, package, ready/failure, download range, cleanup, and recovery.
6. Confirm retention safeguards without deleting unrelated data: 24-hour age,
   10 ready artifacts, 5 GiB ready bytes, and 15 GiB free-space floor. If
   managed artifacts cannot create the free-space floor, admission must fail
   with `507` rather than deleting uploads.

## Cloudflare Worker evidence and exact edit

This Worker is dashboard-only. In Cloudflare Dashboard open **Workers & Pages**
then **`kronos-maintenance-worker`**. Before editing, capture the complete
currently deployed source and version/deployment ID into the approved change
record, and confirm its route includes `kronos.letsdoitsmartly.com/*`.

Retained Claude history records a prior `15e3` to `95e3` change. That is
historical evidence only; it is not confirmation of today’s deployed Worker
source, route, or deployment version.

Find the existing origin `fetch` that currently applies this expression. The
following is the **code to remove from that fetch**, not a statement about the
currently deployed source:

```javascript
AbortSignal.timeout(95e3)
```

Integrate the following exact transformation around that existing origin fetch:

```javascript
const controller = new AbortController();
const headerTimer = setTimeout(
  () => controller.abort("origin response headers timeout"),
  95_000,
);

let originResponse;
try {
  originResponse = await fetch(request, { signal: controller.signal });
} finally {
  clearTimeout(headerTimer);
}

return originResponse;
```

Do not change the Worker's maintenance HTML/JSON, routing, 5xx masking,
headers, or cache behavior. The `finally` is essential: `fetch()` resolves
when origin response headers arrive, so it clears the timer before the returned
response body continues streaming. Review the diff against the captured source
to prove the fetch signal is the only behavioral edit.

Deploy the Worker only under its separate approval. Record the new
version/deployment ID and route attachment immediately after publication.

## Edge acceptance: greater than 95 seconds and Range

Use a ready job created in the approved acceptance window. First inspect it
with an authenticated GET (without `--output`) and record its strong `ETag`,
`Accept-Ranges`, and total size. Then run the following from a controlled test
machine. A 10 MiB transfer at 100 KiB/s should take more than 95 seconds.

```powershell
if (-not $env:KRONOS_SESSION_COOKIE) { throw 'Set KRONOS_SESSION_COOKIE from an approved logged-in test session' }
if (-not $env:KRONOS_READY_JOB_ID) { throw 'Set KRONOS_READY_JOB_ID to the approved acceptance job' }
curl.exe --fail-with-body --location `
  --header "Cookie: $env:KRONOS_SESSION_COOKIE" `
  --header "Range: bytes=0-10485759" `
  --limit-rate 100K `
  --output NUL `
  "https://kronos.letsdoitsmartly.com/api/ppt/jobs/$env:KRONOS_READY_JOB_ID/download"
```

Record elapsed time, HTTP `206`, `Content-Range`, `Content-Length: 10485760`,
and the matching ETag from the separate GET inspection. Also record the
dashboard deployment ID and relevant Worker/origin logs. A successful short
request is insufficient: the throttled transfer must complete beyond 95
seconds. If it fails, restore the captured Worker version before investigating
the cause.

## Rollback

### Worker rollback

If edge preflight, edit review, or post-deploy acceptance fails, restore the
captured prior Worker source/version first, verify the route attachment, and
record the resulting deployment ID. Do not keep experimenting on the live
Worker after a failed greater-than-95-second test.

### Container rollback

Use the approved prior image tag and the repository rollback mechanism only
after recording the failure and preserving durable volumes. Roll back the app
first if the new UI is faulty; its zero-downtime swap must not start or scale a
second PPT-service. The job-capable PPT service may remain in place to preserve
durable job records and ready artifacts.

For a PPT-service rollback, use the same quiesced handoff as forward rollout:
prevent new admissions, record active/queued job state, stop the current
PPT-service, verify no worker/container remains, then start exactly one
previous compatible service against the preserved volumes. Never overlap old
and rollback PPT workers. Use only an image known to be compatible with the
retained job metadata and the app path that remains exposed. Do not delete or
reinterpret job metadata as meeting configuration, and do not delete ZIPs or
uploads as a rollback step.

After either rollback, re-run health inspection, public app health, and the
minimal authenticated status/download check. Record whether affected jobs are
ready, queued/recovered, failed, or expired before closing the change.
