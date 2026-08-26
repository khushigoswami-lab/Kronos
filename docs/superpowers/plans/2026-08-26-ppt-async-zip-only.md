# Asynchronous PPT Generation and ZIP-Only Downloads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace long-lived PPT generation responses with a durable, single-worker job flow that deduplicates concurrent requests and always serves a resumable ZIP containing `main.pptx`.

**Architecture:** Next.js authenticates the caller, builds an immutable render snapshot, fingerprints it, and submits it to the existing Python PPT service. The PPT service persists jobs in `ppt_data`, renders one at a time, atomically publishes one store-mode ZIP in `ppt_downloads`, and streams complete or ranged downloads through authenticated Next.js proxy routes. Both Slide Manager and the deprecated PPT Builder submit/poll jobs and start normal browser downloads without materializing the artifact in JavaScript memory.

**Tech Stack:** Next.js 15 App Router, TypeScript 5, React 19, NextAuth 5, Vitest/Testing Library, Python 3, Flask/Waitress, Python standard-library `threading`, `queue`, `zipfile`, `hashlib`, and `shutil`.

**Spec:** `docs/plans/2026-08-26-ppt-async-generation-and-zip-only-design.md`

## Global Constraints

- Start from production `main` commit `51b140d57312e6dca788701032a0730a1f42cdd7` on branch `feat/ppt-async-zip-only` in `.worktrees/ppt-async-zip-only`.
- Keep exactly one PPT generation `RUNNING`; default to at most three distinct `QUEUED` jobs.
- Deduplicate `QUEUED`, `RUNNING`, and unexpired `READY` jobs by a deterministic SHA-256 fingerprint scoped to chapter ID and generation-contract version.
- Every successful user download is `application/zip`, with `main.pptx` at archive root and `presentations/<slide-key>.pptx` only for attached external decks.
- Create archives with `ZIP_STORED`; publish only after `ZipFile.testzip()`, member-name verification, non-empty `main.pptx`, SHA-256 ETag calculation, and atomic rename.
- Never call `arrayBuffer()`, `Buffer.from()` on an artifact, `Response.blob()`, or `URL.createObjectURL()` in the new download paths.
- Downloads expose exact `Content-Length`, strong `ETag`, `Accept-Ranges: bytes`, `If-Range`, `206`, and `416` behavior.
- Persist job metadata/snapshots under `ppt_data:/app/data/ppt-jobs`; persist final ZIPs under `ppt_downloads:/app/static/downloads`.
- Enforce 24-hour ready-artifact age, 10 ready artifacts, 5 GiB total ready ZIP bytes, and 15 GiB minimum filesystem free space.
- Preserve existing `slide_keys` output and `Chapter.lastDeckNumbering` behavior.
- Do not add Redis, RabbitMQ, object storage, a database migration, a new container, or a non-standard Python dependency.
- Do not deploy the Cloudflare Worker or production containers without a separate production approval gate.

## File Structure

### Python PPT service

- Create `ppt-service/full_generation.py`: extract the render core from `/generate-full` into a callable function.
- Create `ppt-service/ppt_jobs/models.py`: state enum, request/record dataclasses, JSON validation and serialization.
- Create `ppt-service/ppt_jobs/store.py`: atomic state/snapshot persistence, fingerprint lookup, startup scan, and recovery bookkeeping.
- Create `ppt-service/ppt_jobs/bundle.py`: safe attachment validation, `ZIP_STORED` creation, integrity verification, ETag calculation, and atomic publication.
- Create `ppt-service/ppt_jobs/retention.py`: age/count/bytes/free-space eviction policy.
- Create `ppt-service/ppt_jobs/manager.py`: deduplicating FIFO admission, one worker thread, retry-once restart recovery, active-download tracking, and hourly cleanup.
- Create `ppt-service/ppt_jobs/routes.py`: Flask blueprint for submit, status, ranged download, and health details.
- Create `ppt-service/ppt_jobs/__init__.py`: package exports only.
- Modify `ppt-service/app.py`: use the extracted renderer, register/start/stop the job manager, preserve compatibility endpoints, and extend `/health`.
- Create focused tests in `ppt-service/tests/test_full_generation.py`, `test_ppt_job_store.py`, `test_ppt_job_bundle.py`, `test_ppt_job_retention.py`, `test_ppt_job_manager.py`, and `test_ppt_job_routes.py`.

### Next.js server

- Create `src/lib/ppt/jobs/types.ts`: shared request/status types and runtime parsers.
- Create `src/lib/ppt/jobs/fingerprint.ts`: canonical JSON, external-attachment stat validation, and SHA-256 fingerprinting.
- Create `src/lib/ppt/jobs/client.ts`: typed internal PPT-service submit/status/download client.
- Create `src/lib/ppt/jobs/authorization.ts`: explicit session/chapter authorization for every job operation.
- Create `src/lib/ppt/jobs/numbering.ts`: idempotent, monotonic `lastDeckNumbering` update from ready jobs.
- Create `src/app/api/ppt/jobs/[jobId]/route.ts`: authenticated status proxy.
- Create `src/app/api/ppt/jobs/[jobId]/download/route.ts`: authenticated zero-copy streaming/range proxy.
- Modify `src/app/api/ppt/auto-generate/route.ts`: retain snapshot construction but submit a job and return `202`.
- Modify `src/app/api/ppt/generate-bundle/route.ts`: submit the manual builder payload to the same job system.
- Modify `src/lib/ppt/bundle.ts`: retain payload/path helpers, replace the plain-PPTX/archiver response helper with attachment metadata collection.
- Remove `archiver` and `@types/archiver` from `package.json` and `package-lock.json` after no callers remain.
- Add focused Vitest files next to the new libraries and routes; update the existing PPT route tests.

### Browser clients

- Create `src/hooks/usePptGenerationJob.ts`: generic submit/poll/resume/direct-download state machine.
- Modify `src/hooks/usePptAutoGenerate.ts`: thin Slide Manager adapter that formats meeting date and passes chapter ID.
- Modify `src/components/ppt/GenerateDeckPanel.tsx`: queue/render/package states and persistent **Download ZIP** link.
- Modify `src/app/(dashboard)/ppt-builder/page.tsx`: use the same generic job hook and remove binary-to-Blob code.
- Update `src/hooks/usePptAutoGenerate.test.ts`, `src/components/ppt/GenerateDeckPanel.test.tsx`, and add `src/hooks/usePptGenerationJob.test.ts`.

### Configuration and operations

- Modify `.env.example`, `docker-compose.yml`, and `docker-compose.prod.yml`: explicit queue and retention values.
- Create `docs/runbooks/ppt-async-generation-rollout.md`: preflight, deployment, Worker edit, acceptance, rollback, and evidence capture.
- Update `docs/architecture/ppt-service.md`: durable job and ZIP contracts.

---

### Task 1: Extract the existing full-deck renderer without behavior change

**Files:**
- Create: `ppt-service/full_generation.py`
- Modify: `ppt-service/app.py:821-1068`
- Test: `ppt-service/tests/test_full_generation.py`

**Interfaces:**
- Consumes: the current `/generate-full` JSON payload and `build_full_presentation` behavior.
- Produces: `GenerationResult(slides_count: int, slide_keys: list[str | None])`, `build_slides_config(payload: Mapping[str, Any]) -> list[dict[str, Any]]`, and `generate_full_deck(payload: Mapping[str, Any], output_path: str) -> GenerationResult`.

- [ ] **Step 1: Write the failing renderer-extraction characterization tests**

```python
from full_generation import GenerationResult, generate_full_deck


def test_generate_full_deck_returns_rendered_count_and_normalized_origin_keys(
    tmp_path, monkeypatch
):
    class FakePresentation:
        slides = [object(), object(), object()]
        _origin_keys = ["slide_a", "slide_b__2", None]

    monkeypatch.setattr(
        "full_generation.build_full_presentation",
        lambda slides, output_path: FakePresentation(),
    )
    result = generate_full_deck(
        {
            "slides": {"slide_a": {}, "slide_b": {}},
            "enabled": {"slide_a": True, "slide_b": True},
            "slide_order": ["slide_a", "slide_b"],
            "custom_slide_defs": [],
        },
        str(tmp_path / "deck.pptx"),
    )
    assert result == GenerationResult(
        slides_count=3,
        slide_keys=["slide_a", "slide_b", None],
    )


def test_generate_full_deck_rejects_payload_with_no_renderable_slides(tmp_path):
    with pytest.raises(ValueError, match="No slides to generate"):
        generate_full_deck(
            {"slides": {}, "enabled": {}, "slide_order": [], "custom_slide_defs": []},
            str(tmp_path / "deck.pptx"),
        )
```

