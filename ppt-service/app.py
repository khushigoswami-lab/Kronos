"""
BNI Kronos PPT Maker — Standalone Flask App
Run on a separate port from the main radio_inline app.
"""

import os
import re
import uuid
import json
import time
import tempfile
import subprocess
import logging
import atexit
import hashlib
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Mapping

from flask import Flask, request, render_template, jsonify, send_file
from slide_templates import build_full_presentation, TEMPLATE_MAP
from meeting_config import MEETING_SLIDES
from full_generation import NoRenderableSlidesError, generate_full_deck, generation_warnings
from theme_runtime import (
    add_page_numbers, apply_theme_palette, apply_theme_to_base, theme_build_context,
)
from ppt_jobs import JobStore, PptJobManager, create_jobs_blueprint

logging.basicConfig(
    filename=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bni_ppt.log'),
    level=logging.DEBUG,
    format='%(asctime)s %(levelname)s: %(message)s',
)
log = logging.getLogger(__name__)

# In-memory PNG cache for /preview-slide. Keyed by MD5 of rendered slide payload.
# Avoids re-running LibreOffice for the same slide data within a container lifetime.
_preview_cache: dict[str, bytes] = {}
_preview_cache_lock = threading.Lock()
_PREVIEW_CACHE_MAX = 80

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 100 * 1024 * 1024  # 100MB

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DOWNLOADS_DIR = os.path.join(BASE_DIR, 'static', 'downloads')
UPLOADS_DIR = os.path.join(BASE_DIR, 'static', 'uploads')
DATA_DIR = os.path.join(BASE_DIR, 'data')
os.makedirs(DOWNLOADS_DIR, exist_ok=True)
os.makedirs(UPLOADS_DIR, exist_ok=True)
os.makedirs(DATA_DIR, exist_ok=True)

MEETING_DATA_FILE = os.path.join(DATA_DIR, 'meeting_data.json')

def cleanup_old_downloads(max_age_seconds: int = 86400) -> None:
    """Delete PPTX files in DOWNLOADS_DIR older than max_age_seconds (default 24 h)."""
    try:
        now = time.time()
        for fname in os.listdir(DOWNLOADS_DIR):
            if not fname.endswith('.pptx'):
                continue
            fpath = os.path.join(DOWNLOADS_DIR, fname)
            if os.path.isfile(fpath) and (now - os.path.getmtime(fpath)) > max_age_seconds:
                os.remove(fpath)
                log.info(f"Cleaned up old download: {fname}")
    except Exception as e:
        log.warning(f"Cleanup failed (non-fatal): {e}")



@app.route('/')
def index():
    return jsonify({'status': 'ok', 'service': 'BNI PPT Maker', 'templates': list(TEMPLATE_MAP.keys())})


@app.route('/health')
def health():
    body = {'status': 'ok'}
    manager = app.extensions.get('ppt_job_manager')
    if manager is not None:
        body['pptJobs'] = manager.health()
    return jsonify(body)


def _format_chapter_filename_prefix(chapter_name: str | None) -> str:
    if not chapter_name:
        return "BNI"
    clean = re.sub(r'^BNI\s+', '', str(chapter_name), flags=re.I).strip()
    safe = re.sub(r'[^a-zA-Z0-9_-]', '_', clean).strip('_')
    return f"BNI_{safe}" if safe else "BNI"


