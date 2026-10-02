"""
Per-member intro media preparation for the Weekly Presentation slide.

Produces a single mp4 that fills the slide's timer exactly, from one of:
  - the member's uploaded product/service video (trimmed to timer length), or
  - the member's product photos (1-8) stitched into a crossfaded slideshow.

Output is cached under a content-hash filename so repeat renders are free
and edits to the source media invalidate automatically.
"""

import hashlib
import logging
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

import imageio_ffmpeg

log = logging.getLogger(__name__)

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

PANEL_W = 1280
PANEL_H = 720
CROSSFADE_MAX = 0.3
FFMPEG_TIMEOUT = 180

_SCALE_PAD = (
    f"scale={PANEL_W}:{PANEL_H}:force_original_aspect_ratio=decrease,"
    f"pad={PANEL_W}:{PANEL_H}:(ow-iw)/2:(oh-ih)/2:color=black,"
    f"setsar=1"
)


def _even(value: float) -> int:
    """Round a pixel edge down to a positive value libx264 can encode."""
    return max(2, int(value) // 2 * 2)


def _target_dimensions(target_width: Optional[float], target_height: Optional[float]) -> tuple[int, int]:
    """Return a max-1280 even frame for a saved PPT media region.

    Width and height are an aspect-ratio contract (the saved layout is in
    inches), not a request to make tiny low-resolution derivatives. Existing
    callers that omit both retain the established 1280x720 compatibility size.
    """
    if target_width is None and target_height is None:
        return PANEL_W, PANEL_H
    if target_width is None or target_height is None or target_width <= 0 or target_height <= 0:
        raise ValueError("target media dimensions must both be positive")
    aspect = target_width / target_height
    if aspect >= 1:
        return PANEL_W, _even(PANEL_W / aspect)
    return _even(PANEL_H * aspect), PANEL_H


def _fit_filter(width: int, height: int, fit: str) -> str:
    if fit == "contain":
        return (
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1"
        )
    if fit == "cover":
        return (
            f"scale={width}:{height}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height},setsar=1"
        )
    raise ValueError("media fit must be contain or cover")


def prepare_intro_media(
    member_id: str,
    product_service_video: Optional[str],
    product_photos: Optional[list],
    timer_seconds: int,
    cache_dir: str,
    target_width: Optional[float] = None,
    target_height: Optional[float] = None,
    fit: str = "contain",
) -> Optional[Path]:
    """
    Return a Path to a cached mp4 matching the timer, or None when the
    member has neither a usable video nor any usable photos.

    Precedence: video (if the file exists on disk) wins over photos.
    """
    os.makedirs(cache_dir, exist_ok=True)

    video = _existing(product_service_video)
    photos = [p for p in (_existing(p) for p in (product_photos or [])) if p]

    if not video and not photos:
        return None

    mode = "video" if video else "photos"
    target_w, target_h = _target_dimensions(target_width, target_height)
    fingerprint = _fingerprint(member_id, timer_seconds, mode, video, photos, target_w, target_h, fit)
    suffix = fingerprint[:16]
    out_path = Path(cache_dir) / (
        f"intro_{_safe(member_id)}_{timer_seconds}s_{target_w}x{target_h}_{fit}_{suffix}.mp4"
    )

    if out_path.exists():
        return out_path

    tmp_path = out_path.with_suffix(".mp4.tmp")
    try:
        if mode == "video":
            _trim_video(video, timer_seconds, tmp_path, target_w, target_h, fit)
        else:
            _stitch_photos(photos, timer_seconds, tmp_path, target_w, target_h, fit)
    except subprocess.CalledProcessError as exc:
        log.error("intro media ffmpeg failed (mode=%s, member=%s): %s", mode, member_id, exc.stderr)
        _unlink_quiet(tmp_path)
        return None
    except Exception as exc:
        log.exception("intro media prep crashed (mode=%s, member=%s): %s", mode, member_id, exc)
        _unlink_quiet(tmp_path)
        return None

    # Atomic publish — a concurrent writer's replace just wins, and the
    # content is deterministic from the fingerprint so both are equivalent.
    os.replace(tmp_path, out_path)
    return out_path


def _existing(path: Optional[str]) -> Optional[str]:
    if not path:
        return None
    if not isinstance(path, str):
        return None
    return path if os.path.exists(path) else None


def _safe(value: str) -> str:
    cleaned = "".join(c if c.isalnum() or c in "-_" else "_" for c in str(value))
    return cleaned[:40] or "unknown"


def _fingerprint(
    member_id: str,
    timer: int,
    mode: str,
    video: Optional[str],
    photos: list,
    target_width: int,
    target_height: int,
    fit: str,
) -> str:
    parts = [f"v2|{member_id}|{timer}|{mode}|{target_width}x{target_height}|{fit}"]
    if video:
        st = os.stat(video)
        parts.append(f"video:{video}:{st.st_mtime_ns}:{st.st_size}")
    for p in photos:
        st = os.stat(p)
        parts.append(f"photo:{p}:{st.st_mtime_ns}:{st.st_size}")
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


def _trim_video(src: str, timer: int, out: Path, width: int, height: int, fit: str) -> None:
    # -f mp4 is mandatory: the tmp filename ends in .mp4.tmp, which ffmpeg
    # can't map back to a container format via extension.
    cmd = [
        FFMPEG, "-y",
        "-ss", "0",
        "-i", src,
        "-t", str(timer),
        "-vf", _fit_filter(width, height, fit),
        "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        "-f", "mp4",
        str(out),
    ]
    _run(cmd)


def _stitch_photos(photos: list, timer: int, out: Path, width: int, height: int, fit: str) -> None:
    filter_expression = _fit_filter(width, height, fit)
    n = len(photos)
    if n == 1:
        cmd = [
            FFMPEG, "-y",
            "-loop", "1", "-t", str(timer), "-i", photos[0],
            "-vf", filter_expression,
            "-r", "30",
            "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
            "-an",
            "-movflags", "+faststart",
            "-f", "mp4",
            str(out),
        ]
        _run(cmd)
        return

    per = timer / n
    fade = min(CROSSFADE_MAX, per * 0.25)
    input_len = per + fade

    cmd: list = [FFMPEG, "-y"]
    for p in photos:
        cmd.extend(["-loop", "1", "-t", f"{input_len:.3f}", "-i", p])

    chains = [f"[{i}:v]{filter_expression},fps=30[v{i}]" for i in range(n)]
    prev = "v0"
    for k in range(n - 1):
        offset = (k + 1) * per - fade
        nxt = "vout" if k == n - 2 else f"vx{k + 1}"
        chains.append(
            f"[{prev}][v{k + 1}]xfade=transition=fade:"
            f"duration={fade:.3f}:offset={offset:.3f}[{nxt}]"
        )
        prev = nxt

    cmd.extend([
        "-filter_complex", ";".join(chains),
        "-map", "[vout]",
        "-t", str(timer),
        "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
        "-an",
        "-movflags", "+faststart",
        "-f", "mp4",
        str(out),
    ])
    _run(cmd)


def _run(cmd: list) -> None:
    result = subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=FFMPEG_TIMEOUT,
    )
    if result.returncode != 0:
        raise subprocess.CalledProcessError(
            result.returncode, cmd, output=result.stdout, stderr=result.stderr
        )