- [ ] **Step 2: Run the focused test and verify the missing module failure**

Run: `python -m pytest ppt-service/tests/test_full_generation.py -v`

Expected: FAIL during collection with `ModuleNotFoundError: No module named 'full_generation'`.

- [ ] **Step 3: Extract the render core and make output naming a caller concern**

```python
@dataclass(frozen=True)
class GenerationResult:
    slides_count: int
    slide_keys: list[str | None]


def generate_full_deck(payload: Mapping[str, Any], output_path: str) -> GenerationResult:
    slides_config = build_slides_config(payload)
    if not slides_config:
        raise ValueError("No slides to generate")
    prs = build_full_presentation(slides_config, output_path)
    slide_keys = [
        key.split("__", 1)[0] if isinstance(key, str) and "__" in key else key
        for key in list(getattr(prs, "_origin_keys", []))
    ]
    return GenerationResult(len(prs.slides), slide_keys)
```

Move the existing slide-order, enabled, custom-definition, interleave, and template-building logic verbatim into focused helpers in `full_generation.py`; do not change branching or fallback semantics. Keep `/generate-full` as a compatibility wrapper that selects a UUID filename, calls `generate_full_deck`, and returns the same `url`, `filename`, `slides_count`, and `slide_keys` JSON.

- [ ] **Step 4: Run the focused and current Python regression tests**

Run: `python -m pytest ppt-service/tests/test_full_generation.py ppt-service/tests/test_should_render_slide.py ppt-service/tests/test_template_keyerror_tolerance.py -v`

Expected: PASS with zero failures.

- [ ] **Step 5: Commit the extraction**

```bash
git add ppt-service/full_generation.py ppt-service/app.py ppt-service/tests/test_full_generation.py
git commit -m "refactor: extract full PPT generation service"
```

### Task 2: Add durable job models and atomic storage

**Files:**
- Create: `ppt-service/ppt_jobs/__init__.py`
- Create: `ppt-service/ppt_jobs/models.py`
- Create: `ppt-service/ppt_jobs/store.py`
- Test: `ppt-service/tests/test_ppt_job_store.py`

**Interfaces:**
- Consumes: job root path and JSON-compatible render payload.
- Produces: `JobStatus`, `ExternalAttachment`, `JobRequest`, `JobRecord`, and `JobStore.create_or_get()`, `load()`, `save()`, `list_records()`, `find_reusable_by_fingerprint()`.

- [ ] **Step 1: Write failing atomic persistence and deduplication tests**

```python
def request(fingerprint="a" * 64):
    return JobRequest(
        fingerprint=fingerprint,
        chapter_id="chapter-1",
        download_filename="meeting.zip",
        payload={"slides": {}, "enabled": {}},
        attachments=[],
        contract_version=1,
    )


def test_create_or_get_reuses_unexpired_ready_job(tmp_path):
    store = JobStore(tmp_path)
    first, deduplicated = store.create_or_get(request())
    first.status = JobStatus.READY
    first.expires_at = utc_now() + timedelta(hours=1)
    store.save(first)
    second, deduplicated = store.create_or_get(request())
    assert deduplicated is True
    assert second.job_id == first.job_id


def test_save_uses_replace_and_never_leaves_partial_json(tmp_path, monkeypatch):
    store = JobStore(tmp_path)
    record, _ = store.create_or_get(request())
    replace = Mock(wraps=os.replace)
    monkeypatch.setattr(os, "replace", replace)
    store.save(record)
    assert replace.call_count == 1
    assert not list(tmp_path.rglob("*.tmp"))
    assert store.load(record.job_id).fingerprint == "a" * 64
```

- [ ] **Step 2: Run the focused test and verify import failure**

Run: `python -m pytest ppt-service/tests/test_ppt_job_store.py -v`

Expected: FAIL because `ppt_jobs.models` and `ppt_jobs.store` do not exist.

- [ ] **Step 3: Implement validated dataclasses and JSON schema**

```python
class JobStatus(str, Enum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    READY = "READY"
    FAILED = "FAILED"
    EXPIRED = "EXPIRED"


@dataclass(frozen=True)
class ExternalAttachment:
    member_name: str
    source_path: str
    size: int
    mtime_ns: int


@dataclass(frozen=True)
class JobRequest:
    fingerprint: str
    chapter_id: str
    download_filename: str
    payload: dict[str, Any]
    attachments: list[ExternalAttachment]
    contract_version: int = 1


@dataclass
class JobRecord:
    job_id: str
    fingerprint: str
    chapter_id: str
    download_filename: str
    status: JobStatus
    phase: str
    created_at: datetime
    attempt: int = 0
    started_at: datetime | None = None
    completed_at: datetime | None = None
    expires_at: datetime | None = None
    slides_count: int | None = None
    slide_keys: list[str | None] = field(default_factory=list)
    artifact_path: str | None = None
    artifact_size: int | None = None
    etag: str | None = None
    error_code: str | None = None
    error_message: str | None = None
    diagnostic_id: str | None = None
```

Reject unknown status values, non-64-character lowercase hex fingerprints, non-ZIP download names, absolute/unsafe archive member names, negative sizes, and malformed timestamps while loading.

- [ ] **Step 4: Implement atomic store operations under one re-entrant lock**

```python
def _atomic_json_write(path: Path, value: dict[str, Any]) -> None:
    temp = path.with_suffix(path.suffix + ".tmp")
    with temp.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(value, handle, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(temp, path)
    if os.name != "nt":
        directory_fd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
```

`create_or_get()` creates `<root>/<uuid>/request.json` and `job.json` atomically. It reuses only `QUEUED`, `RUNNING`, or unexpired `READY`; `FAILED` and `EXPIRED` never deduplicate. All public operations hold the same `threading.RLock` so simultaneous submissions cannot create two records for one fingerprint.

- [ ] **Step 5: Add corrupt-record and expiration tests, then run the store suite**

Run: `python -m pytest ppt-service/tests/test_ppt_job_store.py -v`

Expected: PASS, including corrupt JSON isolation, expired-ready non-reuse, and simultaneous same-fingerprint creation returning one UUID.

- [ ] **Step 6: Commit durable job storage**

```bash
git add ppt-service/ppt_jobs ppt-service/tests/test_ppt_job_store.py
git commit -m "feat: persist PPT generation jobs atomically"
```

### Task 3: Build and retain verified ZIP artifacts

**Files:**
- Create: `ppt-service/ppt_jobs/bundle.py`
- Create: `ppt-service/ppt_jobs/retention.py`
- Test: `ppt-service/tests/test_ppt_job_bundle.py`
- Test: `ppt-service/tests/test_ppt_job_retention.py`

**Interfaces:**
- Consumes: intermediate PPTX, validated `ExternalAttachment` list, download directory, and protected active job IDs.
- Produces: `PublishedArtifact(path: Path, size: int, etag: str)` and `RetentionResult(expired_job_ids: list[str], deleted_bytes: int)`.

- [ ] **Step 1: Write failing ZIP-only packaging tests**

