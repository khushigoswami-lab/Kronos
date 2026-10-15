"""
Per-member intro media preparation for the Weekly Presentation slide.

Produces a single mp4 that fills the slide's timer exactly, from one of:
  - the member's uploaded product/service video (trimmed to timer length), or
  - the member's product photos (1-8) stitched into a crossfaded slideshow.

Output is cached under a content-hash filename so repeat renders are free
and edits to the source media invalidate automatically.
"""

import functools
import hashlib
import logging
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

import imageio_ffmpeg
from PIL import Image, ImageOps

log = logging.getLogger(__name__)

# The PPT image ships a current system ffmpeg (theme.py uses it for the
# countdown). The pinned imageio-ffmpeg wheel bundles 4.2.2, which has no
# ``xfade`` filter, so it is only the fallback for hosts without a system one.
SYSTEM_FFMPEG = "/usr/bin/ffmpeg"


def _resolve_ffmpeg() -> str:
    if os.path.isfile(SYSTEM_FFMPEG) and os.access(SYSTEM_FFMPEG, os.X_OK):
        return SYSTEM_FFMPEG
    return imageio_ffmpeg.get_ffmpeg_exe()


FFMPEG = _resolve_ffmpeg()


@functools.lru_cache(maxsize=None)
def _filter_names(ffmpeg: str) -> frozenset:
    """Names of the filters an ffmpeg binary supports (probed once per binary)."""
    try:
        result = subprocess.run(
            [ffmpeg, "-hide_banner", "-filters"],
            capture_output=True, text=True, timeout=30,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        log.warning("could not probe ffmpeg filters (%s): %s", ffmpeg, exc)
        return frozenset()
    names = set()
    for line in result.stdout.splitlines():
        parts = line.split()
        # Filter rows look like " TS. xfade  VV->V  description": a 3-char
        # capability column, the name, then an io signature containing "->".
        if len(parts) >= 3 and len(parts[0]) == 3 and "->" in parts[2]:
            names.add(parts[1])
    return frozenset(names)


def _has_filter(name: str) -> bool:
    return name in _filter_names(FFMPEG)

PANEL_W = 1280
PANEL_H = 720
CROSSFADE_MAX = 0.3
SLIDESHOW_FPS = 30
FILL_TOLERANCE = 0.02
FFMPEG_TIMEOUT = 180
CACHE_FORMAT_VERSION = "v7"

_SCALE_PAD = (
    f"scale={PANEL_W}:{PANEL_H}:force_original_aspect_ratio=decrease,"
    f"pad={PANEL_W}:{PANEL_H}:(ow-iw)/2:(oh-ih)/2:color=black,"
    f"setsar=1"
)


def _normalize_ffmpeg_color(color: str) -> str:
    if not color:
        return "black"
    c = color.strip()
    if c.startswith("0x") or c.startswith("0X"):
        return "#" + c[2:]
    if len(c) == 6 and all(ch in "0123456789abcdefABCDEF" for ch in c):
        return "#" + c
    return c


def _hex_or_name_to_rgb(color: str) -> tuple[int, int, int]:
    if not color:
        return (0, 0, 0)
    c = color.strip().lower()
    if c == "black":
        return (0, 0, 0)
    if c == "white":
        return (255, 255, 255)
    if c.startswith("#"):
        c = c[1:]
    elif c.startswith("0x"):
        c = c[2:]
    if len(c) == 6:
        try:
            return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16))
        except ValueError:
            return (0, 0, 0)
    if len(c) == 3:
        try:
            return (int(c[0]*2, 16), int(c[1]*2, 16), int(c[2]*2, 16))
        except ValueError:
            return (0, 0, 0)
    return (0, 0, 0)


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


