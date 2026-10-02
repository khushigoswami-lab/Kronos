"""Internal Flask routes for durable PPT generation jobs."""

from __future__ import annotations

import json
import logging
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from flask import Blueprint, Response, jsonify, request, send_file
from werkzeug.exceptions import BadRequest, RequestedRangeNotSatisfiable, UnsupportedMediaType
from werkzeug.utils import secure_filename

from .manager import PptJobManager, QueueFull, StoragePressure
from .models import JobRecord, JobRequest, JobStatus


LOGGER = logging.getLogger(__name__)


def _iso(value: datetime | None) -> str | None:
    return value.astimezone(timezone.utc).isoformat() if value is not None else None


def _public_job(manager: PptJobManager, record: JobRecord, deduplicated: bool | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {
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
        "createdAt": _iso(record.created_at),
        "startedAt": _iso(record.started_at),
        "completedAt": _iso(record.completed_at),
        "expiresAt": _iso(record.expires_at),
        "warnings": [warning.to_public_dict() for warning in record.warnings],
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


def _canonical_job_id(value: str) -> bool:
    try:
        return str(uuid.UUID(value)) == value
    except (AttributeError, TypeError, ValueError):
        return False


def _load_public_record(manager: PptJobManager, job_id: str) -> JobRecord | None:
    if not _canonical_job_id(job_id):
        return None
    try:
        return manager.get(job_id)
    except FileNotFoundError:
        return None


def _safe_download_name(value: str) -> str:
    filename = secure_filename(Path(value.replace("\\", "/")).name)
    if not filename.lower().endswith(".zip"):
        return "presentation.zip"
    return filename


def _log_download(event: str, **fields: object) -> None:
    LOGGER.info(json.dumps({"event": event, **fields}, separators=(",", ":"), sort_keys=True))


def create_jobs_blueprint(manager: PptJobManager) -> Blueprint:
    """Create routes bound to one injected manager without starting a worker."""
    blueprint = Blueprint("ppt_jobs", __name__)
    active_lock = threading.Lock()
    active_responses: dict[str, int] = {}

    @blueprint.post("/jobs")
    def submit_job():
        try:
            raw_request = request.get_json()
            job_request = JobRequest.from_dict(raw_request)
        except (BadRequest, UnsupportedMediaType, ValueError, TypeError):
            return jsonify({"error": "Invalid PPT job request"}), 400
        try:
            submission = manager.submit(job_request)
        except QueueFull as exc:
            response = jsonify({"error": "PPT generation queue is full"})
            response.status_code = 429
            response.headers["Retry-After"] = str(exc.retry_after_seconds)
            return response
        except StoragePressure:
            return jsonify({"error": "PPT generation is unavailable due to storage pressure"}), 507
        return jsonify(_public_job(manager, submission.record, submission.deduplicated)), 202

    @blueprint.get("/jobs/<job_id>")
    def get_job(job_id: str):
        record = _load_public_record(manager, job_id)
        if record is None:
            return jsonify({"error": "PPT job not found"}), 404
        if record.status is JobStatus.EXPIRED:
            return jsonify({"error": "PPT job has expired"}), 410
        return jsonify(_public_job(manager, record))

    @blueprint.get("/jobs/<job_id>/download")
    def download_job(job_id: str):
        record = _load_public_record(manager, job_id)
        if record is None:
            return jsonify({"error": "PPT job not found"}), 404
        if record.status is JobStatus.EXPIRED:
            return jsonify({"error": "PPT job has expired"}), 410
        if record.status is not JobStatus.READY:
            return jsonify({"error": "PPT job artifact is not ready"}), 409

        started_at = time.monotonic()
        acquired = False
        response_registered = False
        release_guard = threading.Lock()

        def release_once(status: int, selected_range: str) -> None:
            nonlocal acquired
            with release_guard:
                if not acquired:
                    return
                acquired = False
            manager.release_download(record.job_id)
            with active_lock:
                remaining = active_responses.get(record.job_id, 0) - 1
                if remaining > 0:
                    active_responses[record.job_id] = remaining
                else:
                    active_responses.pop(record.job_id, None)
            _log_download(
                "download_finished",
                jobId=record.job_id,
                range=selected_range,
                status=status,
                durationMs=round((time.monotonic() - started_at) * 1000),
            )

        try:
            try:
                record = manager.acquire_download(job_id)
            except ValueError:
                latest = _load_public_record(manager, job_id)
                if latest is None:
                    return jsonify({"error": "PPT job not found"}), 404
                if latest.status is JobStatus.EXPIRED:
                    return jsonify({"error": "PPT job has expired"}), 410
                return jsonify({"error": "PPT job artifact is not ready"}), 409
            acquired = True
            with active_lock:
                active_responses[record.job_id] = active_responses.get(record.job_id, 0) + 1
                active_count = active_responses[record.job_id]
            if record.artifact_path is None or record.artifact_size is None or record.etag is None:
                raise RuntimeError("ready artifact metadata is incomplete")
            try:
                response = send_file(
                    record.artifact_path,
                    mimetype="application/zip",
                    as_attachment=True,
                    download_name=_safe_download_name(record.download_filename),
                    conditional=True,
                    etag=record.etag,
                    max_age=0,
                )
            except RequestedRangeNotSatisfiable:
                selected_range = "unsatisfiable"
                _log_download(
                    "download_started",
                    jobId=record.job_id,
                    range=selected_range,
                    activeDownloads=active_count,
                )
                release_once(416, selected_range)
                response = Response(status=416, mimetype="application/zip")
                response.headers["Content-Range"] = f"bytes */{record.artifact_size}"
                response.headers["Content-Length"] = "0"
                response.headers["Accept-Ranges"] = "bytes"
                response.set_etag(record.etag, weak=False)
                response.headers["Cache-Control"] = "private, no-store"
                return response

            response.headers["Accept-Ranges"] = "bytes"
            response.headers["Cache-Control"] = "private, no-store"
            # This retains iterable streaming while making close callbacks reliable.
            response.direct_passthrough = False
            selected_range = response.headers.get("Content-Range", "all")
            _log_download(
                "download_started",
                jobId=record.job_id,
                range=selected_range,
                activeDownloads=active_count,
            )
            status = response.status_code
            response.call_on_close(lambda: release_once(status, selected_range))
            response_registered = True
            return response
        except Exception:
            if acquired and not response_registered:
                release_once(500, "error")
            return jsonify({"error": "PPT artifact could not be served"}), 500

    return blueprint


__all__ = ["create_jobs_blueprint"]