```python
def test_publish_without_attachments_stores_only_main_pptx(tmp_path):
    source = tmp_path / "source.pptx"
    source.write_bytes(b"pptx-bytes")
    artifact = publish_bundle("job-1", source, [], tmp_path / "downloads")
    with ZipFile(artifact.path) as archive:
        assert archive.namelist() == ["main.pptx"]
        assert archive.getinfo("main.pptx").compress_type == ZIP_STORED
        assert archive.testzip() is None
    assert artifact.size == artifact.path.stat().st_size
    assert artifact.etag == hashlib.sha256(artifact.path.read_bytes()).hexdigest()


def test_publish_with_attachment_preserves_relative_member_name(tmp_path):
    main = tmp_path / "main.pptx"
    main.write_bytes(b"main")
    attachment = tmp_path / "guest.pptx"
    attachment.write_bytes(b"guest")
    artifact = publish_bundle(
        "job-2",
        main,
        [ExternalAttachment("presentations/slide_12.pptx", str(attachment), 5, attachment.stat().st_mtime_ns)],
        tmp_path / "downloads",
    )
    with ZipFile(artifact.path) as archive:
        assert archive.namelist() == ["main.pptx", "presentations/slide_12.pptx"]
```

- [ ] **Step 2: Run the bundle tests and verify missing-module failure**

Run: `python -m pytest ppt-service/tests/test_ppt_job_bundle.py -v`

Expected: FAIL because `ppt_jobs.bundle` does not exist.

- [ ] **Step 3: Implement safe store-mode, integrity-checked atomic publication**

```python
def publish_bundle(job_id, main_pptx, attachments, downloads_dir):
    temp_path = downloads_dir / f"{job_id}.zip.tmp"
    final_path = downloads_dir / f"{job_id}.zip"
    with ZipFile(temp_path, "w", compression=ZIP_STORED, allowZip64=True) as archive:
        archive.write(main_pptx, "main.pptx")
        for attachment in attachments:
            validate_attachment(attachment)
            archive.write(attachment.source_path, attachment.member_name)
    with ZipFile(temp_path, "r") as archive:
        assert archive.testzip() is None
        verify_expected_members(archive, attachments)
        assert archive.getinfo("main.pptx").file_size > 0
    etag = sha256_file(temp_path)
    size = temp_path.stat().st_size
    os.replace(temp_path, final_path)
    return PublishedArtifact(final_path, size, etag)
```

Validate that every attachment still matches submitted size and `mtime_ns`, lives under an allowed mounted root, ends in `.pptx`, and has a unique member matching `^presentations/[A-Za-z0-9_-]+\.pptx$`. Delete the intermediate PPTX only in the manager after this function returns successfully.

- [ ] **Step 4: Add corruption, missing attachment, changed attachment, duplicate member, and path traversal tests**

Run: `python -m pytest ppt-service/tests/test_ppt_job_bundle.py -v`

Expected: PASS and no `.zip.tmp` or final `.zip` after any failure case.

- [ ] **Step 5: Write failing retention-policy tests with injected disk usage and clock**

```python
def make_ready_record(tmp_path, job_id, size, age_hours):
    artifact = tmp_path / f"{job_id}.zip"
    artifact.write_bytes(b"x" * size)
    return JobRecord(
        job_id=job_id,
        fingerprint=(job_id[-1] * 64),
        chapter_id="chapter-1",
        download_filename=f"{job_id}.zip",
        status=JobStatus.READY,
        phase="ready",
        created_at=fixed_now - timedelta(hours=age_hours),
        completed_at=fixed_now - timedelta(hours=age_hours),
        expires_at=fixed_now + timedelta(hours=1),
        artifact_path=str(artifact),
        artifact_size=size,
        etag="e" * 64,
    )


def test_cleanup_enforces_age_then_count_bytes_and_free_space(tmp_path):
    records = [
        make_ready_record(tmp_path, "job-a", 100, 25),
        make_ready_record(tmp_path, "job-b", 200, 2),
        make_ready_record(tmp_path, "job-c", 300, 1),
    ]
    result = enforce_retention(
        records,
        protected_job_ids=set(),
        now=fixed_now,
        max_age_seconds=86400,
        max_ready=1,
        max_bytes=350,
        min_free_bytes=1000,
        disk_usage=lambda _: usage(total=5000, used=4300, free=700),
    )
    assert result.expired_job_ids == [records[0].job_id, records[1].job_id]
    assert Path(records[2].artifact_path).exists()


def test_cleanup_never_deletes_active_download(tmp_path):
    record = make_ready_record(tmp_path, "job-a", 100, 25)
    result = enforce_retention([record], {record.job_id}, now=fixed_now)
    assert result.expired_job_ids == []
    assert record.artifact_path.exists()
```

- [ ] **Step 6: Implement oldest-first retention and hard single-artifact rejection**

```python
@dataclass(frozen=True)
class RetentionResult:
    expired_job_ids: list[str]
    deleted_bytes: int
    storage_available: bool
```

Apply limits in this order: expire older than 24 hours; then evict oldest unprotected `READY` records until ready count is at most 10, total bytes at most 5 GiB, and free space is at least 15 GiB. If managed deletions cannot restore free space, return `storage_available=False`; never delete paths outside the downloads directory.

- [ ] **Step 7: Run both focused suites and commit**

Run: `python -m pytest ppt-service/tests/test_ppt_job_bundle.py ppt-service/tests/test_ppt_job_retention.py -v`

Expected: PASS with zero failures.

```bash
git add ppt-service/ppt_jobs/bundle.py ppt-service/ppt_jobs/retention.py ppt-service/tests/test_ppt_job_bundle.py ppt-service/tests/test_ppt_job_retention.py
git commit -m "feat: publish and retain verified PPT ZIP artifacts"
```

### Task 4: Implement one-worker queue, deduplication, recovery, and cleanup scheduling

**Files:**
- Create: `ppt-service/ppt_jobs/manager.py`
- Test: `ppt-service/tests/test_ppt_job_manager.py`

**Interfaces:**
- Consumes: `JobStore`, `generate_full_deck`, `publish_bundle`, retention policy, and configuration values.
- Produces: `PptJobManager.start()`, `stop()`, `submit()`, `get()`, `acquire_download()`, `release_download()`, `health()`.

- [ ] **Step 1: Write failing concurrency and deduplication tests**

```python
def test_identical_concurrent_submissions_render_once(manager, render_spy):
    with ThreadPoolExecutor(max_workers=5) as pool:
        submissions = list(pool.map(lambda _: manager.submit(make_request("a" * 64)), range(5)))
    assert len({item.record.job_id for item in submissions}) == 1
    assert sum(item.deduplicated for item in submissions) == 4
    wait_until_ready(manager, submissions[0].record.job_id)
    assert render_spy.call_count == 1


def test_distinct_jobs_never_overlap(manager, render_probe):
    ids = [manager.submit(make_request(char * 64)).record.job_id for char in "abc"]
    wait_until_all_terminal(manager, ids)
    assert render_probe.maximum_simultaneous == 1
    assert render_probe.started_job_ids == ids
```

- [ ] **Step 2: Run the manager tests and verify missing-class failure**

Run: `python -m pytest ppt-service/tests/test_ppt_job_manager.py -v`

Expected: FAIL because `PptJobManager` does not exist.

- [ ] **Step 3: Implement atomic admission and the single daemon worker**

```python
@dataclass(frozen=True)
class Submission:
    record: JobRecord
    deduplicated: bool


class QueueFull(RuntimeError):
    def __init__(self, retry_after_seconds: int):
        super().__init__("PPT generation queue is full")
        self.retry_after_seconds = retry_after_seconds


class StoragePressure(RuntimeError):
    pass


class PptJobManager:
    def submit(self, request: JobRequest) -> Submission:
        with self._admission_lock:
            reusable = self.store.find_reusable_by_fingerprint(request.fingerprint)
            if reusable:
                return Submission(reusable, deduplicated=True)
            self.run_cleanup(force=True)
            if self._queued_distinct_count() >= self.queue_limit:
                raise QueueFull(retry_after_seconds=5)
            if not self._storage_available:
                raise StoragePressure()
            record, _ = self.store.create_or_get(request)
            self._queue.put(record.job_id)
            return Submission(record, deduplicated=False)

    def _worker_loop(self):
        while not self._stop.is_set():
            try:
                job_id = self._queue.get(timeout=1)
            except queue.Empty:
                self.run_cleanup(force=False)
                continue
            self._run_job(job_id)
```