@app.route('/generate', methods=['POST'])
def generate():
    """Generate PPT from JSON slide configs."""
    cleanup_old_downloads()
    try:
        payload = request.get_json()
        if not payload or 'slides' not in payload:
            return jsonify({'error': 'No slides data provided'}), 400

        slides_config = payload['slides']
        if not slides_config:
            return jsonify({'error': 'At least one slide is required'}), 400

        log.info(f"Generating BNI PPT with {len(slides_config)} slides")

        unique_id = uuid.uuid4().hex[:8]
        prefix = _format_chapter_filename_prefix(payload.get('chapter_name') or payload.get('chapter', {}).get('name'))
        filename = f'{prefix}_{unique_id}.pptx'
        output_path = os.path.join(DOWNLOADS_DIR, filename)

        generate_kwargs = {}
        if 'chapter_theme' in payload:
            generate_kwargs['chapter_theme'] = payload['chapter_theme']
        build_full_presentation(slides_config, output_path, **generate_kwargs)

        log.info(f"PPT generated: {filename}")
        return jsonify({
            'url': f'/static/downloads/{filename}',
            'filename': filename,
        })

    except Exception as e:
        log.error(f"Generation failed: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


VIDEO_MAX_DURATION = 30  # seconds — trim any longer video to this length

@app.route('/upload', methods=['POST'])
def upload():
    """Upload a photo/video asset. Videos longer than 30 s are trimmed automatically."""
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file'}), 400

        file = request.files['file']
        ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''
        video_exts = ('mp4', 'avi', 'mov', 'webm')
        allowed = ('png', 'jpg', 'jpeg', 'gif') + video_exts
        if ext not in allowed:
            return jsonify({'error': f'Unsupported: {ext}'}), 400

        unique_id = uuid.uuid4().hex[:8]
        unique_name = f"{unique_id}_{file.filename}"
        save_path = os.path.join(UPLOADS_DIR, unique_name)
        file.save(save_path)

        trimmed = False
        if ext in video_exts:
            try:
                import imageio_ffmpeg, subprocess

                ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
                trimmed_name = f"trimmed_{unique_id}_{file.filename}"
                trimmed_path = os.path.join(UPLOADS_DIR, trimmed_name)

                # Always apply -t 30. If video is already ≤30 s ffmpeg copies it
                # fully with no quality loss. If longer, it trims to 30 s.
                trim_cmd = [
                    ffmpeg_bin, '-y',
                    '-i', save_path,
                    '-t', str(VIDEO_MAX_DURATION),
                    '-c', 'copy',
                    trimmed_path,
                ]
                result = subprocess.run(trim_cmd, capture_output=True, timeout=120)
                if result.returncode == 0 and os.path.exists(trimmed_path):
                    os.remove(save_path)
                    os.rename(trimmed_path, save_path)
                    trimmed = True
                    log.info(f"Video processed (max {VIDEO_MAX_DURATION}s): {unique_name}")
                else:
                    log.warning(f"ffmpeg trim returned {result.returncode}, keeping original")
                    if os.path.exists(trimmed_path):
                        os.remove(trimmed_path)
            except Exception as trim_err:
                log.warning(f"Video trim failed (using original): {trim_err}")

        return jsonify({
            'filename': unique_name,
            'path': save_path,
            'url': f'/static/uploads/{unique_name}',
            'trimmed': trimmed,
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500


# In the container the next.js public dir is bind-mounted at /app/public.
# In local dev it lives next to ppt-service in the repo. Override via env
# when neither default applies.
SLIDE_CONTENT_ROOT = os.environ.get(
    'SLIDE_CONTENT_ROOT',
    '/app/public/uploads/slide-content'
    if os.path.isdir('/app/public/uploads/slide-content')
    else os.path.realpath(
        os.path.join(os.path.dirname(__file__), '..', 'public', 'uploads', 'slide-content')
    ),
)

# Public-profile uploads land here (UPLOAD_DIR in the Node app, mounted as
# the `uploads_data` volume in prod). Path-safety checks for /transcode-video
# and /compress-pptx accept files under either this root or SLIDE_CONTENT_ROOT
# so we can run the same compressors against profile-form videos.
PROFILE_UPLOADS_ROOT = os.environ.get(
    'PROFILE_UPLOADS_ROOT',
    '/app/uploads'
    if os.path.isdir('/app/uploads')
    else os.path.realpath(
        os.path.join(os.path.dirname(__file__), '..', 'uploads')
    ),
)

# Profile uploads are deliberately mounted read-only in ppt-service. Keep
# transcode receipts, partial output and immutable derivatives in ppt_data,
# which is already a durable writable volume. This must never fall back to a
# source-side sidecar: a source can legally be readable but not writable.
TRANSCODE_DATA_ROOT = os.environ.get(
    'TRANSCODE_DATA_ROOT', os.path.join(DATA_DIR, 'transcodes')
)
os.makedirs(TRANSCODE_DATA_ROOT, exist_ok=True)
_transcode_workers: set[str] = set()
_transcode_workers_lock = threading.Lock()
_transcode_start_lock = threading.Lock()


def _path_under_allowed_root(abs_path):
    """Return True if abs_path's realpath is inside any allowed upload root.

    Centralizes the path-injection guard used by /transcode-video and
    /compress-pptx so adding a new upload root only needs one edit.
    """
    real = os.path.realpath(abs_path)
    for root in (SLIDE_CONTENT_ROOT, PROFILE_UPLOADS_ROOT):
        if not root:
            continue
        safe = os.path.realpath(root)
        if real == safe or real.startswith(safe + os.sep):
            return True
    return False


def _transcode_source_key(abs_src):
    return hashlib.sha256(abs_src.encode('utf-8')).hexdigest()


def _transcode_job_dir(abs_src, job_id):
    return os.path.join(TRANSCODE_DATA_ROOT, _transcode_source_key(abs_src), str(job_id))


def _transcoded_video_path(abs_src, job_id=None):
    """Allocate an immutable derivative in writable durable ppt_data."""
    job_id = job_id or str(uuid.uuid4())
    return os.path.join(_transcode_job_dir(abs_src, job_id), 'derivative.mp4')


def _file_sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def _transcode_receipt_path(abs_src, job_id):
    return os.path.join(_transcode_job_dir(abs_src, job_id), 'receipt.json')


def _write_transcode_receipt(receipt_path, receipt):
    """Durably replace a small receipt sidecar; media source bytes are untouched."""
    os.makedirs(os.path.dirname(receipt_path), exist_ok=True)
    temporary = f'{receipt_path}.{uuid.uuid4().hex}.tmp'
    with open(temporary, 'w', encoding='utf-8') as receipt_file:
        json.dump(receipt, receipt_file, sort_keys=True, separators=(',', ':'))
        receipt_file.flush()
        os.fsync(receipt_file.fileno())
        os.fsync(receipt_file.fileno())
    os.replace(temporary, receipt_path)


def _read_transcode_receipt(receipt_path):
    with open(receipt_path, 'r', encoding='utf-8') as receipt_file:
        receipt = json.load(receipt_file)
    if not isinstance(receipt, dict):
        raise ValueError('invalid transcode receipt')
    return receipt


def _record_transcode_receipt(receipt_path, **changes):
    receipt = _read_transcode_receipt(receipt_path)
    receipt.update(changes)
    _write_transcode_receipt(receipt_path, receipt)
    return receipt


def _find_current_transcode_receipt(abs_src, source_size, source_sha256):
    source_dir = os.path.join(TRANSCODE_DATA_ROOT, _transcode_source_key(abs_src))
    if not os.path.isdir(source_dir):
        return None, None
    matches = []
    for entry in os.scandir(source_dir):
        if not entry.is_dir():
            continue
        receipt_path = os.path.join(entry.path, 'receipt.json')
        try:
            receipt = _read_transcode_receipt(receipt_path)
        except (FileNotFoundError, ValueError, json.JSONDecodeError):
            continue
        if (
            receipt.get('source_path') == abs_src
            and receipt.get('source_size') == source_size
            and receipt.get('source_sha256') == source_sha256
            and receipt.get('status') in ('QUEUED', 'RETRYABLE', 'READY')
        ):
            matches.append((os.path.getmtime(receipt_path), receipt_path, receipt))
    if not matches:
        return None, None
    _, receipt_path, receipt = max(matches, key=lambda entry: entry[0])
    return receipt_path, receipt


def _recover_pending_transcodes():
    """A daemon thread does not survive a restart; expose a durable retry state."""
    if not os.path.isdir(TRANSCODE_DATA_ROOT):
        return
    for root, _, files in os.walk(TRANSCODE_DATA_ROOT):
        if 'receipt.json' not in files:
            continue
        receipt_path = os.path.join(root, 'receipt.json')
        try:
            receipt = _read_transcode_receipt(receipt_path)
            if receipt.get('status') == 'QUEUED':
                _record_transcode_receipt(
                    receipt_path,
                    status='RETRYABLE',
                    error='interrupted_restart',
                )
        except (OSError, ValueError, json.JSONDecodeError):
            log.warning('Ignoring unreadable transcode receipt during recovery: %s', receipt_path)


def _start_transcode_worker(abs_src, derived_path, receipt_path, receipt):
    job_id = receipt['jobId']
    with _transcode_workers_lock:
        if job_id in _transcode_workers:
            return receipt
        _transcode_workers.add(job_id)
    if receipt.get('status') == 'RETRYABLE':
        receipt = _record_transcode_receipt(
            receipt_path,
            status='QUEUED',
            error=None,
            attempts=int(receipt.get('attempts', 0)) + 1,
        )

    def worker():
        try:
            _transcode_video_in_background(abs_src, derived_path, receipt_path)
        finally:
            with _transcode_workers_lock:
                _transcode_workers.discard(job_id)

    threading.Thread(
        target=worker,
        daemon=True,
        name=f'transcode-{job_id}',
    ).start()
    return receipt


_recover_pending_transcodes()


def _transcode_video_in_background(abs_src, derived_path=None, receipt_path=None):
    """Create a separately-addressable derivative with ffmpeg. Runs in a daemon thread so the
    /transcode-video HTTP endpoint can return 202 immediately.

    The source path remains immutable, and the final derivative has its own URL.
    throughout — partial output never overwrites the original. If the
    encode is larger than the original (already-tiny clip), we keep the
    original.
    """
    try:
        original_size = os.path.getsize(abs_src)
        source_sha256 = _file_sha256(abs_src)
        derived_path = derived_path or _transcoded_video_path(abs_src)
        os.makedirs(os.path.dirname(derived_path), exist_ok=True)
        if receipt_path:
            receipt = _read_transcode_receipt(receipt_path)
            if (
                receipt.get('source_path') != abs_src
                or receipt.get('source_size') != original_size
                or receipt.get('source_sha256') != source_sha256
                or receipt.get('derived_path') != derived_path
            ):
                _record_transcode_receipt(receipt_path, status='STALE', error='source_changed_before_worker')
                return None
        import imageio_ffmpeg, subprocess
        ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
        tmp_out = derived_path + '.partial.mp4'

        cmd = [
            ffmpeg_bin, '-y',
            '-i', abs_src,
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '23',
            '-maxrate', '5M', '-bufsize', '10M',
            '-c:a', 'aac', '-b:a', '128k',
            '-movflags', '+faststart',
            tmp_out,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
        if result.returncode != 0:
            if os.path.exists(tmp_out):
                os.remove(tmp_out)
            log.error(
                f'Background transcode failed for {abs_src}: '
                f'{result.stderr[-500:]}'
            )
            if receipt_path:
                _record_transcode_receipt(receipt_path, status='FAILED', error='ffmpeg_failed')
            return None

        new_size = os.path.getsize(tmp_out)
        if new_size >= original_size:
            os.remove(tmp_out)
            log.info(
                f'Skipping swap — re-encode not smaller '
                f'({new_size} >= {original_size}): {abs_src}'
            )
            if receipt_path:
                _record_transcode_receipt(receipt_path, status='SKIPPED', error='not_smaller')
            return None

        # Atomic in-place replace — file URL stays valid throughout.
        # Finalize without replacing source bytes or an existing derivative.
        try:
            os.link(tmp_out, derived_path)
        except FileExistsError:
            os.remove(tmp_out)
            log.error(f'Derivative path already exists; source retained: {derived_path}')
            if receipt_path:
                _record_transcode_receipt(receipt_path, status='FAILED', error='derived_path_exists')
            return None
        os.remove(tmp_out)
        reduction_pct = round((1 - new_size / original_size) * 100, 1)
        record = {
            'source_path': abs_src,
            'source_size': original_size,
            'source_sha256': source_sha256,
            'derived_path': derived_path,
            'derived_size': new_size,
            'derived_sha256': _file_sha256(derived_path),
        }
        if record['source_sha256'] != _file_sha256(abs_src):
            os.remove(derived_path)
            if receipt_path:
                _record_transcode_receipt(receipt_path, status='STALE', error='source_changed')
            return None
        if receipt_path:
            _record_transcode_receipt(receipt_path, status='READY', **record)
        log.info(
            f'Background transcode complete source={abs_src} '
            f'derived={derived_path} {original_size} -> {new_size} '
            f'({reduction_pct}% smaller) source_sha256={source_sha256} '
            f'derived_sha256={record["derived_sha256"]}'
        )
        return record
    except Exception as e:
        log.error(f'Background transcode crashed for {abs_src}: {e}', exc_info=True)
        if receipt_path:
            try:
                _record_transcode_receipt(receipt_path, status='FAILED', error='worker_crashed')
            except Exception:
                log.error(f'Failed to record transcode failure for {abs_src}', exc_info=True)
        return None


@app.route('/transcode-video', methods=['POST'])
def transcode_video():
    """Kick off a background re-encode and return 202 Accepted immediately.

    Body: {"path": "/app/public/uploads/slide-content/.../file.mp4"}

    C2 (2026-05-03): now async. The actual ffmpeg work runs in a daemon
    thread — the HTTP response returns within milliseconds so callers
    (Node upload route) don't block on multi-minute encodes for large
    files. Its immutable source URL remains valid throughout, while a distinct derivative is
    stays valid throughout, so the slide-manager preview player keeps
    working even mid-encode.

    Path safety: the absolute realpath must live under SLIDE_CONTENT_ROOT.
    Without this guard a caller could pass /etc/passwd and we'd happily
    transcode it. Validation runs synchronously (on the request thread)
    so callers still get a 400/404/403 for bad input.
    """
    import threading
    try:
        payload = request.get_json(silent=True) or {}
        src = payload.get('path', '')
        if not isinstance(src, str) or not src:
            return jsonify({'error': 'path required'}), 400

        if not os.path.exists(src):
            return jsonify({'error': f'file not found: {src}'}), 404

        # Path-injection guard.
        abs_src = os.path.realpath(src)
        if not _path_under_allowed_root(abs_src):
            return jsonify({'error': 'path outside upload root'}), 403

        # Receipts and derivatives live under writable durable ppt_data, never
        # beside source. Repeated start calls for the same exact source version
        # reuse the durable job; a recovered RETRYABLE job is requeued with its
        # same ID rather than creating an orphaned duplicate.
        source_size = os.path.getsize(abs_src)
        source_sha256 = _file_sha256(abs_src)
        with _transcode_start_lock:
            receipt_path, receipt = _find_current_transcode_receipt(
                abs_src, source_size, source_sha256
            )
            if receipt is None:
                job_id = str(uuid.uuid4())
                derived_path = _transcoded_video_path(abs_src, job_id)
                receipt_path = _transcode_receipt_path(abs_src, job_id)
                receipt = {
                    'jobId': job_id,
                    'status': 'QUEUED',
                    'source_path': abs_src,
                    'source_size': source_size,
                    'source_sha256': source_sha256,
                    'derived_path': derived_path,
                    'derived_size': None,
                    'derived_sha256': None,
                    'attempts': 1,
                }
                _write_transcode_receipt(receipt_path, receipt)

            if receipt.get('status') != 'READY':
                receipt = _start_transcode_worker(
                    abs_src, receipt['derived_path'], receipt_path, receipt
                )

        return jsonify(receipt), 202

    except Exception as e:
        log.error(f'Transcode endpoint failed: {e}', exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/transcode-video/<job_id>', methods=['GET'])
def transcode_video_receipt(job_id):
    """Return a durable transcode receipt bound to its source path."""
    try:
        try:
            parsed_job_id = str(uuid.UUID(job_id))
        except (ValueError, AttributeError):
            return jsonify({'error': 'invalid job id'}), 400
        if parsed_job_id != job_id:
            return jsonify({'error': 'invalid job id'}), 400
        src = request.args.get('path', '')
        if not isinstance(src, str) or not src or not os.path.exists(src):
            return jsonify({'error': 'path required'}), 400
        abs_src = os.path.realpath(src)
        if not _path_under_allowed_root(abs_src):
            return jsonify({'error': 'path outside upload root'}), 403
        receipt = _read_transcode_receipt(_transcode_receipt_path(abs_src, job_id))
        if (
            receipt.get('jobId') != job_id
            or receipt.get('source_path') != abs_src
            or receipt.get('source_size') != os.path.getsize(abs_src)
            or receipt.get('source_sha256') != _file_sha256(abs_src)
        ):
            return jsonify({'error': 'receipt source mismatch'}), 409
        return jsonify(receipt)
    except FileNotFoundError:
        return jsonify({'error': 'transcode receipt not found'}), 404
    except Exception as e:
        log.error(f'Transcode receipt endpoint failed: {e}', exc_info=True)
        return jsonify({'error': 'transcode receipt unavailable'}), 500


@app.route('/transcode-video/<job_id>/file', methods=['GET'])
def transcode_video_file(job_id):
    """Serve only a READY derivative whose receipt matches the source path.

    This is an internal ppt-service endpoint. The owning Next route performs
    public/member or private chapter authorization before proxying bytes.
    """
    try:
        try:
            parsed_job_id = str(uuid.UUID(job_id))
        except (ValueError, AttributeError):
            return jsonify({'error': 'invalid job id'}), 400
        if parsed_job_id != job_id:
            return jsonify({'error': 'invalid job id'}), 400
        src = request.args.get('path', '')
        if not isinstance(src, str) or not src or not os.path.exists(src):
            return jsonify({'error': 'path required'}), 400
        abs_src = os.path.realpath(src)
        if not _path_under_allowed_root(abs_src):
            return jsonify({'error': 'path outside upload root'}), 403
        receipt = _read_transcode_receipt(_transcode_receipt_path(abs_src, job_id))
        if (
            receipt.get('status') != 'READY'
            or receipt.get('jobId') != job_id
            or receipt.get('source_path') != abs_src
            or receipt.get('source_size') != os.path.getsize(abs_src)
            or receipt.get('source_sha256') != _file_sha256(abs_src)
        ):
            return jsonify({'error': 'transcode derivative not ready'}), 409
        derived_path = os.path.realpath(receipt.get('derived_path', ''))
        safe_root = os.path.realpath(TRANSCODE_DATA_ROOT)
        if (
            not derived_path.startswith(safe_root + os.sep)
            or derived_path == abs_src
            or not os.path.isfile(derived_path)
            or os.path.getsize(derived_path) != receipt.get('derived_size')
            or _file_sha256(derived_path) != receipt.get('derived_sha256')
        ):
            return jsonify({'error': 'transcode derivative invalid'}), 409
        return send_file(derived_path, mimetype='video/mp4', conditional=True)
    except FileNotFoundError:
        return jsonify({'error': 'transcode receipt not found'}), 404
    except Exception as e:
        log.error(f'Transcode derivative endpoint failed: {e}', exc_info=True)
        return jsonify({'error': 'transcode derivative unavailable'}), 500


@app.route('/compress-pptx', methods=['POST'])
def compress_pptx():
    """Recompress a slide-content .pptx in place by downsampling oversized
    embedded images.

    Body: {"path": "/app/public/uploads/slide-content/.../file.pptx"}

    What we touch:
      - For every image in `ppt/media/*.{png,jpg,jpeg}` larger than 500 KB OR
        wider than 1920px, downscale to max 1920px wide using Pillow Lanczos
        and re-encode as JPEG quality 85 with EXIF stripped.
      - Repack the resulting zip with zlib compression level 9.

    Path safety: the absolute realpath must live under SLIDE_CONTENT_ROOT.
    Without this guard a caller could pass /etc/passwd and we'd happily
    truncate it.

    Like the video transcoder: in-place atomic replace ONLY when the
    output is actually smaller. If the rewrite ends up larger (already-
    optimized deck, mostly-text slides) we keep the original — never
    destroy data.

    Body shape mirrors /transcode-video so the Node integration in
    src/app/api/chapters/[chapterId]/slide-content/[slideId]/upload/route.ts
    can reuse the same response handling.
    """
    try:
        payload = request.get_json(silent=True) or {}
        src = payload.get('path', '')
        if not isinstance(src, str) or not src:
            return jsonify({'error': 'path required'}), 400

        if not os.path.exists(src):
            return jsonify({'error': f'file not found: {src}'}), 404

        # Path-injection guard: same shape as transcode-video.
        abs_src = os.path.realpath(src)
        if not _path_under_allowed_root(abs_src):
            return jsonify({'error': 'path outside upload root'}), 403

        # Sanity: only operate on .pptx files
        if not abs_src.lower().endswith('.pptx'):
            return jsonify({'error': 'only .pptx files are supported'}), 400

        original_size = os.path.getsize(abs_src)

        import zipfile
        from PIL import Image, ImageOps  # Pillow (already a python-pptx dep)

        IMG_BYTE_THRESHOLD = 500 * 1024     # 500 KB — anything larger is suspicious
        MAX_IMG_WIDTH = 1920                # Common 1080p projector width
        JPEG_QUALITY = 85                   # Photoshop "high" — visually transparent

        tmp_out = abs_src + '.compressed.pptx'
        compressed_count = 0

        with zipfile.ZipFile(abs_src, 'r') as zin:
            with zipfile.ZipFile(
                tmp_out, 'w',
                compression=zipfile.ZIP_DEFLATED,
                compresslevel=9,
            ) as zout:
                for item in zin.infolist():
                    raw = zin.read(item.filename)

                    # Only process media images. Other entries get repacked
                    # as-is (still benefits from the level-9 recompression).
                    is_media_image = (
                        item.filename.startswith('ppt/media/')
                        and item.filename.lower().endswith(
                            ('.png', '.jpg', '.jpeg')
                        )
                    )

                    if is_media_image and (
                        len(raw) > IMG_BYTE_THRESHOLD
                        or _image_too_wide(raw, MAX_IMG_WIDTH)
                    ):
                        try:
                            new_bytes = _downsample_image(
                                raw, MAX_IMG_WIDTH, JPEG_QUALITY,
                            )
                            if new_bytes and len(new_bytes) < len(raw):
                                # Strip EXIF + ensure JPEG output even if
                                # source was PNG. Keep extension as-is so
                                # PowerPoint's relationship XML isn't broken.
                                zout.writestr(item.filename, new_bytes)
                                compressed_count += 1
                                continue
                        except Exception as img_err:
                            log.warning(
                                f'Image compress failed for {item.filename}: '
                                f'{img_err}'
                            )
                            # Fall through to verbatim copy.

                    zout.writestr(item, raw)

        new_size = os.path.getsize(tmp_out)
        if new_size >= original_size:
            os.remove(tmp_out)
            log.info(
                f'Skipping pptx compress swap — output not smaller '
                f'({new_size} >= {original_size}): {abs_src}'
            )
            return jsonify({
                'compressed': False,
                'reason': 'compressed size not smaller than original',
                'original_size': original_size,
                'new_size': new_size,
                'images_processed': compressed_count,
            })

        os.replace(tmp_out, abs_src)
        reduction_pct = round((1 - new_size / original_size) * 100, 1)
        log.info(
            f'Compressed pptx {abs_src}: {original_size} -> {new_size} '
            f'({reduction_pct}% smaller, {compressed_count} images downsampled)'
        )
        return jsonify({
            'compressed': True,
            'original_size': original_size,
            'new_size': new_size,
            'reduction_pct': reduction_pct,
            'images_processed': compressed_count,
        })

    except Exception as e:
        log.error(f'Compress-pptx endpoint failed: {e}', exc_info=True)
        return jsonify({'error': str(e)}), 500


def _image_too_wide(img_bytes, max_width):
    """Return True if the image's width exceeds max_width.

    Used as a cheap pre-check so we only recompress images that actually
    need downsampling (avoids re-encoding already-small thumbnails).
    """
    try:
        from PIL import Image
        import io
        with Image.open(io.BytesIO(img_bytes)) as im:
            return im.width > max_width
    except Exception:
        return False


def _downsample_image(img_bytes, max_width, quality):
    """Downscale + re-encode an image as JPEG.

    Returns the new bytes, or None on failure. Strips EXIF and converts
    palette/transparent images to RGB on a white background (PowerPoint
    handles JPEG everywhere; PNG transparency in slide media is rare).
    """
    from PIL import Image, ImageOps
    import io
    with Image.open(io.BytesIO(img_bytes)) as im:
        # Apply EXIF rotation then strip metadata.
        im = ImageOps.exif_transpose(im)

        # Resize if wider than the cap (keep aspect ratio).
        if im.width > max_width:
            ratio = max_width / float(im.width)
            new_size = (max_width, max(1, int(im.height * ratio)))
            im = im.resize(new_size, Image.Resampling.LANCZOS)

        # JPEG can't carry alpha — flatten onto white if needed.
        if im.mode in ('RGBA', 'LA', 'P'):
            background = Image.new('RGB', im.size, (255, 255, 255))
            if im.mode == 'P':
                im = im.convert('RGBA')
            background.paste(im, mask=im.split()[-1] if 'A' in im.mode else None)
            im = background
        elif im.mode != 'RGB':
            im = im.convert('RGB')

        out = io.BytesIO()
        im.save(out, format='JPEG', quality=quality, optimize=True)
        return out.getvalue()


@app.route('/countdown-video', methods=['POST'])
def countdown_video():
    """
    Create a countdown-overlay video from a photo or video.
    - Video: trim to duration + overlay countdown timer
    - Photo: create a video from still image + overlay countdown timer
    Supports timer style, position, size, shape, bar options.
    """
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file'}), 400

        file = request.files['file']
        duration = int(request.form.get('duration', 30))
        ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''

        video_exts = ('mp4', 'avi', 'mov', 'webm', 'mkv')
        image_exts = ('png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp')
        if ext not in video_exts + image_exts:
            return jsonify({'error': f'Unsupported format: {ext}'}), 400

        is_image = ext in image_exts

        # Timer options from form
        timer_style = request.form.get('timer_style', 'countdown')
        timer_position = request.form.get('timer_position', 'bottom-right')
        timer_size = request.form.get('timer_size', 'large')
        timer_bar = request.form.get('timer_bar', 'yes')
        timer_shape = request.form.get('timer_shape', 'rectangle')
        timer_boxsize = request.form.get('timer_boxsize', 'big')

        log.info(f"Countdown video: is_image={is_image}, duration={duration}, style={timer_style}, pos={timer_position}, size={timer_size}, bar={timer_bar}, shape={timer_shape}, boxsize={timer_boxsize}")

        import imageio_ffmpeg
        ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()

        # Save uploaded file
        unique_id = uuid.uuid4().hex[:8]
        orig_name = f"orig_{unique_id}_{file.filename}"
        orig_path = os.path.join(UPLOADS_DIR, orig_name)
        file.save(orig_path)

        # Output path
        output_name = f"countdown_{unique_id}.mp4"
        output_path = os.path.join(UPLOADS_DIR, output_name)

        # Font size
        fontsize_map = {'small': 48, 'medium': 90, 'large': 140}
        fontsize = fontsize_map.get(timer_size, 140)

        # Box size
        boxsize_map = {'compact': 100, 'normal': 150, 'big': 200, 'huge': 280}
        box_dim = boxsize_map.get(timer_boxsize, 200)

        # Position config
        pos_map = {
            'top-left':     {'bx': '0',               'by': '0'},
            'top-right':    {'bx': f'iw-{box_dim}',   'by': '0'},
            'bottom-left':  {'bx': '0',               'by': f'ih-{box_dim}'},
            'bottom-right': {'bx': f'iw-{box_dim}',   'by': f'ih-{box_dim}'},
        }
        pos = pos_map.get(timer_position, pos_map['bottom-right'])

        # Text position centered in box
        if 'right' in timer_position:
            tx = f'w-{box_dim}+({box_dim}-tw)/2'
        else:
            tx = f'({box_dim}-tw)/2'
        if 'bottom' in timer_position:
            ty = f'h-{box_dim}+({box_dim}-th)/2'
        else:
            ty = f'({box_dim}-th)/2'

        # Timer text expression
        if timer_style == 'countdown':
            text_expr = f"'%{{eif\\:{duration}-t\\:d}}'"
        elif timer_style == 'countup':
            text_expr = "'%{eif\\:t\\:d}'"
        else:
            text_expr = None

        # Build ffmpeg filters
        filters = []

        # Progress bar at bottom
        if timer_bar == 'yes':
            filters.append(f"drawbox=x=0:y=ih-16:w=iw*(1-t/{duration}):h=16:color=red@0.9:t=fill")

        if text_expr:
            # Background shape for timer
            if timer_shape == 'rectangle':
                filters.append(f"drawbox=x={pos['bx']}:y={pos['by']}:w={box_dim}:h={box_dim}:color=black@0.9:t=fill")
            elif timer_shape == 'circle':
                r = box_dim // 2
                cx = f"iw-{r}" if 'right' in timer_position else str(r)
                cy = f"ih-{r}" if 'bottom' in timer_position else str(r)
                filters.append(
                    f"geq=lum='if(lte((X-({cx}))*(X-({cx}))+(Y-({cy}))*(Y-({cy})),{r}*{r}),16,lum(X,Y))':"
                    f"cb='if(lte((X-({cx}))*(X-({cx}))+(Y-({cy}))*(Y-({cy})),{r}*{r}),128,cb(X,Y))':"
                    f"cr='if(lte((X-({cx}))*(X-({cx}))+(Y-({cy}))*(Y-({cy})),{r}*{r}),128,cr(X,Y))'"
                )
            elif timer_shape == 'rounded':
                filters.append(f"drawbox=x={pos['bx']}:y={pos['by']}:w={box_dim}:h={box_dim}:color=black@0.9:t=fill")
            # 'none' = no background shape

            # Countdown text
            filters.append(f"drawtext=text={text_expr}:fontsize={fontsize}:fontcolor=white:x={tx}:y={ty}")

        timer_filter = ','.join(filters) if filters else None

        # Build ffmpeg command
        if is_image:
            # Image → video: loop the image for duration seconds
            cmd = [
                ffmpeg_bin, '-y',
                '-loop', '1',
                '-i', orig_path,
                '-t', str(duration),
                '-r', '30',
            ]
        else:
            # Video: trim to duration
            cmd = [
                ffmpeg_bin, '-y',
                '-i', orig_path,
                '-t', str(duration),
            ]

        if timer_filter:
            cmd += ['-vf', timer_filter]

        cmd += [
            '-c:v', 'libx264',
            '-preset', 'fast',
            '-pix_fmt', 'yuv420p',
            '-movflags', '+faststart',
        ]

        if is_image:
            # No audio for images
            cmd += ['-an']
        else:
            cmd += ['-c:a', 'aac']

        cmd.append(output_path)

        log.info(f"Running ffmpeg: {' '.join(cmd)}")
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=300)

        if result.returncode != 0:
            log.error(f"ffmpeg failed: {result.stderr}")
            # Try cleanup
            if os.path.exists(orig_path):
                os.remove(orig_path)
            return jsonify({'error': f'Video processing failed: {result.stderr[:200]}'}), 500

        # Clean up original
        if os.path.exists(orig_path):
            os.remove(orig_path)

        file_size = os.path.getsize(output_path)
        log.info(f"Countdown video created: {output_name} ({file_size} bytes)")

        return jsonify({
            'filename': output_name,
            'path': output_path,
            'url': f'/static/uploads/{output_name}',
            'duration': duration,
            'is_image_source': is_image,
            'file_size': file_size,
        })

    except Exception as e:
        log.error(f"Countdown video error: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/templates')
def get_templates():
    """Return available template names."""
    return jsonify({'templates': list(TEMPLATE_MAP.keys())})


# ── Meeting Builder Routes ───────────────────────────────────────

@app.route('/quick-add')
def quick_add():
    """Quick Add page — pick name, pick slide, add cards."""
    return render_template('quick_add.html')


@app.route('/quick-add/names')
def quick_add_names():
    """Extract all unique names from existing meeting data."""
    names = set()
    if os.path.exists(MEETING_DATA_FILE):
        with open(MEETING_DATA_FILE, 'r', encoding='utf-8') as f:
            data = json.load(f)
        for slide_id, slide_data in data.get('slides', {}).items():
            # Direct name fields
            for key in ('name', 'sponsor_name', 'next_presenter'):
                val = slide_data.get(key, '')
                if val and isinstance(val, str) and val.strip():
                    names.add(val.strip())
            # Names inside _cards
            for card in slide_data.get('_cards', []):
                if isinstance(card, dict):
                    for key in ('name', 'sponsor_name', 'next_presenter'):
                        val = card.get(key, '')
                        if val and isinstance(val, str) and val.strip():
                            names.add(val.strip())
            # Names inside person lists (people, visitors)
            for key in ('people', 'visitors'):
                items = slide_data.get(key, [])
                if isinstance(items, list):
                    for item in items:
                        if isinstance(item, dict):
                            for nk in ('name', 'visitor_name'):
                                val = item.get(nk, '')
                                if val and isinstance(val, str) and val.strip():
                                    names.add(val.strip())
    sorted_names = sorted(names, key=str.lower)
    return jsonify({'names': sorted_names})


@app.route('/meeting-config')
def meeting_config():
    """Return the full 52-slide meeting config."""
    return jsonify({'slides': MEETING_SLIDES})


@app.route('/slide-schemas')
def slide_schemas():
    """Return field schemas for every slide in MEETING_SLIDES.

    Filtering by slideType (DATA_DRIVEN vs DESIGNATION vs RULES_BASED) lives
    in src/lib/ppt-slides.ts on the Next.js side and is the frontend's
    responsibility — Python doesn't carry that classification.
    """
    data = [
        {
            'id': s['id'],
            'label': s['label'],
            'section': s.get('section', ''),
            # DESIGNATION-driven slides intentionally omit `template` in
            # meeting_config (their template is supplied by RoleSlideMapping
            # at render time). Use .get() so the schema endpoint serializes
            # them as null rather than KeyError'ing.
            'template': s.get('template'),
            'fields': s.get('fields', []),
            'multi': s.get('multi', False),
            'recurring_group': s.get('recurring_group', None),
        }
        for s in MEETING_SLIDES
    ]
    return jsonify({'data': data})


@app.route('/meeting-data', methods=['GET'])
def get_meeting_data():
    """Load saved meeting data."""
    if os.path.exists(MEETING_DATA_FILE):
        with open(MEETING_DATA_FILE, 'r', encoding='utf-8') as f:
            return jsonify(json.load(f))
    return jsonify({'slides': {}})


@app.route('/meeting-data', methods=['POST'])
def save_meeting_data():
    """Save meeting data to JSON file."""
    try:
        data = request.get_json()
        if not data:
            return jsonify({'error': 'No data'}), 400

        data['last_saved'] = __import__('datetime').datetime.now().isoformat()

        with open(MEETING_DATA_FILE, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=2, ensure_ascii=False)

        return jsonify({'status': 'saved'})
    except Exception as e:
        log.error(f"Save failed: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/generate-full', methods=['POST'])
def generate_full():
    """Generate full meeting PPT from saved data."""
    cleanup_old_downloads()
    try:
        payload = request.get_json() or {}
        unique_id = uuid.uuid4().hex[:8]
        prefix = _format_chapter_filename_prefix(payload.get('chapter_name') or payload.get('chapter', {}).get('name'))
        filename = f'{prefix}_Meeting_{unique_id}.pptx'
        output_path = os.path.join(DOWNLOADS_DIR, filename)

        result = generate_full_deck(payload, output_path)

        log.info(f"Full meeting PPT generated: {filename} ({result.slides_count} slides)")
        return jsonify({
            'url': f'/static/downloads/{filename}',
            'filename': filename,
            'slides_count': result.slides_count,
            'slide_keys': result.slide_keys,
            'warnings': generation_warnings(result, report_cutoff=payload.get('report_cutoff')),
        })

    except NoRenderableSlidesError as e:
        return jsonify({'error': str(e)}), 400
    except Exception as e:
        import traceback
        tb = traceback.format_exc()
        log.error(f"Full generation failed: {e}\n{tb}")
        return jsonify({'error': str(e), 'traceback': tb}), 500


@app.route('/generate-presentation', methods=['POST'])
def generate_presentation():
    """Generate a custom presentation deck from JSON payload."""
    cleanup_old_downloads()
    try:
        from pptx import Presentation
        from pptx.util import Inches
        from master_layout import render_chrome, render_elements, _render_background

        payload = request.get_json() or {}
        slides = payload.get('slides', [])
        asset_lookup = payload.get('asset_lookup') or {}
        chapter_theme = payload.get('chapter_theme')

        if not slides:
            return jsonify({'error': 'No slides in presentation'}), 400

        theme_path = os.path.join(os.path.dirname(__file__), 'static', 'assets', 'kronos_theme.pptx')
        if os.path.exists(theme_path):
            prs = Presentation(theme_path)
            while len(prs.slides) > 0:
                rId = prs.slides._sldIdLst[0].rId
                prs.part.drop_rel(rId)
                del prs.slides._sldIdLst[0]
            bni_layout = prs.slide_layouts[11] if len(prs.slide_layouts) > 11 else prs.slide_layouts[0]
            blank_layout = prs.slide_layouts[6] if len(prs.slide_layouts) > 6 else prs.slide_layouts[0]
        else:
            prs = Presentation()
            prs.slide_width = Inches(13.333)
            prs.slide_height = Inches(7.5)
            bni_layout = prs.slide_layouts[6]
            blank_layout = prs.slide_layouts[6]

        # BASE_LAYOUT only (no-op otherwise): theme chrome into the base layouts.
        apply_theme_to_base(prs, chapter_theme, asset_lookup)

        with theme_build_context(chapter_theme):
            for s in slides:
                # Check if this slide needs a custom blank canvas or BNI theme chrome
                bg_info = s.get('background') or {}
                master_doc = s.get('masterLayoutDocument')
                if master_doc and isinstance(master_doc, dict):
                    master_bg = master_doc.get('background') or {}
                    if master_bg.get('type') == 'image' or (master_bg.get('type') == 'color' and master_bg.get('value', '').upper() not in ['#FFFFFF', '#FFF', '']):
                        chosen_layout = blank_layout
                    else:
                        chosen_layout = bni_layout
                elif bg_info.get('type') == 'image' or (bg_info.get('type') == 'color' and bg_info.get('value', '').upper() not in ['#FFFFFF', '#FFF', '']):
                    chosen_layout = blank_layout
                else:
                    chosen_layout = bni_layout

                slide = prs.slides.add_slide(chosen_layout)

                # 1. Apply MasterLayout chrome if provided
                if master_doc and isinstance(master_doc, dict):
                    render_chrome(slide, master_doc, asset_lookup)
                elif s.get('background'):
                    # Apply custom slide background
                    _render_background(slide, s['background'], asset_lookup)

                # 2. Apply custom slide elements (in array / Z-order)
                elements = s.get('elements', [])
                if isinstance(elements, list) and elements:
                    render_elements(slide, elements, asset_lookup)

        # BASE_LAYOUT only (no-op otherwise): recolour / re-font from the palette.
        apply_theme_palette(prs, chapter_theme)
        add_page_numbers(prs, chapter_theme, asset_lookup)

        unique_id = uuid.uuid4().hex[:8]
        filename = f'BNI_Presentation_{unique_id}.pptx'
        output_path = os.path.join(DOWNLOADS_DIR, filename)
        prs.save(output_path)

        log.info(f"Presentation PPT generated: {filename} ({len(prs.slides)} slides)")
        return jsonify({
            'url': f'/static/downloads/{filename}',
            'filename': filename,
            'slides_count': len(prs.slides),
        })

    except Exception as e:
        import traceback
        tb = traceback.format_exc()
        log.error(f"Presentation generation failed: {e}\n{tb}")
        return jsonify({'error': str(e), 'traceback': tb}), 500


_POISONED_PUBLIC_RE = re.compile(r'^(?:/app(?:/public)?)?/uploads/(members|profile|slide-content)/')


def _resolve_media_path(url_path):
    """Resolve a browser-style URL path to an absolute filesystem path in the container.

    MAPPINGS:
      /uploads/members/...                          -> /app/public/uploads/members/...
      /uploads/profile/...                          -> /app/public/uploads/profile/...
      /uploads/slide-content/...                    -> /app/public/uploads/slide-content/...
      /uploads/...                                  -> /app/uploads/...
      /member-photos/...                            -> /app/public/member-photos/...
      Already-absolute /app/... paths               -> unchanged (from stale meeting-data)
    """
    if not url_path or not isinstance(url_path, str):
        return url_path
    if _POISONED_PUBLIC_RE.match(url_path):
        rel = re.sub(r'^/app(?:/public)?', '', url_path)
        return '/app/public' + rel
    if url_path.startswith('/uploads/members/') or \
       url_path.startswith('/uploads/profile/') or \
       url_path.startswith('/uploads/slide-content/'):
        return '/app/public' + url_path
    if url_path.startswith('/uploads/'):
        return '/app' + url_path
    if url_path.startswith('/member-photos/'):
        return '/app/public' + url_path
    return url_path


def _resolve_media_paths_deep(obj):
    """Recursively walk obj and resolve URL-style photo paths to container paths."""
    if isinstance(obj, str):
        return _resolve_media_path(obj)
    if isinstance(obj, list):
        return [_resolve_media_paths_deep(item) for item in obj]
    if isinstance(obj, dict):
        return {k: _resolve_media_paths_deep(v) for k, v in obj.items()}
    return obj


@app.route('/rnt-swap', methods=['POST'])
def rnt_swap():
    """Swap 1-2-1s, Referrals, and CEUs numbers in an uploaded PPTX deck.

    Accepts:
      - multipart/form-data:
          - 'file': uploaded .pptx file
          - 'stats': JSON string of { exactMemberName: { oneToOnes, referrals, ceus } }
      - application/json:
          - 'path': path to .pptx file on disk
          - 'stats': dictionary of { exactMemberName: { oneToOnes, referrals, ceus } }

    Returns:
      - JSON summary with:
          {
            "status": "ok",
            "url": "/static/downloads/<filename>",
            "filename": "<filename>",
            "swapped": [...],
            "notFound": [...],
            "unchanged": [...],
            "duplicates": [...],
            "slidesSkipped": [...]
          }
    """
    cleanup_old_downloads()
    try:
        from io import BytesIO
        from rnt_swap import swap_rnt_numbers

        unique_id = uuid.uuid4().hex[:8]
        out_filename = f"Rnt_Swapped_{unique_id}.pptx"
        output_path = os.path.join(DOWNLOADS_DIR, out_filename)

        member_stats = {}
        input_file = None

        if request.is_json:
            body = request.get_json(silent=True) or {}
            src_path = body.get('path') or body.get('file_path')
            if not src_path or not os.path.exists(src_path):
                return jsonify({'error': f'Invalid file path: {src_path}'}), 400
            input_file = src_path
            member_stats = body.get('stats') or {}
        elif 'file' in request.files:
            file_obj = request.files['file']
            if not file_obj.filename.lower().endswith('.pptx'):
                return jsonify({'error': 'Only .pptx files are supported'}), 400
            input_file = BytesIO(file_obj.read())
            raw_stats = request.form.get('stats')
            if raw_stats:
                try:
                    member_stats = json.loads(raw_stats)
                except Exception as ex:
                    return jsonify({'error': f'Invalid JSON in stats parameter: {ex}'}), 400
            elif 'stats' in request.files:
                try:
                    member_stats = json.load(request.files['stats'])
                except Exception as ex:
                    return jsonify({'error': f'Invalid JSON in stats file: {ex}'}), 400
        else:
            return jsonify({'error': 'No presentation file provided'}), 400

        if not isinstance(member_stats, dict):
            return jsonify({'error': 'stats must be a JSON object mapping member names to stats'}), 400

        summary = swap_rnt_numbers(input_file, member_stats, output_path=output_path)

        if request.args.get('download') == '1' or 'as_attachment' in request.args:
            resp = send_file(
                output_path,
                mimetype='application/vnd.openxmlformats-officedocument.presentationml.presentation',
                as_attachment=True,
                download_name=out_filename,
            )
            resp.headers['X-Rnt-Swap-Summary'] = json.dumps(summary)
            return resp

        return jsonify({
            'status': 'ok',
            'url': f'/static/downloads/{out_filename}',
            'filename': out_filename,
            **summary,
        })
    except Exception as e:
        log.error(f"rnt-swap failed: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/preview-slide', methods=['POST'])
def preview_slide():
    """Generate a PNG preview of a single slide using LibreOffice headless.

    Payload:
      slideKey      – ID of the slide (matches MEETING_SLIDES[*].id)
      data          – slide data dict (from meeting-data or SlideDefinition.config)
      customSlideDef – optional {template, label, fields} for custom slides
    """
    import subprocess
    import shutil

    try:
        payload = request.get_json(silent=True) or {}
        slide_key = payload.get('slideKey', '')
        slide_data = payload.get('data') or {}
        custom_def = payload.get('customSlideDef')
        # Chapter branding: same chapter_id/kronos_chapter_id/resolved_layouts
        # contract as /generate-full, so this single-slide preview matches
        # what the chapter will actually get in their real downloaded deck
        # (falls back to Kronos's baked theme otherwise, regardless of the
        # chapter previewing it).
        chapter_id = payload.get('chapter_id')
        kronos_chapter_id = payload.get('kronos_chapter_id')
        resolved_layouts = payload.get('resolved_layouts') or {}
        resolved_document = payload.get('resolved_document')
        asset_lookup = payload.get('asset_lookup') or {}
        # Optional ChapterThemePayload. Absent / LEGACY previews are unchanged.
        chapter_theme = payload.get('chapter_theme')
        # An omitted field is the legacy preview contract.  Keep it distinct
        # from an explicit empty selection so the renderer can preserve its
        # legacy resolved-layout behavior where required.
        linked_layout_keys = (
            payload.get('linked_layout_keys')
            if 'linked_layout_keys' in payload
            else None
        )

        if resolved_document and slide_key and slide_key not in resolved_layouts:
            resolved_layouts[slide_key] = resolved_document

        if not isinstance(slide_data, dict):
            slide_data = {}

        # Resolve the slide definition
        if custom_def and isinstance(custom_def, dict):
            slide_def = {
                'id': slide_key,
                'label': custom_def.get('label', slide_key),
                'template': custom_def.get('template', 'title_only'),
                'fields': custom_def.get('fields', []),
                'section': 'Custom',
            }
        else:
            slide_def = next((s for s in MEETING_SLIDES if s['id'] == slide_key), None)
            if not slide_def:
                return jsonify({'error': f'Unknown slide: {slide_key}'}), 404

        template = slide_data.get('_template_key') or slide_def.get('template')
        if not template:
            return jsonify({'error': 'Cannot determine slide template'}), 400

        # Apply config defaults (same logic as generate-full)
        for field in slide_def.get('fields', []):
            key = field['key']
            if key not in slide_data or not slide_data[key]:
                default = field.get('default', '')
                if default:
                    slide_data[key] = default
            if field.get('type') in ('stat_list', 'person_list', 'slot_list'):
                defaults_list = field.get('defaults')
                if defaults_list and not slide_data.get(key):
                    slide_data[key] = list(defaults_list)

        # For multi-card slides use the first card's data for the preview
        if '_cards' in slide_data:
            cards = slide_data.get('_cards', [])
            slide_data = dict(cards[0]) if cards and isinstance(cards[0], dict) else {}

        # Some fields arrive as JSON-encoded strings (e.g. people list from meeting-data).
        for k, v in list(slide_data.items()):
            if isinstance(v, str) and len(v) > 1 and v[0] in ('[', '{'):
                try:
                    slide_data[k] = json.loads(v)
                except (json.JSONDecodeError, ValueError):
                    pass

        # Convert URL-style photo paths to absolute container filesystem paths.
        slide_data = _resolve_media_paths_deep(slide_data)

        slides_config = [{'template': template, 'data': slide_data, '_origin_id': slide_key}]

        # Cache key must include chapter identity + the resolved layout —
        # otherwise two different chapters previewing the same slide_key
        # with the same data would silently share one chapter's cached PNG.
        cache_key = hashlib.md5(
            json.dumps(
                {
                    'slides_config': slides_config,
                    'chapter_id': chapter_id,
                    'kronos_chapter_id': kronos_chapter_id,
                    'resolved_layouts': resolved_layouts,
                    'asset_lookup': asset_lookup,
                    'linked_layout_keys': linked_layout_keys,
                    'chapter_theme': chapter_theme,
                },
                sort_keys=True,
                default=str,
            ).encode()
        ).hexdigest()

        with _preview_cache_lock:
            if cache_key in _preview_cache:
                from flask import Response as _Resp
                return _Resp(_preview_cache[cache_key], mimetype='image/png')

        tmp_dir = tempfile.mkdtemp(prefix='ppt_preview_')
        try:
            pptx_path = os.path.join(tmp_dir, 'preview.pptx')
            theme_kwargs = {'chapter_theme': chapter_theme} if chapter_theme is not None else {}
            build_full_presentation(
                slides_config, pptx_path,
                chapter_id=chapter_id, kronos_chapter_id=kronos_chapter_id,
                resolved_layouts=resolved_layouts, asset_lookup=asset_lookup,
                linked_layout_keys=linked_layout_keys, **theme_kwargs,
            )

            png_dir = os.path.join(tmp_dir, 'png')
            os.makedirs(png_dir, exist_ok=True)

            lo_profile = f"file:///tmp/lo_profile_{uuid.uuid4().hex}"
            result = subprocess.run(
                [
                    'soffice', '--headless', '--norestore',
                    f'-env:UserInstallation={lo_profile}',
                    '--convert-to', 'png:impress_png_Export',
                    '--outdir', png_dir,
                    pptx_path,
                ],
                capture_output=True,
                text=True,
                timeout=120,
            )
            if result.returncode != 0:
                log.error(f'LibreOffice failed (rc={result.returncode}): {result.stderr}')
                return jsonify({'error': 'Slide rendering failed', 'detail': result.stderr}), 500

            png_files = sorted(f for f in os.listdir(png_dir) if f.endswith('.png'))
            if not png_files:
                log.error(f'LibreOffice produced no PNG files. stderr: {result.stderr}')
                return jsonify({'error': 'Rendering produced no image'}), 500

            png_path = os.path.join(png_dir, png_files[0])
            with open(png_path, 'rb') as fh:
                png_bytes = fh.read()

        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)

        with _preview_cache_lock:
            if len(_preview_cache) >= _PREVIEW_CACHE_MAX:
                _preview_cache.pop(next(iter(_preview_cache)))
            _preview_cache[cache_key] = png_bytes

        from flask import Response
        return Response(png_bytes, mimetype='image/png')

    except subprocess.TimeoutExpired:
        return jsonify({'error': 'Rendering timed out (>120 s)'}), 504
    except Exception as e:
        log.error(f'preview_slide failed: {e}', exc_info=True)
        return jsonify({'error': str(e)}), 500


@app.route('/preview-pptx-file', methods=['POST'])
def preview_pptx_file():
    """Convert an uploaded PPTX file into a PNG of its first slide."""
    import subprocess
    import shutil
    import tempfile
    import uuid
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file'}), 400
        file = request.files['file']
        tmp_dir = tempfile.mkdtemp(prefix='ppt_preview_file_')
        try:
            pptx_path = os.path.join(tmp_dir, 'input.pptx')
            file.save(pptx_path)
            png_dir = os.path.join(tmp_dir, 'png')
            os.makedirs(png_dir, exist_ok=True)

            lo_profile = f"file:///tmp/lo_profile_{uuid.uuid4().hex}"
            cmd = [
                'soffice', '--headless', '--norestore',
                f'-env:UserInstallation={lo_profile}',
                '--convert-to', 'png:impress_png_Export',
                '--outdir', png_dir,
                pptx_path
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            if result.returncode != 0:
                log.error(f'LibreOffice failed in preview_pptx_file: {result.stderr}')
                return jsonify({'error': 'Conversion failed', 'detail': result.stderr}), 500

            png_files = sorted(f for f in os.listdir(png_dir) if f.endswith('.png'))
            if not png_files:
                return jsonify({'error': 'No PNG produced'}), 500

            with open(os.path.join(png_dir, png_files[0]), 'rb') as fh:
                png_bytes = fh.read()

            from flask import Response
            return Response(png_bytes, mimetype='image/png')
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)
    except Exception as e:
        log.error(f'preview_pptx_file failed: {e}', exc_info=True)
        return jsonify({'error': str(e)}), 500


@dataclass(frozen=True)
class PptJobConfig:
    job_root: Path
    work_root: Path
    download_root: Path
    allowed_attachment_roots: tuple[Path, ...]
    queue_limit: int
    retention_seconds: int
    max_ready: int
    max_bytes: int
    min_free_bytes: int
    cleanup_interval_seconds: int


def _required_path(environ: Mapping[str, str], name: str) -> Path:
    raw = environ.get(name, '').strip()
    path = Path(raw)
    if not raw or not path.is_absolute():
        raise ValueError(f'{name} must be an absolute path')
    return path


def _required_int(environ: Mapping[str, str], name: str, *, minimum: int) -> int:
    raw = environ.get(name, '').strip()
    try:
        value = int(raw)
    except (TypeError, ValueError) as exc:
        raise ValueError(f'{name} must be an integer') from exc
    if value < minimum:
        raise ValueError(f'{name} must be at least {minimum}')
    return value


def load_ppt_job_config(environ: Mapping[str, str]) -> PptJobConfig:
    """Load the complete server-controlled job configuration."""
    roots_raw = environ.get('PPT_JOB_ALLOWED_ATTACHMENT_ROOTS', '')
    roots = tuple(Path(value.strip()) for value in roots_raw.split(',') if value.strip())
    if not roots or any(not root.is_absolute() for root in roots):
        raise ValueError('PPT_JOB_ALLOWED_ATTACHMENT_ROOTS must contain absolute paths')
    return PptJobConfig(
        job_root=_required_path(environ, 'PPT_JOB_ROOT'),
        work_root=_required_path(environ, 'PPT_JOB_WORK_ROOT'),
        download_root=_required_path(environ, 'PPT_JOB_DOWNLOAD_ROOT'),
        allowed_attachment_roots=roots,
        queue_limit=_required_int(environ, 'PPT_JOB_QUEUE_LIMIT', minimum=0),
        retention_seconds=_required_int(environ, 'PPT_JOB_RETENTION_SECONDS', minimum=1),
        max_ready=_required_int(environ, 'PPT_JOB_MAX_READY', minimum=1),
        max_bytes=_required_int(environ, 'PPT_JOB_MAX_BYTES', minimum=1),
        min_free_bytes=_required_int(environ, 'PPT_JOB_MIN_FREE_BYTES', minimum=0),
        cleanup_interval_seconds=_required_int(
            environ, 'PPT_JOB_CLEANUP_INTERVAL_SECONDS', minimum=1
        ),
    )


def build_ppt_job_manager(config: PptJobConfig) -> PptJobManager:
    """Construct, but do not start, the service's sole job manager."""
    return PptJobManager(
        JobStore(config.job_root),
        config.download_root,
        work_dir=config.work_root,
        allowed_attachment_roots=config.allowed_attachment_roots,
        queue_limit=config.queue_limit,
        max_age_seconds=config.retention_seconds,
        ready_ttl_seconds=config.retention_seconds,
        max_ready=config.max_ready,
        max_bytes=config.max_bytes,
        min_free_bytes=config.min_free_bytes,
        cleanup_interval_seconds=config.cleanup_interval_seconds,
    )


def register_ppt_job_routes(flask_app: Flask, manager: PptJobManager) -> None:
    """Bind the injected manager to one app without owning its lifecycle."""
    if 'ppt_job_manager' in flask_app.extensions:
        raise RuntimeError('PPT job routes are already configured')
    flask_app.extensions['ppt_job_manager'] = manager
    flask_app.register_blueprint(create_jobs_blueprint(manager))


def run_service(environ: Mapping[str, str] = os.environ) -> None:
    """Start the worker only in the executable service startup path."""
    from waitress import serve

    manager = build_ppt_job_manager(load_ppt_job_config(environ))
    register_ppt_job_routes(app, manager)
    manager.start()
    atexit.register(manager.stop, timeout=30)
    print("BNI PPT Maker running on http://127.0.0.1:5051")
    try:
        serve(app, host='0.0.0.0', port=5051, channel_timeout=120)
    finally:
        manager.stop(timeout=30)

if __name__ == '__main__':
    run_service()