def prepare_intro_poster(media_path: Path | str, cache_dir: str) -> Optional[Path]:
    """Decode and cache frame zero from a prepared derivative for its PPT poster."""
    path = _existing(str(media_path))
    if not path:
        return None
    os.makedirs(cache_dir, exist_ok=True)
    stat = os.stat(path)
    fingerprint = hashlib.sha256(
        f"poster-v1|{path}|{stat.st_mtime_ns}|{stat.st_size}".encode("utf-8")
    ).hexdigest()[:16]
    output = Path(cache_dir) / f"intro_poster_{fingerprint}.png"
    if output.exists():
        return output
    fd, temporary = tempfile.mkstemp(suffix=".png", dir=cache_dir)
    os.close(fd)
    try:
        _run([FFMPEG, "-y", "-i", path, "-frames:v", "1", temporary])
        if os.path.getsize(temporary) == 0:
            raise ValueError("FFmpeg generated an empty intro poster")
        os.replace(temporary, output)
        return output
    except (OSError, subprocess.CalledProcessError, ValueError) as exc:
        log.warning("intro poster preparation failed (%s): %s", path, exc)
        _unlink_quiet(Path(temporary))
        return None


def _unlink_quiet(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass
    except OSError as exc:
        log.warning("could not remove %s: %s", path, exc)