`_run_job()` sets `RUNNING` and `phase="rendering"`, increments `attempt`, calls `generate_full_deck`, sets `phase="packaging"`, calls `publish_bundle`, persists artifact metadata and render `slide_keys`, then sets `READY` and a 24-hour expiry. It removes the intermediate PPTX only after successful publication. Failures persist a stable code, sanitized message, and random diagnostic UUID while logging the full exception.

- [ ] **Step 4: Implement startup recovery and active-download protection**

At `start()`, remove `*.tmp`, validate every `READY` artifact, enqueue persisted `QUEUED` jobs by `created_at`, and change interrupted `RUNNING` jobs to `QUEUED` only when `attempt < 2`; otherwise mark them `FAILED` with `INTERRUPTED_TWICE`. Track active downloads in a locked `Counter[str]`; retention receives its positive-count keys as protected IDs.

- [ ] **Step 5: Implement hourly cleanup and health snapshot**

```python
def health(self) -> dict[str, object]:
    return {
        "workerAlive": self._worker.is_alive(),
        "runningJob": self._running_job_id is not None,
        "queueDepth": self._queued_distinct_count(),
        "readyArtifacts": self._ready_count,
        "readyBytes": self._ready_bytes,
        "freeDiskBytes": shutil.disk_usage(self.downloads_dir).free,
        "lastCleanupAt": iso(self._last_cleanup_at),
        "cleanupHealthy": self._cleanup_error is None,
    }
```

Run cleanup at startup, immediately before distinct admission, and when 3,600 seconds have elapsed since the previous scheduled run. Deduplicated submission must remain available even when distinct admission is blocked by queue or disk limits.

Emit one-line JSON logs through `log_job_event(event, record, **fields)` with
`jobId`, the first 12 fingerprint characters, state, phase, and no request
payload. Cover `submitted`, `deduplicated`, `queue_rejected`, `render_started`,
`render_finished`, `package_started`, `ready`, `failed`, `recovered`, `expired`,
and `cleanup_finished`; include durations, artifact bytes, or reclaimed bytes
only when applicable.

- [ ] **Step 6: Add restart, queue-full, failed-job, artifact-too-large, and active-download tests**

Run: `python -m pytest ppt-service/tests/test_ppt_job_manager.py -v`

Expected: PASS with deterministic fake clocks and no real sleeps.

- [ ] **Step 7: Commit the manager**

```bash
git add ppt-service/ppt_jobs/manager.py ppt-service/tests/test_ppt_job_manager.py
git commit -m "feat: serialize and recover PPT generation jobs"
```

### Task 5: Expose internal Flask job, Range download, and health APIs

**Files:**
- Create: `ppt-service/ppt_jobs/routes.py`
- Modify: `ppt-service/ppt_jobs/__init__.py`
- Modify: `ppt-service/app.py:25-50,1068-end`
- Modify: `.env.example`
- Modify: `docker-compose.yml`
- Modify: `docker-compose.prod.yml`
- Test: `ppt-service/tests/test_ppt_job_routes.py`

**Interfaces:**
- Consumes: `PptJobManager` and internal JSON job requests.
- Produces: `POST /jobs`, `GET /jobs/<uuid>`, `GET /jobs/<uuid>/download`, and queue detail under `GET /health`.

- [ ] **Step 1: Write failing endpoint contract tests**

```python
def test_submit_returns_202_and_deduplication_flag(client, manager):
    first = client.post("/jobs", json=valid_request())
    second = client.post("/jobs", json=valid_request())
    assert first.status_code == 202
    assert second.status_code == 202
    assert second.json["jobId"] == first.json["jobId"]
    assert second.json["deduplicated"] is True


def test_ready_download_supports_range_and_if_range(client, ready_job):
    response = client.get(
        f"/jobs/{ready_job.job_id}/download",
        headers={"Range": "bytes=2-5", "If-Range": f'"{ready_job.etag}"'},
    )
    assert response.status_code == 206
    assert response.headers["Content-Range"] == f"bytes 2-5/{ready_job.artifact_size}"
    assert response.headers["Content-Length"] == "4"
    assert response.headers["Accept-Ranges"] == "bytes"
```

- [ ] **Step 2: Run the route tests and verify 404/missing blueprint failure**

Run: `python -m pytest ppt-service/tests/test_ppt_job_routes.py -v`

Expected: FAIL because `/jobs` is not registered.

- [ ] **Step 3: Implement submit/status response mapping**

Map invalid requests to `400`, full distinct queue to `429` with `Retry-After`, storage pressure to `507`, unknown jobs to `404`, expired jobs to `410`, and not-ready downloads to `409`. Return `202` for both new and deduplicated submissions. Never return snapshot payloads, source paths, tracebacks, or full fingerprints.

```python
def public_job(record, deduplicated=None):
    body = {
        "jobId": record.job_id,
        "status": record.status.value,
        "phase": record.phase,
        "chapterId": record.chapter_id,
        "queuePosition": manager.queue_position(record.job_id),
        "slidesCount": record.slides_count,
        "slideKeys": record.slide_keys,
        "filename": record.download_filename if record.status is JobStatus.READY else None,
        "artifactSize": record.artifact_size,
        "etag": record.etag,
        "createdAt": iso(record.created_at),
        "startedAt": iso(record.started_at),
        "completedAt": iso(record.completed_at),
        "expiresAt": iso(record.expires_at),
        "error": (
            {
                "code": record.error_code,
                "message": record.error_message,
                "diagnosticId": record.diagnostic_id,
            }
            if record.status is JobStatus.FAILED
            else None
        ),
    }
    if deduplicated is not None:
        body["deduplicated"] = deduplicated
    return body
```

- [ ] **Step 4: Implement conditional file serving with active-download lifecycle**

```python
manager.acquire_download(job_id)
response = send_file(
    record.artifact_path,
    mimetype="application/zip",
    as_attachment=True,
    download_name=record.download_filename,
    conditional=True,
    etag=record.etag,
    max_age=0,
)
response.headers["Accept-Ranges"] = "bytes"
response.headers["Cache-Control"] = "private, no-store"
response.call_on_close(lambda: manager.release_download(job_id))
return response
```

Let Werkzeug handle complete, open-ended, suffix, unsatisfiable, and `If-Range` requests; assert its actual `200`/`206`/`416` headers in tests. Release the download counter on exceptions before a response is returned.
Log `download_started` with job ID, selected byte range, and active-download
count. Log `download_finished` from `call_on_close` with duration and response
status; do not log cookies, authorization headers, source paths, or filenames.

- [ ] **Step 5: Register one manager and explicit production configuration**

```yaml
environment:
  - PPT_JOB_QUEUE_LIMIT=3
  - PPT_JOB_RETENTION_SECONDS=86400
  - PPT_JOB_MAX_READY=10
  - PPT_JOB_MAX_BYTES=5368709120
  - PPT_JOB_MIN_FREE_BYTES=16106127360
  - PPT_JOB_CLEANUP_INTERVAL_SECONDS=3600
```

Construct and start one manager before `waitress.serve()`. Register a shutdown handler that calls `manager.stop(timeout=30)` without deleting queued state or artifacts. Extend `/health` with `pptJobs: manager.health()` while retaining `status: "ok"`.

- [ ] **Step 6: Run focused routes plus all new Python job tests**

Run: `python -m pytest ppt-service/tests/test_full_generation.py ppt-service/tests/test_ppt_job_store.py ppt-service/tests/test_ppt_job_bundle.py ppt-service/tests/test_ppt_job_retention.py ppt-service/tests/test_ppt_job_manager.py ppt-service/tests/test_ppt_job_routes.py -v`

Expected: PASS with zero failures.

- [ ] **Step 7: Commit Flask integration and configuration**

```bash
git add ppt-service/app.py ppt-service/ppt_jobs ppt-service/tests/test_ppt_job_routes.py .env.example docker-compose.yml docker-compose.prod.yml
git commit -m "feat: expose durable PPT job and range APIs"
```

### Task 6: Add typed Next.js job contracts, fingerprinting, and internal client

