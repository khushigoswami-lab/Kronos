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


def prepare_intro_media(
    member_id: str,
    product_service_video: Optional[str],
    product_photos: Optional[list],
    timer_seconds: int,
    cache_dir: str,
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
    fingerprint = _fingerprint(member_id, timer_seconds, mode, video, photos)
    suffix = fingerprint[:16]
    out_path = Path(cache_dir) / f"intro_{_safe(member_id)}_{timer_seconds}s_{suffix}.mp4"

    if out_path.exists():
        return out_path

    tmp_path = out_path.with_suffix(".mp4.tmp")
    try:
        if mode == "video":
            _trim_video(video, timer_seconds, tmp_path)
        else:
            _stitch_photos(photos, timer_seconds, tmp_path)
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
) -> str:
    parts = [f"v1|{member_id}|{timer}|{mode}"]
    if video:
        st = os.stat(video)
        parts.append(f"video:{video}:{st.st_mtime_ns}:{st.st_size}")
    for p in photos:
        st = os.stat(p)
        parts.append(f"photo:{p}:{st.st_mtime_ns}:{st.st_size}")
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


def _trim_video(src: str, timer: int, out: Path) -> None:
    # -f mp4 is mandatory: the tmp filename ends in .mp4.tmp, which ffmpeg
    # can't map back to a container format via extension.
    cmd = [
        FFMPEG, "-y",
        "-ss", "0",
        "-i", src,
        "-t", str(timer),
        "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        "-f", "mp4",
        str(out),
    ]
    _run(cmd)


def _stitch_photos(photos: list, timer: int, out: Path) -> None:
    n = len(photos)
    if n == 1:
        cmd = [
            FFMPEG, "-y",
            "-loop", "1", "-t", str(timer), "-i", photos[0],
            "-vf", _SCALE_PAD,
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

    chains = [f"[{i}:v]{_SCALE_PAD},fps=30[v{i}]" for i in range(n)]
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


def _unlink_quiet(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass
    except OSError as exc:
        log.warning("could not remove %s: %s", path, exc)