def _fit_filter(width: int, height: int, fit: str, pad_color: str = "black") -> str:
    if fit == "contain":
        # After the contain-scale one side equals the target and the other is
        # >= 98% of it exactly when the media's aspect is within 2% of the
        # slot's. Stretch that sliver to fill (imperceptible, nothing is
        # cropped) instead of leaving hairline black bars.
        near = f"gte(min(iw/{width},ih/{height}),{1 - FILL_TOLERANCE})"
        norm_color = _normalize_ffmpeg_color(pad_color)
        return (
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"scale=w='if({near},{width},iw)':h='if({near},{height},ih)',"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color={norm_color},setsar=1"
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
    pad_color: str = "black",
) -> Optional[Path]:
    """
    Return a Path to a cached mp4 matching the timer, or None when the
    member has neither a usable video nor any usable photos.

    Precedence: video (if the file exists on disk) wins over photos.
    """
    fit = fit if isinstance(fit, str) and fit in ("contain", "cover") else "contain"
    pad_color = pad_color if isinstance(pad_color, str) and pad_color.strip() else "black"
    os.makedirs(cache_dir, exist_ok=True)

    video = _existing(product_service_video)
    photos = [p for p in (_existing(p) for p in (product_photos or [])) if p]

    if not video and not photos:
        return None

    mode = "video" if video else "photos"
    target_w, target_h = _target_dimensions(target_width, target_height)
    fingerprint = _fingerprint(member_id, timer_seconds, mode, video, photos, target_w, target_h, fit, pad_color=pad_color)
    suffix = fingerprint[:16]
    out_path = Path(cache_dir) / f"intro_{suffix}.mp4"

    if _valid_cache_entry(out_path):
        return out_path

    fd, temporary = tempfile.mkstemp(prefix=f".{suffix}-", suffix=".mp4.tmp", dir=cache_dir)
    os.close(fd)
    tmp_path = Path(temporary)
    try:
        if mode == "video":
            try:
                _trim_video(video, timer_seconds, tmp_path, target_w, target_h, fit, pad_color=pad_color)
            except TypeError:
                _trim_video(video, timer_seconds, tmp_path, target_w, target_h, fit)
        else:
            # Normalised copies live only for this job; the member's uploads
            # are never touched.
            with tempfile.TemporaryDirectory(prefix="intro-photos-") as work_dir:
                usable = _normalise_photos(photos, work_dir, member_id, pad_color=pad_color)
                if not usable:
                    log.warning("intro media unavailable for member %s (mode=photos): no readable photos", member_id)
                    return None
                try:
                    _stitch_photos(usable, timer_seconds, tmp_path, target_w, target_h, fit, pad_color=pad_color)
                except TypeError:
                    _stitch_photos(usable, timer_seconds, tmp_path, target_w, target_h, fit)
    except subprocess.CalledProcessError as exc:
        # The deck must still build, but a missing media window must never be
        # silent: say which member and why.
        log.warning(
            "intro media unavailable for member %s (mode=%s): ffmpeg exited %s: %s",
            member_id, mode, exc.returncode, _stderr_tail(exc.stderr),
        )
        _unlink_quiet(tmp_path)
        return None
    except Exception as exc:
        log.warning(
            "intro media unavailable for member %s (mode=%s): %s: %s",
            member_id, mode, type(exc).__name__, exc, exc_info=True,
        )
        _unlink_quiet(tmp_path)
        return None

    # Atomic publish — a concurrent writer's replace just wins, and the
    # content is deterministic from the fingerprint so both are equivalent.
    os.replace(tmp_path, out_path)
    return out_path


def _normalise_photo(src: str, work_dir: str, index: int, pad_color: str = "black") -> str:
    """Write an upright, opaque RGB PNG copy of a photo and return its path.

    Phone photos store their rotation in EXIF; ffmpeg builds differ on whether
    they honour it, so apply it here. CMYK/palette/alpha sources become RGB,
    with transparency flattened onto the specified pad_color (the media window's background).
    """
    with Image.open(src) as opened:
        image = ImageOps.exif_transpose(opened)
        if image.mode in ("RGBA", "LA", "PA") or (image.mode == "P" and "transparency" in image.info):
            rgba = image.convert("RGBA")
            flat = Image.new("RGB", rgba.size, _hex_or_name_to_rgb(pad_color))
            flat.paste(rgba, mask=rgba.getchannel("A"))
            image = flat
        else:
            image = image.convert("RGB")
        # The xfade graph receives every normalized PNG at once. Bound each
        # frame before that graph is built so a single camera-original photo
        # cannot make a 10/20-photo reel exceed the worker's memory limit.
        if image.width > PANEL_W or image.height > PANEL_H:
            image.thumbnail((PANEL_W, PANEL_H), Image.Resampling.LANCZOS)
        dest = os.path.join(work_dir, f"photo_{index}.png")
        image.save(dest, "PNG")
    return dest


def _normalise_photos(photos: list, work_dir: str, member_id: str, pad_color: str = "black") -> list:
    usable = []
    for index, src in enumerate(photos):
        try:
            usable.append(_normalise_photo(src, work_dir, index, pad_color=pad_color))
        except Exception as exc:
            log.warning(
                "skipping unreadable intro photo for member %s (%s): %s: %s",
                member_id, src, type(exc).__name__, exc,
            )
    return usable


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
    pad_color: str = "black",
) -> str:
    orientation = "landscape" if target_width > target_height else "portrait" if target_height > target_width else "square"
    parts = [
        f"{CACHE_FORMAT_VERSION}|{timer}|{mode}|{target_width}x{target_height}|"
        f"{fit}|{orientation}|{pad_color}"
    ]
    if video:
        parts.append(f"video:{_source_sha256(video)}")
    for p in photos:
        parts.append(f"photo:{_source_sha256(p)}")
    return hashlib.sha256("|".join(parts).encode("utf-8")).hexdigest()