**Files:**
- Create: `src/lib/ppt/jobs/types.ts`
- Create: `src/lib/ppt/jobs/fingerprint.ts`
- Create: `src/lib/ppt/jobs/client.ts`
- Create: `src/lib/ppt/jobs/__tests__/fingerprint.test.ts`
- Create: `src/lib/ppt/jobs/__tests__/client.test.ts`
- Modify: `src/lib/ppt/bundle.ts`

**Interfaces:**
- Consumes: effective render payload, chapter ID, external source map, and `PPT_SERVICE_URL`.
- Produces: `collectExternalAttachments()`, `createPptJobFingerprint()`, `submitPptJob()`, `getPptJob()`, and `fetchPptJobDownload()`.

- [ ] **Step 1: Write failing canonicalization and attachment identity tests**

```typescript
it("produces one fingerprint for recursively equivalent object order", async () => {
  const left = await createPptJobFingerprint({
    chapterId: "chapter-1",
    payload: { enabled: { b: true, a: false }, slides: { x: { z: 1, y: 2 } } },
    attachments: [],
  });
  const right = await createPptJobFingerprint({
    chapterId: "chapter-1",
    payload: { slides: { x: { y: 2, z: 1 } }, enabled: { a: false, b: true } },
    attachments: [],
  });
  expect(left).toBe(right);
});

it("changes when attachment size or mtimeNs changes", async () => {
  const base = attachment({ size: 100, mtimeNs: "1000" });
  expect(await fingerprint([base])).not.toBe(await fingerprint([attachment({ size: 101, mtimeNs: "1000" })]));
  expect(await fingerprint([base])).not.toBe(await fingerprint([attachment({ size: 100, mtimeNs: "1001" })]));
});
```

- [ ] **Step 2: Run the fingerprint tests and verify import failure**

Run: `npx vitest run src/lib/ppt/jobs/__tests__/fingerprint.test.ts`

Expected: FAIL because the jobs modules do not exist.

- [ ] **Step 3: Define exact shared types and runtime response validation**

```typescript
export type PptJobState = "QUEUED" | "RUNNING" | "READY" | "FAILED" | "EXPIRED";

export interface PptExternalAttachment {
  memberName: `presentations/${string}.pptx`;
  sourcePath: string;
  size: number;
  mtimeNs: string;
}

export interface PptJobStatus {
  jobId: string;
  chapterId: string;
  status: PptJobState;
  phase: string;
  queuePosition: number | null;
  slidesCount: number | null;
  slideKeys: Array<string | null>;
  filename: string | null;
  artifactSize: number | null;
  etag: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiresAt: string | null;
  error: { code: string; message: string; diagnosticId: string } | null;
}

export interface PptJobAdmission extends PptJobStatus {
  deduplicated: boolean;
}

export interface PptJobSubmission extends PptJobAdmission {
  statusUrl: string;
  downloadUrl: string;
}

export function addPublicPptJobUrls<T extends PptJobStatus>(job: T): T & {
  statusUrl: string;
  downloadUrl: string;
} {
  return {
    ...job,
    statusUrl: `/api/ppt/jobs/${job.jobId}`,
    downloadUrl: `/api/ppt/jobs/${job.jobId}/download`,
  };
}
```

Implement strict parser functions that reject missing UUID/status/chapter fields or a ready response lacking filename, artifact size, ETag, and expiry.

- [ ] **Step 4: Replace response bundling with validated attachment collection and hashing**

```typescript
export async function collectExternalAttachments(
  externalMap: Record<string, string>,
): Promise<PptExternalAttachment[]> {
  return Promise.all(Object.entries(externalMap).sort(([a], [b]) => a.localeCompare(b)).map(
    async ([slug, sourcePath]) => {
      if (!/^[A-Za-z0-9_-]+$/.test(slug)) throw new Error(`Unsafe external PPT slide key: ${slug}`);
      const info = await stat(sourcePath, { bigint: true });
      if (!info.isFile()) throw new Error(`External PPT is not a file: ${slug}`);
      return {
        memberName: `presentations/${slug}.pptx` as const,
        sourcePath,
        size: Number(info.size),
        mtimeNs: info.mtimeNs.toString(),
      };
    },
  ));
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Non-finite number in PPT payload");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError("Non-plain object in PPT payload");
    }
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) =>
      `${JSON.stringify(key)}:${canonicalJson(record[key])}`
    ).join(",")}}`;
  }
  throw new TypeError(`Unsupported PPT payload value: ${typeof value}`);
}

export function createPptJobFingerprint(input: FingerprintInput): string {
  return createHash("sha256")
    .update(canonicalJson({ contractVersion: 1, ...input }))
    .digest("hex");
}
```

Use JSON's normal array order and sort object keys recursively. Reject `undefined`, functions, symbols, non-finite numbers, and BigInt in the render payload rather than silently hashing different content.

- [ ] **Step 5: Write and implement internal-client status mapping tests**

```typescript
it("maps queue and storage responses without hiding retry metadata", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ error: "Queue full" }), {
      status: 429,
      headers: { "Retry-After": "5" },
    }),
  ));
  await expect(submitPptJob(validRequest())).rejects.toMatchObject({
    status: 429,
    retryAfter: 5,
  });
});
```

`fetchPptJobDownload(jobId, requestHeaders)` forwards only `Range` and `If-Range`, returns the upstream `Response` without consuming its body, and uses `cache: "no-store"`.

- [ ] **Step 6: Run focused tests and commit**

Run: `npx vitest run src/lib/ppt/jobs/__tests__/fingerprint.test.ts src/lib/ppt/jobs/__tests__/client.test.ts`

Expected: PASS with zero failures.

```bash
git add src/lib/ppt/jobs src/lib/ppt/bundle.ts
git commit -m "feat: add typed PPT job client and fingerprinting"
```

### Task 7: Add authenticated Next.js status and streaming download routes

**Files:**
- Create: `src/lib/ppt/jobs/authorization.ts`
- Create: `src/lib/ppt/jobs/numbering.ts`
- Create: `src/app/api/ppt/jobs/[jobId]/route.ts`
- Create: `src/app/api/ppt/jobs/[jobId]/download/route.ts`
- Create: `src/app/api/ppt/jobs/[jobId]/__tests__/route.test.ts`
- Create: `src/app/api/ppt/jobs/[jobId]/download/__tests__/route.test.ts`
- Create: `src/lib/ppt/jobs/__tests__/numbering.test.ts`

**Interfaces:**
- Consumes: NextAuth session, internal job status, and optional Range/If-Range headers.
- Produces: `authorizePptJob()`, `resolveAuthorizedPptChapter()`, authenticated public status and byte-stream endpoints, plus monotonic numbering cache updates.

- [ ] **Step 1: Write failing authorization tests for unauthenticated and cross-chapter access**

```typescript
it.each(["status", "download"])("rejects unauthenticated %s before internal lookup", async () => {
  mocks.auth.mockResolvedValue(null);
  const response = await callRoute();
  expect(response.status).toBe(401);
  expect(mocks.getPptJob).not.toHaveBeenCalled();
});

it("hides a job from an admin assigned to another chapter", async () => {
  mocks.auth.mockResolvedValue(chapterAdminSession("chapter-2"));
  mocks.getPptJob.mockResolvedValue(readyJob({ chapterId: "chapter-1" }));
  expect((await callRoute()).status).toBe(403);
});
```

- [ ] **Step 2: Run the route tests and verify missing-route failure**

Run: `npx vitest run 'src/app/api/ppt/jobs/[jobId]/__tests__/route.test.ts' 'src/app/api/ppt/jobs/[jobId]/download/__tests__/route.test.ts'`

Expected: FAIL because the routes do not exist.

- [ ] **Step 3: Implement explicit session/chapter authorization**

```typescript
export function authorizePptJob(session: Session | null, chapterId: string) {
  if (!session?.user) return { ok: false as const, status: 401 };
  if (session.user.role === "SUPER_ADMIN") return { ok: true as const };
  if (session.user.chapterId !== chapterId) return { ok: false as const, status: 403 };
  return { ok: true as const };
}

