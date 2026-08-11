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
import logging
import hashlib
import threading

from flask import Flask, request, render_template, jsonify, send_file
from slide_templates import build_full_presentation, TEMPLATE_MAP
from meeting_config import MEETING_SLIDES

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


# Overflow chunks emitted by Node's distributeEvenly() are keyed
# f"{baseSlideId}__{n}" (n starting at 2). Python must render them
# alongside the base slide; meeting_config.py only knows the base IDs.
OVERFLOW_KEY_RE = re.compile(r'^(?P<base>.+)__(?P<idx>\d+)$')

_POISONED_PUBLIC_RE = re.compile(r'^(?:/app(?:/public)?)?/uploads/(members|profile|slide-content)/')


def _resolve_media_path(url_path):
    """Convert a URL-style upload path to an absolute container filesystem path.

    Mirrors the resolveAssetPaths() logic in src/app/api/ppt/route.ts so that
    /preview-slide renders photos correctly even though it reads meeting-data
    directly (without the Node-side path resolution that generate-full does).

      /uploads/(members|profile|slide-content)/... -> /app/public/uploads/...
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


def _collect_overflow_keys(slide_data, base_id):
    """Return overflow keys for base_id sorted by chunk index ascending."""
    matches = []
    for key in slide_data.keys():
        m = OVERFLOW_KEY_RE.match(key)
        if m and m.group('base') == base_id:
            matches.append((int(m.group('idx')), key))
    matches.sort(key=lambda x: x[0])
    return [k for _, k in matches]


def should_render_slide(slide_id, enabled):
    """Decide whether a slide_id should appear in the rendered deck.

    Modes:
    - Legacy (empty dict / None / non-dict input): render everything. This
      preserves backward compat with stale meeting-data.json files saved
      before Task C10 — those files often have an empty `enabled` dict
      because the manual /ppt-builder UI never populated it.
    - Strict (non-empty dict): only render slides explicitly marked True.
      Missing slide_ids are SKIPPED, not rendered. This closes the
      enabled-default leak documented in Task C10: the Node side now
      sends a complete dict for every SlideDefinition row, so any slide
      not in the dict is intentionally absent from the catalog and must
      not be rendered.

    Overflow chunks (`baseId__2`, `baseId__3`, …) inherit the base slide's
    enabled state — they are emitted at runtime by Node's distributeEvenly
    and are never present in the dict themselves.
    """
    if not isinstance(enabled, dict) or len(enabled) == 0:
        return True  # legacy: empty dict means "render all"
    if slide_id in enabled:
        return bool(enabled[slide_id])
    # Overflow chunk? Inherit the base id's flag.
    m = OVERFLOW_KEY_RE.match(slide_id)
    if m:
        base = m.group('base')
        if base in enabled:
            return bool(enabled[base])
    return False  # strict mode: unknown slide_id → skip


@app.route('/')
def index():
    return jsonify({'status': 'ok', 'service': 'BNI PPT Maker', 'templates': list(TEMPLATE_MAP.keys())})


@app.route('/health')
def health():
    return jsonify({'status': 'ok'})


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
        filename = f'BNI_Kronos_{unique_id}.pptx'
        output_path = os.path.join(DOWNLOADS_DIR, filename)

        build_full_presentation(slides_config, output_path)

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


def _transcode_video_in_background(abs_src):
    """Re-encode `abs_src` in place via ffmpeg. Runs in a daemon thread so the
    /transcode-video HTTP endpoint can return 202 immediately.

    The atomic os.replace() at the end means the file URL stays valid
    throughout — partial output never overwrites the original. If the
    encode is larger than the original (already-tiny clip), we keep the
    original.
    """
    try:
        original_size = os.path.getsize(abs_src)
        import imageio_ffmpeg, subprocess
        ffmpeg_bin = imageio_ffmpeg.get_ffmpeg_exe()
        tmp_out = abs_src + '.transcoded.mp4'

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
            return

        new_size = os.path.getsize(tmp_out)
        if new_size >= original_size:
            os.remove(tmp_out)
            log.info(
                f'Skipping swap — re-encode not smaller '
                f'({new_size} >= {original_size}): {abs_src}'
            )
            return

        # Atomic in-place replace — file URL stays valid throughout.
        os.replace(tmp_out, abs_src)
        reduction_pct = round((1 - new_size / original_size) * 100, 1)
        log.info(
            f'Background transcode complete {abs_src}: '
            f'{original_size} -> {new_size} ({reduction_pct}% smaller)'
        )
    except Exception as e:
        log.error(f'Background transcode crashed for {abs_src}: {e}', exc_info=True)


@app.route('/transcode-video', methods=['POST'])
def transcode_video():
    """Kick off a background re-encode and return 202 Accepted immediately.

    Body: {"path": "/app/public/uploads/slide-content/.../file.mp4"}

    C2 (2026-05-03): now async. The actual ffmpeg work runs in a daemon
    thread — the HTTP response returns within milliseconds so callers
    (Node upload route) don't block on multi-minute encodes for large
    files. The atomic os.replace() at the end guarantees the file URL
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

        # Hand off to the daemon thread and return immediately.
        threading.Thread(
            target=_transcode_video_in_background,
            args=(abs_src,),
            daemon=True,
            name=f'transcode-{os.path.basename(abs_src)}',
        ).start()

        return jsonify({
            'status': 'transcoding',
            'path': abs_src,
        }), 202

    except Exception as e:
        log.error(f'Transcode endpoint failed: {e}', exc_info=True)
        return jsonify({'error': str(e)}), 500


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
        slide_data = payload.get('slides', {})
        enabled = payload.get('enabled', {})

        # Chapter branding (MR-E, 2026-07-10): identity + resolved chrome for
        # this deck. Node resolves each slide's effective MasterLayout
        # document (per-slide override -> chapter's active snapshot -> null)
        # before calling us; we just thread it through to the renderer.
        chapter_id = payload.get('chapter_id')
        kronos_chapter_id = payload.get('kronos_chapter_id')
        resolved_layouts = payload.get('resolved_layouts') or {}
        asset_lookup = payload.get('asset_lookup') or {}

        # Merge custom slides from payload with base config
        custom_slides = payload.get('custom_slides', [])
        all_slides = list(MEETING_SLIDES)
        for cs in custom_slides:
            all_slides.append(cs)

        # Custom slides created via the slide-manager UI aren't in MEETING_SLIDES.
        # The Node layer sends them as `custom_slide_defs` (slideKey → template/
        # label/section/fields) so we can synthesise a slide_def and render them.
        # Without this, user-added slides silently drop from the deck.
        custom_defs = payload.get('custom_slide_defs', []) if isinstance(payload, dict) else []
        if isinstance(custom_defs, list):
            known_ids = {s['id'] for s in all_slides}
            for cd in custom_defs:
                if not isinstance(cd, dict):
                    continue
                cid = cd.get('id')
                if not cid or cid in known_ids:
                    continue
                all_slides.append({
                    'id': cid,
                    'label': cd.get('label', cid),
                    'section': cd.get('section', 'Custom'),
                    'template': cd.get('template') or 'title_only',
                    'fields': cd.get('fields', []),
                    'order': 10_000,  # falls back via slide_order logic below
                })

        # Prefer user's saved order from SlideDefinition.displayOrder (passed as
        # slide_order list). Slides not in slide_order fall back to MEETING_SLIDES.order
        # positioned after all known ones.
        slide_order = payload.get('slide_order', []) if isinstance(payload, dict) else []
        if isinstance(slide_order, list) and slide_order:
            order_index = {sid: i for i, sid in enumerate(slide_order)}
            # Slides not in slide_order go last, sorted by their config 'order' field
            all_slides.sort(key=lambda s: (order_index.get(s['id'], 10_000 + s.get('order', 999))))
        else:
            all_slides.sort(key=lambda s: s.get('order', 999))

        # ── Recurring groups: "set once, apply everywhere" ──
        # For each recurring_group, find the first slide with data and copy to all others
        recurring_groups = {}
        for slide_def in all_slides:
            group = slide_def.get('recurring_group')
            if group:
                if group not in recurring_groups:
                    recurring_groups[group] = []
                recurring_groups[group].append(slide_def['id'])

        for group, slide_ids in recurring_groups.items():
            # Find the first slide in this group that has user data
            source_data = None
            for sid in slide_ids:
                d = slide_data.get(sid, {})
                if not isinstance(d, dict):
                    continue
                if d and any(v for k, v in d.items() if k not in ('title',)):
                    source_data = d
                    break
            # Copy source data to all slides in the group
            if source_data:
                for sid in slide_ids:
                    existing = slide_data.get(sid, {})
                    if not isinstance(existing, dict):
                        slide_data[sid] = dict(source_data)
                    elif not any(v for k, v in existing.items() if k not in ('title',)):
                        slide_data[sid] = dict(source_data)

        slides_config = []
        for slide_def in all_slides:
            slide_id = slide_def['id']

            # Skip disabled slides (overflow chunks inherit the base's enabled
            # state). See should_render_slide() for the legacy-vs-strict mode
            # contract — Task C10 fixed the leak where missing slide_ids
            # silently rendered even when SlideDefinition.isEnabled was false.
            if not should_render_slide(slide_id, enabled):
                continue

            # DESIGNATION slides may intentionally omit `template` in
            # meeting_config — their template comes from RoleSlideMapping.templateKey
            # injected as `_template_key` on each emitted slide data dict.
            # Without .get() this KeyError'd whenever Node sent slide data for a
            # DESIGNATION slide whose meeting_config entry has no template
            # (e.g. slide_49b_silver_sponsor_video after the C13 conversion).
            default_template = slide_def.get('template')

            # Render base slide + any overflow chunks (__2, __3, …) emitted by
            # Node's distributeEvenly for roles whose assigned members exceed
            # maxPerSlide. Each chunk goes through the same processing as the base.
            rendered_ids = [slide_id] + _collect_overflow_keys(slide_data, slide_id)
            for render_id in rendered_ids:
                data = slide_data.get(render_id, {})
                if not isinstance(data, dict):
                    data = {}

                # Per-slide template override. DESIGNATION slides' RoleSlideMapping
                # can pick a different template (single_person, presenter_card,
                # sponsor_video_sequence, etc.) than the meeting_config default.
                # Node injects `_template_key` into each emitted slide data dict;
                # falls through to meeting_config's default when absent. Without
                # this the admin UI's per-mapping template picker is silently
                # ignored at render time — picker lies, users get wrong layout.
                template = data.get('_template_key') or default_template
                if not template:
                    # No static template AND Node sent no _template_key —
                    # typically a DESIGNATION slide whose role has no members
                    # assigned (or no role mapping at all). Skip silently
                    # rather than KeyError'ing further down — same effect as
                    # the slide being disabled.
                    continue

                # Handle multi-card slides
                if '_cards' in data:
                    cards = data['_cards']
                    # Check if this slide has person_list / committee_rows fields
                    person_field = next(
                        (f for f in slide_def.get('fields', [])
                         if f.get('type') in ('person_list', 'committee_rows')),
                        None
                    )

                    if person_field:
                        pkey = person_field['key']

                        if len(cards) == 1:
                            # New format: single card with JSON-encoded people list
                            card = dict(cards[0])
                            if isinstance(card.get(pkey), str):
                                try:
                                    card[pkey] = json.loads(card[pkey])
                                except (json.JSONDecodeError, TypeError):
                                    card[pkey] = []
                        else:
                            # Old format: multiple cards, each representing a person
                            # Merge them into a single card with a people list
                            people = []
                            for c in cards:
                                person = {}
                                for pf in (person_field.get('person_fields') or ['name', 'photo']):
                                    if c.get(pf):
                                        person[pf] = c[pf]
                                if person.get('name'):
                                    people.append(person)
                            card = {pkey: people}

                        # Apply defaults
                        for field in slide_def.get('fields', []):
                            key = field['key']
                            if key not in card or not card[key]:
                                default = field.get('default', '')
                                if default:
                                    card[key] = default
                            # list-form defaults (stat_list, person_list, slot_list): if caller didn't
                            # supply the list, fall back to the config-declared defaults array.
                            if field.get('type') in ('stat_list', 'person_list', 'slot_list'):
                                defaults_list = field.get('defaults')
                                if defaults_list and not card.get(key):
                                    card[key] = list(defaults_list)
                        slides_config.append({'template': template, 'data': card, '_origin_id': render_id})
                    else:
                        # Non-person slides: each card becomes its own slide
                        for card_data in cards:
                            card = dict(card_data)
                            for field in slide_def.get('fields', []):
                                key = field['key']
                                if key not in card or not card[key]:
                                    default = field.get('default', '')
                                    if default:
                                        card[key] = default
                                # list-form defaults (stat_list, person_list, slot_list): if caller didn't
                                # supply the list, fall back to the config-declared defaults array.
                                if field.get('type') in ('stat_list', 'person_list', 'slot_list'):
                                    defaults_list = field.get('defaults')
                                    if defaults_list and not card.get(key):
                                        card[key] = list(defaults_list)
                            slides_config.append({'template': template, 'data': card, '_origin_id': render_id})
                    continue

                # Apply defaults from config
                for field in slide_def.get('fields', []):
                    key = field['key']
                    if key not in data or not data[key]:
                        default = field.get('default', '')
                        if default:
                            data[key] = default
                    # list-form defaults (stat_list, person_list, slot_list): if caller didn't
                    # supply the list, fall back to the config-declared defaults array.
                    if field.get('type') in ('stat_list', 'person_list', 'slot_list'):
                        defaults_list = field.get('defaults')
                        if defaults_list and not data.get(key):
                            data[key] = list(defaults_list)

                # Convert textarea content for text_content template
                if template == 'text_content' and 'content' in data and isinstance(data['content'], str):
                    # Keep as string, the template handles splitting
                    pass

                # Convert textarea items for ethics template
                if template == 'ethics' and 'items' in data and isinstance(data['items'], str):
                    data['items'] = [line.strip() for line in data['items'].split('\n') if line.strip()]

                slides_config.append({'template': template, 'data': data, '_origin_id': render_id})

        if not slides_config:
            return jsonify({'error': 'No slides to generate'}), 400

        log.info(f"Generating full meeting PPT with {len(slides_config)} slides")

        unique_id = uuid.uuid4().hex[:8]
        filename = f'BNI_Kronos_Meeting_{unique_id}.pptx'
        output_path = os.path.join(DOWNLOADS_DIR, filename)

        prs = build_full_presentation(
            slides_config, output_path,
            chapter_id=chapter_id, kronos_chapter_id=kronos_chapter_id,
            resolved_layouts=resolved_layouts, asset_lookup=asset_lookup,
        )

        # R12-architecture: ordered slide_keys aligned 1:1 with prs.slides.
        # Node persists this on Chapter.lastDeckNumbering and serves it as
        # the authoritative numbering for /slide-manager — so the UI never
        # drifts from the actual deck again. Strip overflow suffixes (e.g.
        # `slide_X__2`) back to their base key so the cache groups every
        # rendered page under the SlideDefinition that owns it.
        raw_keys = list(getattr(prs, '_origin_keys', []))
        slide_keys = []
        for key in raw_keys:
            if isinstance(key, str) and '__' in key:
                slide_keys.append(key.split('__', 1)[0])
            else:
                slide_keys.append(key)

        log.info(f"Full meeting PPT generated: {filename} ({len(prs.slides)} slides)")
        return jsonify({
            'url': f'/static/downloads/{filename}',
            'filename': filename,
            'slides_count': len(prs.slides),
            'slide_keys': slide_keys,
        })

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

        if not slides:
            return jsonify({'error': 'No slides in presentation'}), 400

        prs = Presentation()
        prs.slide_width = Inches(13.333)
        prs.slide_height = Inches(7.5)
        blank_layout = prs.slide_layouts[6]

        for s in slides:
            slide = prs.slides.add_slide(blank_layout)

            # 1. Apply MasterLayout chrome if provided
            master_doc = s.get('masterLayoutDocument')
            if master_doc and isinstance(master_doc, dict):
                render_chrome(slide, master_doc, asset_lookup)
            elif s.get('background'):
                # Apply custom slide background
                _render_background(slide, s['background'], asset_lookup)

            # 2. Apply custom slide elements (in array / Z-order)
            elements = s.get('elements', [])
            if isinstance(elements, list) and elements:
                render_elements(slide, elements, asset_lookup)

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
            build_full_presentation(
                slides_config, pptx_path,
                chapter_id=chapter_id, kronos_chapter_id=kronos_chapter_id,
                resolved_layouts=resolved_layouts, asset_lookup=asset_lookup,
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


if __name__ == '__main__':
    from waitress import serve
    print("BNI PPT Maker running on http://127.0.0.1:5051")
    serve(app, host='0.0.0.0', port=5051, channel_timeout=120)