def _source_sha256(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _valid_cache_entry(path: Path) -> bool:
    """Accept only derivatives whose first video frame can be decoded."""
    try:
        if not path.is_file() or path.stat().st_size == 0:
            return False
        result = subprocess.run(
            [
                FFMPEG, "-nostdin", "-v", "error", "-xerror", "-i", str(path),
                "-map", "0:v:0", "-frames:v", "1", "-f", "null", "-",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=30,
        )
        return result.returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def _trim_video(src: str, timer: int, out: Path, width: int, height: int, fit: str, pad_color: str = "black") -> None:
    # -f mp4 is mandatory: the tmp filename ends in .mp4.tmp, which ffmpeg
    # can't map back to a container format via extension.
    cmd = [
        FFMPEG, "-y",
        "-ss", "0",
        "-i", src,
        "-t", str(timer),
        "-vf", _fit_filter(width, height, fit, pad_color=pad_color),
        "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k",
        "-movflags", "+faststart",
        "-f", "mp4",
        str(out),
    ]
    _run(cmd)


def _stitch_photos(photos: list, timer: int, out: Path, width: int, height: int, fit: str, pad_color: str = "black") -> None:
    """Show every photo for timer/n seconds, ending exactly at the timer.

    Crossfades when the ffmpeg binary has ``xfade``; otherwise hard cuts.
    """
    filter_expression = _fit_filter(width, height, fit, pad_color=pad_color)
    n = len(photos)
    if n == 1:
        cmd = [
            FFMPEG, "-y",
            "-loop", "1", "-t", str(timer), "-i", photos[0],
            "-vf", filter_expression,
            "-r", str(SLIDESHOW_FPS),
            "-c:v", "libx264", "-preset", "fast", "-pix_fmt", "yuv420p",
            "-an",
            "-movflags", "+faststart",
            "-f", "mp4",
            str(out),
        ]
        _run(cmd)
        return

    per = timer / n
    crossfade = _has_filter("xfade")
    fade = min(CROSSFADE_MAX, per * 0.25) if crossfade else 0.0
    # One frame of slack so frame rounding can never leave the stitched
    # stream shorter than the timer; the output ``-t`` trims it to exact.
    input_len = per + fade + 1 / SLIDESHOW_FPS

    cmd: list = [FFMPEG, "-y"]
    for p in photos:
        cmd.extend(["-framerate", str(SLIDESHOW_FPS), "-loop", "1", "-t", f"{input_len:.3f}", "-i", p])

    chains = []
    for i in range(n):
        chain = f"[{i}:v]{filter_expression},fps={SLIDESHOW_FPS},format=yuv420p"
        if not crossfade:
            # The concat filter otherwise retains the extra source frame used
            # as input slack.  Trim every segment before concatenation so
            # every photo owns exactly ``timer / n`` seconds.
            chain += f",trim=duration={per:.9f},setpts=PTS-STARTPTS"
        chains.append(f"{chain}[v{i}]")
    if crossfade:
        prev = "v0"
        for k in range(n - 1):
            offset = (k + 1) * per - fade
            nxt = "vout" if k == n - 2 else f"vx{k + 1}"
            chains.append(
                f"[{prev}][v{k + 1}]xfade=transition=fade:"
                f"duration={fade:.3f}:offset={offset:.3f}[{nxt}]"
            )
            prev = nxt
    else:
        joined = "".join(f"[v{i}]" for i in range(n))
        # Concat derives each segment's length from its final timestamp. For
        # fractional frame counts (e.g. 30 s / 8 photos) this can end early.
        # Clone the last frame through that rounding gap; output -t still pins
        # the timer exactly and leaves the photos' cut points unchanged.
        chains.append(f"{joined}concat=n={n}:v=1:a=0,fps={SLIDESHOW_FPS},tpad=stop_mode=clone:stop_duration=1[vout]")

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


def _stderr_tail(stderr: Optional[str], lines: int = 3) -> str:
    text = (stderr or "").strip().splitlines()
    return " | ".join(line.strip() for line in text[-lines:]) or "no ffmpeg output"


def _unlink_quiet(path: Path) -> None:
    try:
        path.unlink()
    except FileNotFoundError:
        pass
    except OSError as exc:
        log.warning("could not remove %s: %s", path, exc)