export async function resolveAuthorizedPptChapter(
  session: Session | null,
  requestedChapterId: string | null,
) {
  if (!session?.user) return { ok: false as const, status: 401, error: "Unauthorized" };
  if (session.user.role !== "SUPER_ADMIN") {
    if (!session.user.chapterId) return { ok: false as const, status: 400, error: "No chapter context" };
    if (requestedChapterId && requestedChapterId !== session.user.chapterId) {
      return { ok: false as const, status: 403, error: "Forbidden" };
    }
    return { ok: true as const, chapterId: session.user.chapterId };
  }
  if (requestedChapterId) return { ok: true as const, chapterId: requestedChapterId };
  if (session.user.chapterId) return { ok: true as const, chapterId: session.user.chapterId };
  const chapter = await prisma.chapter.findFirst({ select: { id: true }, orderBy: { createdAt: "asc" } });
  return chapter
    ? { ok: true as const, chapterId: chapter.id }
    : { ok: false as const, status: 400, error: "No chapter context" };
}
```

Authenticate before internal lookup. After lookup, authorize against the returned `chapterId` before exposing state, error, filename, length, or existence details.

- [ ] **Step 4: Implement status proxy and monotonic numbering cache**

```typescript
if (job.status === "READY" && job.slideKeys.length > 0 && job.completedAt) {
  await cacheDeckNumberingIfNewer({
    chapterId: job.chapterId,
    jobId: job.jobId,
    slideKeys: job.slideKeys,
    slidesCount: job.slidesCount ?? job.slideKeys.length,
    generatedAt: job.completedAt,
  }).catch((error) => console.error("[ppt-job] numbering cache failed", error));
}
return NextResponse.json(addPublicPptJobUrls(job), {
  status: job.status === "EXPIRED" ? 410 : 200,
  headers: { "Cache-Control": "no-store" },
});
```

`cacheDeckNumberingIfNewer()` reads the existing JSON, compares valid `generatedAt` timestamps, and skips an older/equal different job so delayed polling cannot overwrite newer numbering. Persist `{jobId, slideKeys, slidesCount, generatedAt}`.

- [ ] **Step 5: Implement zero-copy streaming proxy with header allowlists**

```typescript
const upstream = await fetchPptJobDownload(jobId, {
  range: request.headers.get("range"),
  ifRange: request.headers.get("if-range"),
});
const headers = copyHeaders(upstream.headers, [
  "content-type", "content-disposition", "content-length", "content-range",
  "accept-ranges", "etag", "cache-control",
]);
return new Response(upstream.body, { status: upstream.status, headers });
```

Do not consume the body. Forward `200`, `206`, `409`, `410`, and `416` status codes. Replace any upstream error body above 4 KiB with a small JSON error while still never buffering successful artifacts.

- [ ] **Step 6: Run focused route, numbering, and forbidden-buffer regression tests**

Run: `npx vitest run 'src/app/api/ppt/jobs/[jobId]/__tests__/route.test.ts' 'src/app/api/ppt/jobs/[jobId]/download/__tests__/route.test.ts' src/lib/ppt/jobs/__tests__/numbering.test.ts`

Expected: PASS; download test proves `upstream.body` identity is forwarded and spies on `arrayBuffer`/`blob` remain uncalled.

- [ ] **Step 7: Commit authenticated job routes**

```bash
git add src/lib/ppt/jobs/authorization.ts src/lib/ppt/jobs/numbering.ts src/lib/ppt/jobs/__tests__/numbering.test.ts src/app/api/ppt/jobs
git commit -m "feat: proxy authenticated PPT job status and downloads"
```

### Task 8: Convert automatic generation from binary response to job submission

**Files:**
- Modify: `src/app/api/ppt/auto-generate/route.ts:51-693`
- Modify: `src/app/api/ppt/auto-generate/__tests__/route-diamond-visibility.test.ts`
- Create: `src/app/api/ppt/auto-generate/__tests__/route-job-submission.test.ts`

**Interfaces:**
- Consumes: authenticated request `{ meetingDate, weeklyMembers, chapterId? }` and existing effective-payload construction.
- Produces: `202 PptJobSubmission`; preserves `/meeting-data` save and all current payload/visibility/cutoff logic.

- [ ] **Step 1: Write failing authentication, `202`, deduplication, and snapshot tests**

```typescript
it("submits resolved immutable payload and returns public job URLs", async () => {
  mocks.auth.mockResolvedValue(chapterAdminSession(CHAPTER_ID));
  mocks.submitPptJob.mockResolvedValue(queuedSubmission({ deduplicated: false }));
  const response = await POST(validRequest());
  expect(response.status).toBe(202);
  expect(await response.json()).toMatchObject({
    status: "QUEUED",
    statusUrl: expect.stringMatching(/^\/api\/ppt\/jobs\//),
    downloadUrl: expect.stringMatching(/\/download$/),
  });
  expect(mocks.submitPptJob).toHaveBeenCalledWith(expect.objectContaining({
    chapterId: CHAPTER_ID,
    downloadFilename: expect.stringMatching(/\.zip$/),
    payload: expect.objectContaining({ slides: expect.any(Object) }),
  }));
});

it("returns 401 before querying chapter or slide data", async () => {
  mocks.auth.mockResolvedValue(null);
  expect((await POST(validRequest())).status).toBe(401);
  expect(mocks.prisma.chapter.findFirst).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the new route test and verify the old `200` binary behavior fails it**

Run: `npx vitest run src/app/api/ppt/auto-generate/__tests__/route-job-submission.test.ts`

Expected: FAIL because the route currently calls `/generate-full`, fetches a PPTX, and returns `200` binary.

- [ ] **Step 3: Resolve the caller's chapter and retain current snapshot construction**

Use `auth()` first and call `resolveAuthorizedPptChapter(session, requestedChapterId)`. Non-super-admin users must use `session.user.chapterId`; `chapterId` for another chapter is `403`. A super admin may pass `chapterId`; otherwise preserve the single-chapter fallback. Replace the route's current first-active-chapter helpers with one resolved chapter lookup so all existing queries use the authorized ID.

- [ ] **Step 4: Replace synchronous generation tail with attachment validation, fingerprint, and submission**

```typescript
const externalMap = prepareExternalPptxPayload(meetingData);
await fetch(`${PPT_SERVICE_URL}/meeting-data`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(meetingData),
});
const resolvedPayload = resolveAssetPathsDeep(meetingData);
applyInterleaveSuppression(resolvedPayload, allSlideDefs);
const attachments = await collectExternalAttachments(externalMap);
const fingerprint = createPptJobFingerprint({
  chapterId,
  payload: resolvedPayload,
  attachments,
});
const job = await submitPptJob({
  fingerprint,
  chapterId,
  downloadFilename: buildDownloadFilename().replace(/\.pptx$/, ".zip"),
  payload: resolvedPayload,
  attachments,
  contractVersion: 1,
});
return NextResponse.json(addPublicPptJobUrls(job), { status: 202 });
```

Extract the existing post-resolution loop into this route-local pure helper so
the already-tested interleave behavior remains named and testable:

```typescript
function applyInterleaveSuppression(
  payload: { enabled: Record<string, boolean> },
  definitions: Array<{ slideKey: string; templateKey: string | null }>,
): void {
  for (const definition of definitions) {
    if (isInterleaveOnlySlide(definition.slideKey, definition.templateKey)) {
      payload.enabled[definition.slideKey] = false;
    }
  }
}
```

Remove `/generate-full`, static-download fetch, `arrayBuffer`, `Buffer.from`, `buildBundleResponse`, binary response headers, and synchronous numbering update. Status polling now performs the numbering update from ready job metadata.

- [ ] **Step 5: Map job admission errors and preserve existing payload tests**

Return internal client `400`, `429` plus `Retry-After`, and `507` without converting them to generic `500`. Map unavailable PPT service/network/parser failures to `502`. Update the Diamond visibility tests to inspect submitted job payload and expect `202`; do not weaken their enabled-state assertions.

- [ ] **Step 6: Run focused auto-generation tests**

Run: `npx vitest run src/app/api/ppt/auto-generate/__tests__/route-job-submission.test.ts src/app/api/ppt/auto-generate/__tests__/route-diamond-visibility.test.ts`

Expected: PASS with no call to `/generate-full`, no artifact buffering, and stable fingerprints for two identical effective snapshots.

- [ ] **Step 7: Commit automatic job submission**

```bash
git add src/app/api/ppt/auto-generate/route.ts src/app/api/ppt/auto-generate/__tests__
git commit -m "feat: submit Slide Manager generation jobs"
```

### Task 9: Add the browser job state machine and migrate Slide Manager

**Files:**
- Create: `src/hooks/usePptGenerationJob.ts`
- Create: `src/hooks/usePptGenerationJob.test.ts`
- Modify: `src/hooks/usePptAutoGenerate.ts`
- Modify: `src/hooks/usePptAutoGenerate.test.ts`
- Modify: `src/components/ppt/GenerateDeckPanel.tsx`
- Modify: `src/components/ppt/GenerateDeckPanel.test.tsx`

**Interfaces:**
- Consumes: submit URL/body, chapter/date storage key, status URL, and download URL.
- Produces: `GenerateProgress`, `submit()`, `resume()`, `reset()`, `isGenerating`, and direct same-origin download initiation.

- [ ] **Step 1: Replace Blob tests with failing submit/poll/direct-link tests**

```typescript
it("submits, polls QUEUED to READY, and clicks the authenticated download URL", async () => {
  fetchMock
    .mockResolvedValueOnce(jsonResponse(queuedJob(), 202))
    .mockResolvedValueOnce(jsonResponse(runningJob({ phase: "rendering" })))
    .mockResolvedValueOnce(jsonResponse(readyJob({ downloadUrl: "/api/ppt/jobs/j1/download" })));
  let clickedHref = "";
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    clickedHref = this.href;
  });
  const { result } = renderHook(() => usePptGenerationJob({ pollDelaysMs: [0, 0] }));
  await act(() => result.current.submit({ url: "/api/ppt/auto-generate", body: {}, storageKey: "ppt:c:d" }));
  expect(result.current.progress.phase).toBe("done");
  expect(click).toHaveBeenCalledOnce();
  expect(clickedHref).toContain("/api/ppt/jobs/j1/download");
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run hook tests and verify the old binary state machine fails**

Run: `npx vitest run src/hooks/usePptGenerationJob.test.ts src/hooks/usePptAutoGenerate.test.ts`

Expected: FAIL because the generic hook does not exist and the current hook reads a binary stream into a Blob.

- [ ] **Step 3: Implement typed polling, visibility pause, jitter, and local resume**

```typescript
const POLL_DELAYS_MS = [1000, 1500, 2000, 3000, 5000];

async function pollUntilTerminal(statusUrl: string, signal: AbortSignal) {
  for (let attempt = 0; ; attempt += 1) {
    await waitUntilVisible(signal);
    const response = await fetch(statusUrl, { cache: "no-store", signal });
    const job = parsePptJobStatus(await response.json());
    setFromJob(job);
    if (["READY", "FAILED", "EXPIRED"].includes(job.status)) return job;
    const base = POLL_DELAYS_MS[Math.min(attempt, POLL_DELAYS_MS.length - 1)];
    await abortableDelay(withJitter(base, 0.1), signal);
  }
}
```

Store `{jobId,statusUrl,downloadUrl,chapterId,meetingDate}` in localStorage only after successful `202`. Remove it on `FAILED`/`EXPIRED` or explicit reset, but retain a `READY` record so refresh can show **Download ZIP**. Abort polling on unmount without canceling the server job.

- [ ] **Step 4: Start a normal browser download without reading bytes**

```typescript
function startDownload(downloadUrl: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = downloadUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
```

No fetch is made to `downloadUrl` by the hook. The browser owns the authenticated transfer, disk streaming, and Range retry.

- [ ] **Step 5: Make `usePptAutoGenerate` a chapter-aware adapter**

It keeps the public `generate({meetingDate, weeklyMembers, chapterId})` API, formats the date as `DD Month YYYY`, and calls the generic hook with storage key `ppt-generation:<chapterId>:<meetingDate>`. Return ready job metadata rather than `blobUrl`.

- [ ] **Step 6: Update `GenerateDeckPanel` queue/render/package/download UX**

Use `useChapterContext().selectedChapterId`, pass it to `generate`, and display phase labels `Queued`, `Rendering`, `Packaging`, `Ready`, or the sanitized error. Remove byte/ETA UI. Build the success toast as ``ZIP ready with ${result.slidesCount} slides``, change the fallback label to **Download ZIP**, and point it at `progress.downloadUrl`. Keep the Generate button disabled only while the current job is queued/running.

- [ ] **Step 7: Run hook and panel tests**

Run: `npx vitest run src/hooks/usePptGenerationJob.test.ts src/hooks/usePptAutoGenerate.test.ts src/components/ppt/GenerateDeckPanel.test.tsx`

Expected: PASS for queued/running/ready, failure, 429 retry message, hidden-tab pause, unmount abort, refresh resume, direct link, and absence of Blob APIs.

- [ ] **Step 8: Commit the Slide Manager browser migration**

```bash
git add src/hooks/usePptGenerationJob.ts src/hooks/usePptGenerationJob.test.ts src/hooks/usePptAutoGenerate.ts src/hooks/usePptAutoGenerate.test.ts src/components/ppt/GenerateDeckPanel.tsx src/components/ppt/GenerateDeckPanel.test.tsx
git commit -m "feat: poll and stream Slide Manager PPT jobs"
```

### Task 10: Migrate the legacy bundle path and remove in-process archiving

**Files:**
- Modify: `src/app/api/ppt/generate-bundle/route.ts`
- Modify: `src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts`
- Create: `src/app/api/ppt/generate-bundle/__tests__/route-job-submission.test.ts`
- Modify: `src/app/(dashboard)/ppt-builder/page.tsx:103-218,293-334,593-618`
- Modify: `src/lib/ppt/bundle.ts`
- Modify: `package.json`
- Modify: `package-lock.json`

**Interfaces:**
- Consumes: manual builder payload and the Task 6/9 job APIs.
- Produces: the same `202 PptJobSubmission` contract as auto-generate and one shared browser job implementation.

- [ ] **Step 1: Write failing manual-route job and ZIP filename tests**

```typescript
it("submits the enriched manual payload and always requests a zip", async () => {
  const response = await POST(manualRequest({ slides: {}, enabled: {} }));
  expect(response.status).toBe(202);
  expect(mocks.submitPptJob).toHaveBeenCalledWith(expect.objectContaining({
    downloadFilename: expect.stringMatching(/\.zip$/),
  }));
});

it("rejects a declared external deck that disappeared before submission", async () => {
  mocks.collectExternalAttachments.mockRejectedValue(new Error("External PPT missing: slide_9"));
  const response = await POST(manualRequest(withExternalSlide()));
  expect(response.status).toBe(400);
  expect(mocks.submitPptJob).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Run the manual route tests and verify current binary response failure**

Run: `npx vitest run src/app/api/ppt/generate-bundle/__tests__/route-job-submission.test.ts src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts`

Expected: FAIL because the current route calls `/generate-full`, buffers the PPTX, and may return plain PPTX.

- [ ] **Step 3: Authenticate, authorize, enrich, fingerprint, and submit the manual payload**

Retain enabled-dictionary, Diamond visibility, asset resolution, and interleave suppression exactly. Add the same session/chapter resolution as auto-generate. Save no arbitrary client output path. Use `collectExternalAttachments`, `createPptJobFingerprint`, and `submitPptJob`; return `202` with public URLs.

- [ ] **Step 4: Replace the PPT Builder's binary helper with `usePptGenerationJob`**

Remove `streamBinaryToBlob`, byte counters, `URL.createObjectURL`, and URL revocation. The Generate handler calls:

```typescript
await pptJob.submit({
  url: "/api/ppt/generate-bundle",
  body: { ...meetingData, chapterId: selectedChapterId },
  storageKey: `ppt-builder-generation:${selectedChapterId}`,
});
```

Render queue/render/package elapsed status and a **Download ZIP** link using `progress.downloadUrl`. Keep the deprecation banner and all slide editing behavior unchanged.

- [ ] **Step 5: Remove the obsolete response bundler and dependencies**

Delete `buildBundleResponse` and all `archiver`/stream imports from `src/lib/ppt/bundle.ts`; retain `prepareExternalPptxPayload`, `collectExternalAttachments`, and `resolveAssetPathsDeep`. Run `npm uninstall archiver @types/archiver` so both manifest and lockfile are updated mechanically.

- [ ] **Step 6: Run manual route, PPT job UI, lint, and dependency checks**

Run: `npx vitest run src/app/api/ppt/generate-bundle/__tests__/route-job-submission.test.ts src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts src/hooks/usePptGenerationJob.test.ts`

Run: `npm run lint -- --quiet`

Run: `npm ls archiver @types/archiver`

Expected: tests and lint PASS; `npm ls` reports neither package in the dependency tree.

- [ ] **Step 7: Commit the legacy-path migration**

```bash
git add src/app/api/ppt/generate-bundle src/app/api/ppt/__tests__/manual-builder-enabled-dict.test.ts 'src/app/(dashboard)/ppt-builder/page.tsx' src/lib/ppt/bundle.ts package.json package-lock.json
git commit -m "feat: move all PPT downloads to async ZIP jobs"
```

### Task 11: Document and verify the Cloudflare time-to-headers change

**Files:**
- Create: `docs/runbooks/ppt-async-generation-rollout.md`
- Modify: `docs/architecture/ppt-service.md`

**Interfaces:**
- Consumes: dashboard-only `kronos-maintenance-worker` currently using a 95-second whole-request abort.
- Produces: exact manual edit, evidence capture, validation, and rollback steps; no Worker source is invented as repository-managed code.

- [ ] **Step 1: Write the edge preflight and evidence-capture section**

The runbook must require opening Cloudflare Dashboard → Workers & Pages → `kronos-maintenance-worker`, copying the current deployed source and version/deployment ID into the change record, and confirming the route includes `kronos.letsdoitsmartly.com/*`. State that retained Claude history is evidence of the previous `15e3` to `95e3` edit, not confirmation of today's deployed source.

- [ ] **Step 2: Document the exact timer transformation**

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

The executor must integrate this around the existing origin fetch without changing the Worker's maintenance HTML/JSON, 5xx masking, routing, headers, or cache behavior. Remove `AbortSignal.timeout(95e3)` from that fetch. The `finally` must execute immediately when `fetch()` resolves with response headers, before the response body finishes streaming.

- [ ] **Step 3: Document edge rollback and validation**

Rollback is the captured prior Worker source/version. Before deployment, verify submit and status endpoints return headers promptly. After deployment, validate a 10 MiB authenticated Range download throttled to 100 KiB/s completes beyond 95 seconds:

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

The runbook instructs setting `KRONOS_READY_JOB_ID` to the job ID created during the approved acceptance window and recording elapsed time, HTTP `206`, `Content-Range`, `Content-Length: 10485760`, and matching ETag from a separate GET inspection. If it fails, restore the captured Worker version before investigating.

- [ ] **Step 4: Update architecture documentation**

Document job directories, state transitions, single-instance assumption, API contracts, retention limits, direct browser download behavior, and the future trigger for Postgres/object-storage migration: more than one PPT-service instance or artifacts leaving the current host.

- [ ] **Step 5: Verify docs and commit**

Run: `git diff --check`

Run: `rg -n 'TO[D]O|TB[D]|FIX[M]E' docs/runbooks/ppt-async-generation-rollout.md docs/architecture/ppt-service.md`

Run: `rg -n 'AbortSignal\.timeout\(95e3\)' docs/runbooks/ppt-async-generation-rollout.md`

Expected: `git diff --check` exits 0; marker scan contains no results; the old Worker expression has exactly one result and it is explicitly labeled as the code to remove.

```bash
git add docs/runbooks/ppt-async-generation-rollout.md docs/architecture/ppt-service.md
git commit -m "docs: add PPT async rollout and edge runbook"
```

### Task 12: Run full verification and prepare the separately gated production rollout

**Files:**
- Modify only if a failing verification identifies a defect in files already owned by Tasks 1-11.
- Evidence target after approval: deployment record referenced by `docs/runbooks/ppt-async-generation-rollout.md`.

**Interfaces:**
- Consumes: complete feature branch and approved runbook.
- Produces: green branch verification, review-ready diff, and a production execution checklist; production remains unchanged until explicit approval.

- [ ] **Step 1: Run the complete Python PPT-service test suite**

Run: `python -m pytest ppt-service/tests -v`

Expected: PASS with zero failures.

- [ ] **Step 2: Run TypeScript unit, Node unit, lint, and production build gates**

Run: `npm run test:unit`

Run: `npm run test:node`

Run: `npm run lint -- --quiet`

Run: `npm run build`

Expected: every command exits 0. Do not infer build success from tests or lint.

- [ ] **Step 3: Build both affected container images locally**

Run: `docker compose -f docker-compose.yml -f docker-compose.prod.yml build app ppt-service`

Expected: both images build successfully with no missing dependency or import error.

- [ ] **Step 4: Run local container integration acceptance**

Start the local stack in the approved development environment, then prove:

1. no-attachment job ZIP lists only `main.pptx`;
2. attached job ZIP lists `main.pptx` and exact `presentations/<slide-key>.pptx` members;
3. five same-fingerprint submissions return one job ID and one render invocation;
4. two distinct jobs complete sequentially;
5. a PPT-service restart preserves `READY` and requeues one interrupted `RUNNING` job;
6. `curl --range 10-19` returns `206`, ten bytes, correct `Content-Range`, and unchanged ETag;
7. retention tests with seeded artifacts remove only managed files.

Capture commands, job IDs, ZIP listing, HTTP headers, container memory before/after, and results in the merge-request verification notes.

- [ ] **Step 5: Review the final diff against the approved spec**

Run: `git diff 51b140d57312e6dca788701032a0730a1f42cdd7...HEAD --stat`

Run: `git diff 51b140d57312e6dca788701032a0730a1f42cdd7...HEAD --check`

Run: `rg -n 'arrayBuffer\(|Buffer\.from\(await .*arrayBuffer|\.blob\(\)|URL\.createObjectURL|buildBundleResponse|AbortSignal\.timeout\(95e3\)' src ppt-service docs/runbooks/ppt-async-generation-rollout.md`

Expected: diff check exits 0. Any remaining binary/Blob symbols must be outside PPT generation/download paths and documented in review; `buildBundleResponse` has no matches; the Worker timeout expression appears only as the explicitly documented removal target.

- [ ] **Step 6: Request code review before merge**

Use `superpowers:requesting-code-review`. Review specifically checks atomic state, one-worker enforcement, dedup race safety, attachment path safety, Range semantics, auth/chapter isolation, numbering monotonicity, retention safety, and absence of full-artifact buffers.

- [ ] **Step 7: Create the final verification commit only if review fixes were required**

```bash
git add --all
git diff --cached --check
git commit -m "fix: address async PPT generation review findings"
```

If review requires no fixes, do not create an empty commit. Re-run every gate affected by review changes.

- [ ] **Step 8: Stop at the production approval gate**

Present the green pipeline/build evidence, exact image tag, database migration count (`0`), volume impact, Worker source/version backup, rollout commands, rollback commands, and nine production acceptance checks from the spec. Do not merge, deploy, edit Cloudflare, restart containers, or run production generation until the user explicitly approves that production scope.

- [ ] **Step 9: After explicit approval, execute and record production acceptance in order**

Follow `docs/runbooks/ppt-async-generation-rollout.md`: deploy application/PPT-service images through the repository's normal zero-downtime path; verify health and job APIs; generate no-attachment and attachment events; prove same-event dedup and distinct-event serialization; run five same-artifact downloads while measuring memory; deploy the captured Worker timer edit; run the over-95-second Range test; restart PPT service once in the approved window to verify recovery; run retention preflight without deleting unrelated files.

Rollback immediately on authentication leakage, parallel rendering, corrupt ZIP, missing attachment, numbering regression, sustained memory growth, failed Range semantics, or Worker regression. Preserve `ppt_data`, `ppt_downloads`, and all upload volumes during rollback.
