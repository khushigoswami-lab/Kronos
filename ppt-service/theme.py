"""
BNI Kronos PPT Maker — Theme, Constants & Helpers
Shared across all slide template modules.
"""

import os
import io
import json
import math
import re
import logging
import subprocess
import tempfile
import hashlib
from datetime import datetime

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn

from theme_titles import mark_title


log = logging.getLogger(__name__)


# Pre-pass A: split "PREFIX.NAME" at the dot, regardless of case.
# e.g. "DR.BINNY" -> "DR. BINNY", "CA.Saharsh" -> "CA. Saharsh".
# The dot is an unambiguous structural marker — no lookahead ambiguity.
_TITLE_DOT_GLUE_RE = re.compile(
    r'\b(Dr|DR|dr|CA|CS|LVH|LT|VP|ST|BNI|IT|HR)\.([A-Za-z])'
)

# Pre-pass B: split "PREFIXName" (no dot, no space) where the name starts with
# cap+lower — the signature of a proper name ("CSJaymeen" -> "CS Jaymeen").
# (?=[A-Z][a-z]) is safe against all-caps words: "DREAM" has lookahead "EA"
# (A is uppercase), "DRAMA" has "AM" (M uppercase) — both fail. "CSJaymeen"
# has lookahead "Ja" (a is lowercase) — passes correctly.
_TITLE_NOSPACE_GLUE_RE = re.compile(
    r'\b(Dr\.?|DR\.?|dr\.?|CA\.?|CS\.?|LVH\.?|LT\.?|VP\.?|ST\.?|BNI\.?|IT\.?|HR\.?)(?=[A-Z][a-z])'
)


def title_case(text: str) -> str:
    """Normalize name casing: First letter capital, rest lowercase.
    Preserves known prefixes: Dr., CA, CS, LVH, LT, VP, ST, BNI, IT, HR.
    Single-letter words stay uppercase (middle initials).
    Mirrors src/lib/utils/title-case-name.mjs so Node and Python agree.
    """
    if not text:
        return text
    KEEP_UPPER = {'CA', 'CS', 'LVH', 'LT', 'VP', 'ST', 'BNI', 'IT', 'HR'}
    # Step 1a: split "PREFIX.NAME" at the dot (handles "DR.BINNY", "CA.Saharsh").
    dot_split = _TITLE_DOT_GLUE_RE.sub(lambda m: f'{m.group(1)}. {m.group(2)}', text.strip())
    # Step 1b: split "PREFIXName" where name starts cap+lower (handles "CSJaymeen").
    #          Safe against all-caps: "DREAM" lookahead "EA" (A != lower) -> no match.
    fully_split = _TITLE_NOSPACE_GLUE_RE.sub(lambda m: f'{m.group(1)} ', dot_split)
    # Step 2: collapse whitespace.
    collapsed = re.sub(r'\s+', ' ', fully_split)
    # Step 3: title-case each whitespace-separated word. All prefix+name tokens are
    # already space-separated, so each word is individually normalised.
    words = collapsed.split()
    result = []
    for w in words:
        stripped = w.rstrip('.')
        if stripped.upper() in KEEP_UPPER:
            result.append(stripped.upper() + ('.' if w.endswith('.') else ''))
        elif w in ('Dr.', 'DR.', 'dr.', 'Dr', 'DR'):
            result.append('Dr.')
        elif len(w) == 1:
            result.append(w.upper())
        else:
            result.append(w[0].upper() + w[1:].lower())
    # The whitespace pass above deliberately preserves punctuation attached to
    # a word. Restore title casing at the starts of parenthetical, bracketed,
    # slash-separated, and dashed phrases without changing ordinary words.
    return re.sub(
        r'(^|[(/\[]| - )([a-z])',
        lambda match: match.group(1) + match.group(2).upper(),
        ' '.join(result),
    )


def fit_font_size(text: str, max_pt: int, thresholds: list[tuple[int, int]] | None = None) -> Pt:
    """Return a font size that fits the text length. thresholds: [(max_chars, pt_size), ...]"""
    if thresholds is None:
        thresholds = [(18, max_pt), (24, max_pt - 8), (30, max_pt - 14), (40, max_pt - 18)]
    for max_chars, pt in thresholds:
        if len(text) <= max_chars:
            return Pt(pt)
    return Pt(thresholds[-1][1])


# ── Paths ──────────────────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ASSETS_DIR = os.path.join(BASE_DIR, 'static', 'assets')
BNI_LOGO = os.path.join(ASSETS_DIR, 'bni_logo.png')
LT_LOGO = os.path.join(ASSETS_DIR, 'lt19_logo.png')
ICONS_DIR = os.path.join(ASSETS_DIR, 'icons')

THEME_PATH = os.path.join(ASSETS_DIR, 'kronos_theme.pptx')
THEME_BG = os.path.join(ASSETS_DIR, 'theme_background.jpeg')

# ── Brand colors ───────────────────────────────────────────────────
RED = RGBColor(0xC8, 0x10, 0x2E)
DARK_RED = RGBColor(0xB0, 0x0E, 0x28)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
BLACK = RGBColor(0x22, 0x22, 0x22)
DARK_GRAY = RGBColor(0x33, 0x33, 0x33)
GRAY = RGBColor(0x66, 0x66, 0x66)
NEXT_GRAY = RGBColor(0x55, 0x55, 0x55)   # darker gray for "Next Presenter" lines

# ── Slide dimensions (16:9 widescreen) ─────────────────────────────
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)

# ── Kronos theme safe zone ─────────────────────────────────────────
# Layout 11 has baked-in top chrome (0.27"-1.21", the "Kronos BNI" header
# band) and bottom chrome (6.41"-7.50", the red footer with hashtags + LT19
# logo + countdown badge). Anything a template draws OUTSIDE the safe zone
# below will visually collide with that baked chrome.
#
# Every content-drawing template should clamp shape geometry inside these
# bounds. Centralising them means the future theme-builder UI can expose
# per-chapter safe zones without chasing magic numbers across templates.
SAFE_TOP = Inches(1.35)     # just below top chrome
SAFE_BOTTOM = Inches(6.31)  # just above footer chrome
SAFE_LEFT = Inches(0.5)
SAFE_RIGHT = SLIDE_W - Inches(0.5)
SAFE_H = SAFE_BOTTOM - SAFE_TOP      # 4.96"
SAFE_W = SAFE_RIGHT - SAFE_LEFT      # 12.333"

HASHTAG_TEXT = "#KronosFirst  #OneKronos100Possibilities  #BondingtoBusiness"


def _image_aspect(path):
    """Return width/height of a PNG or JPEG without importing PIL.
    Returns None on parse failure or unsupported format."""
    import struct
    try:
        with open(path, "rb") as f:
            head = f.read(30)
            if head[:8] == b"\x89PNG\r\n\x1a\n":
                w, h = struct.unpack(">II", head[16:24])
                return w / h
            if head[:2] == b"\xff\xd8":
                f.seek(2)
                while True:
                    marker = f.read(2)
                    if len(marker) < 2 or marker[0] != 0xFF:
                        return None
                    seg = marker[1]
                    if 0xC0 <= seg <= 0xCF and seg not in (0xC4, 0xC8, 0xCC):
                        f.read(3)
                        h_ = int.from_bytes(f.read(2), "big")
                        w_ = int.from_bytes(f.read(2), "big")
                        return w_ / h_ if h_ else None
                    size = int.from_bytes(f.read(2), "big")
                    f.read(size - 2)
    except Exception:
        return None
    return None

# Use system ffmpeg (7.1.3 in container) instead of imageio_ffmpeg bundled binary
# (imageio_ffmpeg bundles ffmpeg 4.2.2 which lacks amix normalize=0 support,
# causing countdown audio to silently fail).
FFMPEG = "/usr/bin/ffmpeg"

COUNTDOWN_CACHE = {}  # cache generated countdown videos by duration


def _ffmpeg_filter_escape(value):
    """Escape a font path for a quoted drawtext option value."""
    return value.replace('\\', '\\\\').replace(':', '\\:').replace("'", "\\'")


def generate_countdown_video(duration=30, size=400, output_dir=None,
                              audio_mode='trailing', audio_file=None, style=None):
    """
    Generate a prominent countdown video with a centered white number (D -> 0)
    on a black background.

    Audio modes (M36):
      - 'trailing'  Option-B-hot dual-cue: 0.3s ding at t=(D-2.3)s while timer
                    reads "2", 1.0s gap of silence, then a 1.0s loud beep at
                    t=(D-1.0)s while timer reads "1" (ends exactly at video end).
                    Levels (peak/RMS): ding −9/−12 dBFS, loud −1/−4 dBFS via
                    ffmpeg sine + alimiter. For 80-person hall PA. Default.
      - 'silent'    Identical visuals, no audio stream (-an). Used by R&T where
                    the countdown must not interrupt the presenter.

    audio_file (optional): absolute path to a chapter-uploaded audio file
      (MP3/WAV/AAC/OGG). When provided with audio_mode='silent', the audio is
      trimmed/padded to exactly `duration` seconds and mixed into the video via
      FFmpeg. The cache key includes a sha256 hash of the audio file path so
      replacing the file produces a fresh video.

    style (optional, BASE_LAYOUT themes only -- a `theme_runtime.CountdownStyle`):
      renders at the style's own width x height (the timer slot's aspect) with the
      style's background / number colours and bold font file instead of the
      black square. Audio behaviour is unchanged. The cache key includes the
      style, so styled and legacy movies never collide.

    Caches by (duration, size, audio_mode, audio_hash[, style]) — variants do not collide.
    """
    import hashlib

    if audio_mode not in ('trailing', 'silent'):
        raise ValueError(
            f"audio_mode must be 'trailing' or 'silent', got {audio_mode!r}"
        )

    if output_dir is None:
        output_dir = os.path.join(ASSETS_DIR)
    os.makedirs(output_dir, exist_ok=True)

    # Cache key includes audio hash so replacing the uploaded file busts the cache.
    audio_hash = ''
    if audio_file and os.path.exists(audio_file):
        with open(audio_file, 'rb') as fh:
            audio_hash = hashlib.sha256(fh.read()).hexdigest()[:8]

    cache_key = f'{duration}s_{size}px_{audio_mode}_{audio_hash}' if audio_hash else \
                f'{duration}s_{size}px_{audio_mode}'
    if style is not None:
        cache_key += f'_{style.token()}'
    output_path = os.path.join(output_dir, f'countdown_{cache_key}.mp4')

    # Return cached if exists
    if os.path.exists(output_path) and output_path in COUNTDOWN_CACHE:
        return output_path

    if style is not None:
        video_w, video_h = int(style.width), int(style.height)
        background, foreground = style.bg, style.fg
        fontsize = int(min(video_w, video_h) * 0.7)
        font_option = (f"fontfile='{_ffmpeg_filter_escape(style.font_file)}':"
                       if style.font_file else '')
    else:
        video_w = video_h = size
        background, foreground = '0x000000', 'white'
        fontsize = int(size * 0.7)  # Large number filling the box
        font_option = ''

    if audio_mode == 'silent':
        # Determine where to write the silent video: if audio will be mixed in
        # we need a temp path first; otherwise write directly to output_path.
        if audio_file and os.path.exists(audio_file):
            silent_path = output_path + '.silent.mp4'
        else:
            silent_path = output_path

        # Visuals only — no audio track at all.
        cmd = [
            FFMPEG, '-y',
            '-f', 'lavfi',
            '-i', f'color=c={background}:s={video_w}x{video_h}:d={duration}:r=30',
            '-filter_complex', (
                f"[0:v]drawtext=text='%{{eif\\:{duration}-t\\:d}}':"
                f"{font_option}fontsize={fontsize}:fontcolor={foreground}:"
                f"x=(w-tw)/2:y=(h-th)/2[v]"
            ),
            '-map', '[v]',
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-pix_fmt', 'yuv420p',
            '-an',
            '-t', str(duration),
            silent_path,
        ]
    else:
        # 'trailing' — Option-B-hot dual-cue (M36). Locked levels & timing:
        #   ding:      0.3s 880Hz, vol×4.0 → alimiter ceiling 0.355 (≈ −9 dBFS peak)
        #              starts at t=(D-2.3)s
        #   loud beep: 1.0s 880Hz, vol×11.0 → alimiter ceiling 0.89  (≈ −1 dBFS peak)
        #              starts at t=(D-1.0)s, ends exactly at video end
        #   1.0s silence gap between the two cues.
        # Offsets are computed from D so the same code path serves D=15 (R&T)
        # and D=30 (weekly) without changes.
        ding_delay_ms = int((duration - 2.3) * 1000)
        loud_delay_ms = int((duration - 1.0) * 1000)

        cmd = [
            FFMPEG, '-y',
            '-f', 'lavfi',
            '-i', f'color=c={background}:s={video_w}x{video_h}:d={duration}:r=30',
            '-f', 'lavfi',
            '-i', 'sine=frequency=880:duration=0.3:sample_rate=44100',
            '-f', 'lavfi',
            '-i', 'sine=frequency=880:duration=1.0:sample_rate=44100',
            '-filter_complex', (
                # Video: countdown number centered, large
                f"[0:v]drawtext=text='%{{eif\\:{duration}-t\\:d}}':"
                f"{font_option}fontsize={fontsize}:fontcolor={foreground}:"
                f"x=(w-tw)/2:y=(h-th)/2[v];"
                # Ding: gain → true-peak limit at −9 dBFS → delay to its slot
                f"[1:a]volume=4.0,alimiter=limit=0.355:level=disabled,"
                f"adelay={ding_delay_ms}|{ding_delay_ms}[a1];"
                # Loud beep: gain → true-peak limit at −1 dBFS → delay to its slot
                f"[2:a]volume=11.0,alimiter=limit=0.89:level=disabled,"
                f"adelay={loud_delay_ms}|{loud_delay_ms}[a2];"
                # Mix without normalization so the limiter ceilings are preserved,
                # then pad audio with silence to cover the full video duration.
                f"[a1][a2]amix=inputs=2:duration=longest:normalize=0,"
                f"apad=pad_dur={duration}[a]"
            ),
            '-map', '[v]',
            '-map', '[a]',
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-pix_fmt', 'yuv420p',
            '-c:a', 'aac',
            '-b:a', '128k',
            '-t', str(duration),
            output_path,
        ]

    result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if result.returncode != 0:
        raise RuntimeError(f"Countdown video generation failed: {result.stderr}")

    # If a chapter audio file was provided and we're in silent mode, mix it in.
    # The silent video was written to silent_path; we now mux audio → output_path.
    if audio_mode == 'silent' and audio_file and os.path.exists(audio_file):
        mix_cmd = [
            FFMPEG, '-y',
            '-i', silent_path,
            '-i', audio_file,
            '-filter_complex',
            f'[1:a]atrim=0:{duration},apad=pad_dur={duration}[music]',
            '-map', '0:v',
            '-map', '[music]',
            '-c:v', 'copy',
            '-c:a', 'aac',
            '-b:a', '192k',
            '-t', str(duration),
            output_path,
        ]
        mix_result = subprocess.run(mix_cmd, capture_output=True, text=True, timeout=120)
        try:
            os.remove(silent_path)
        except OSError:
            pass
        if mix_result.returncode != 0:
            raise RuntimeError(f"Audio mix failed: {mix_result.stderr}")

    COUNTDOWN_CACHE[output_path] = True
    return output_path


# ═══════════════════════════════════════════════════════════════════
#  COMMON CHROME — legacy (kept for backward compat)
# ═══════════════════════════════════════════════════════════════════

def _add_bni_logo_top_right(slide):
    """BNI logo in top-right corner."""
    logo_w = Inches(1.6)
    logo_h = Inches(0.85)
    if os.path.exists(BNI_LOGO):
        slide.shapes.add_picture(
            BNI_LOGO,
            left=SLIDE_W - logo_w - Inches(0.4),
            top=Inches(0.3),
            width=logo_w, height=logo_h,
        )
    # Logo only -- no chapter name text


def _add_lt_logo_bottom_left(slide):
    """LT logo in bottom-left corner, overlapping the red bar. Matches original BNI slides."""
    lt_w = Inches(1.3)
    lt_h = Inches(1.3)
    if os.path.exists(LT_LOGO):
        # Logo bottom edge aligns with slide bottom, overlapping the red hashtag bar
        slide.shapes.add_picture(
            LT_LOGO,
            left=Inches(0.1),
            top=SLIDE_H - lt_h,
            width=lt_w, height=lt_h,
        )


def _add_red_hashtag_bar(slide):
    """Red bar at bottom with hashtags."""
    bar_h = Inches(0.55)
    bar_top = SLIDE_H - bar_h
    shape = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        left=Inches(1.5),
        top=bar_top,
        width=SLIDE_W - Inches(1.5),
        height=bar_h,
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = RED
    shape.line.fill.background()

    tf = shape.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = HASHTAG_TEXT
    p.font.size = Pt(18)
    p.font.color.rgb = WHITE
    p.font.bold = True
    p.font.italic = True
    p.alignment = PP_ALIGN.CENTER


def _set_video_autoplay(slide, movie_shape):
    """
    Set a video shape to auto-play when the slide appears in presentation mode.
    Uses the exact PowerPoint OOXML timing structure.
    """
    from lxml import etree

    sp_id = str(movie_shape.shape_id)
    sld = slide._element

    timing_xml_auto = f'''<p:timing xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
                               xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <p:tnLst>
        <p:par>
          <p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">
            <p:childTnLst>
              <p:seq concurrent="1" nextAc="seek">
                <p:cTn id="2" dur="indefinite" nodeType="mainSeq">
                  <p:childTnLst>
                    <p:par>
                      <p:cTn id="3" fill="hold">
                        <p:stCondLst>
                          <p:cond delay="0"/>
                        </p:stCondLst>
                        <p:childTnLst>
                          <p:par>
                            <p:cTn id="4" fill="hold">
                              <p:stCondLst>
                                <p:cond delay="0"/>
                              </p:stCondLst>
                              <p:childTnLst>
                                <p:cmd type="call" cmd="playFrom(0)">
                                  <p:cBhvr>
                                    <p:cTn id="5" dur="1" fill="hold"/>
                                    <p:tgtEl>
                                      <p:spTgt spid="{sp_id}"/>
                                    </p:tgtEl>
                                  </p:cBhvr>
                                </p:cmd>
                              </p:childTnLst>
                            </p:cTn>
                          </p:par>
                        </p:childTnLst>
                      </p:cTn>
                    </p:par>
                  </p:childTnLst>
                </p:cTn>
                <p:prevCondLst>
                  <p:cond evt="onPrev" delay="0">
                    <p:tgtEl>
                      <p:sldTgt/>
                    </p:tgtEl>
                  </p:cond>
                </p:prevCondLst>
                <p:nextCondLst>
                  <p:cond evt="onNext" delay="0">
                    <p:tgtEl>
                      <p:sldTgt/>
                    </p:tgtEl>
                  </p:cond>
                </p:nextCondLst>
              </p:seq>
              <p:video>
                <p:cMediaNode>
                  <p:cTn id="6" fill="hold" display="0">
                    <p:stCondLst>
                      <p:cond delay="0"/>
                    </p:stCondLst>
                  </p:cTn>
                  <p:tgtEl>
                    <p:spTgt spid="{sp_id}"/>
                  </p:tgtEl>
                </p:cMediaNode>
              </p:video>
            </p:childTnLst>
          </p:cTn>
        </p:par>
      </p:tnLst>
    </p:timing>'''

    # Remove existing timing if any
    existing_timing = sld.find(qn('p:timing'))
    if existing_timing is not None:
        sld.remove(existing_timing)

    # Parse and append the auto-play timing XML
    timing_el = etree.fromstring(timing_xml_auto)
    sld.append(timing_el)


def _add_chrome(slide):
    """Add all common BNI chrome to a slide (legacy, kept for backward compat)."""
    _add_bni_logo_top_right(slide)
    _add_lt_logo_bottom_left(slide)
    _add_red_hashtag_bar(slide)


def _add_bg(slide):
    # Background baked into kronos_theme.pptx layout 11 via scripts/bake-theme-background.py.
    return


BLANK_THEME_PATH = os.path.join(ASSETS_DIR, 'blank_theme.pptx')


def resolve_theme_path(chapter_id=None, kronos_chapter_id=None):
    """Return the base theme presentation path. Defaults to THEME_PATH
    (kronos_theme.pptx) so every chapter presentation gets the standard
    BNI header and footer branding on layout 11 by default."""
    return THEME_PATH


def _generate_black_poster(width=640, height=360):
    """Generate a black PNG image to use as video poster frame."""
    poster_path = os.path.join(ASSETS_DIR, f'black_poster_{width}x{height}.png')
    if os.path.exists(poster_path):
        return poster_path
    import struct, zlib
    def create_black_png(w, h, path):
        def chunk(chunk_type, data):
            c = chunk_type + data
            return struct.pack('>I', len(data)) + c + struct.pack('>I', zlib.crc32(c) & 0xFFFFFFFF)
        raw = b''
        for y in range(h):
            raw += b'\x00' + b'\x00\x00\x00' * w
        compressed = zlib.compress(raw)
        sig = b'\x89PNG\r\n\x1a\n'
        ihdr = struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)
        with open(path, 'wb') as f:
            f.write(sig)
            f.write(chunk(b'IHDR', ihdr))
            f.write(chunk(b'IDAT', compressed))
            f.write(chunk(b'IEND', b''))
    create_black_png(width, height, poster_path)
    return poster_path


def _generate_countdown_poster(duration=30, size=400, style=None):
    """Generate a poster image for countdown: black bg with white number using ffmpeg.

    `style` (a `theme_runtime.CountdownStyle`, BASE_LAYOUT themes only) renders the
    poster in the theme's colours / font at the timer slot's aspect instead."""
    if style is not None:
        poster_w, poster_h = int(style.width), int(style.height)
        background, foreground = style.bg, style.fg
        fontsize = int(min(poster_w, poster_h) * 0.7)
        font_option = (f"fontfile='{_ffmpeg_filter_escape(style.font_file)}':"
                       if style.font_file else '')
        poster_name = f'countdown_poster_{duration}s_{size}px_{style.token()}.png'
    else:
        poster_w = poster_h = size
        background, foreground = '0x000000', 'white'
        fontsize = int(size * 0.7)
        font_option = ''
        poster_name = f'countdown_poster_{duration}s_{size}px.png'
    poster_path = os.path.join(ASSETS_DIR, poster_name)
    if os.path.exists(poster_path):
        return poster_path

    cmd = [
        FFMPEG, '-y',
        '-f', 'lavfi',
        '-i', f'color=c={background}:s={poster_w}x{poster_h}:d=1:r=1',
        '-vf', (
            f"drawtext=text='{duration}':"
            f"{font_option}fontsize={fontsize}:fontcolor={foreground}:"
            f"x=(w-tw)/2:y=(h-th)/2"
        ),
        '-frames:v', '1',
        poster_path,
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if result.returncode != 0:
        # Fallback to plain black
        return _generate_black_poster(size, size)
    return poster_path


_VIDEO_SIZE_RE = re.compile(r'Stream #.*Video:.*?[,\s](\d{2,5})x(\d{2,5})')
# Anchored to ffmpeg's stream metadata lines so a file path containing "rotat..."
# can never be mistaken for a rotation tag.
_VIDEO_ROTATION_RE = re.compile(
    r'^\s*(?:displaymatrix:\s*rotation of|rotate\s*:)\s*(-?\d+(?:\.\d+)?)', re.M)


def _video_display_size(video_path):
    """Return the displayed (width, height) of a video in pixels, or None.

    Reads the container header with ffmpeg (no decode). A 90/270 degree
    rotation tag (phone portrait clips) swaps the stored dimensions, since the
    player shows the rotated frame. None when the file is not a readable video.
    """
    try:
        from member_intro_media import FFMPEG as ffmpeg
        proc = subprocess.run([ffmpeg, '-hide_banner', '-i', video_path],
                              capture_output=True, text=True, timeout=30)
    except Exception:
        return None
    header = proc.stderr or ''
    match = _VIDEO_SIZE_RE.search(header)
    if not match:
        return None
    width, height = int(match.group(1)), int(match.group(2))
    rotation = _VIDEO_ROTATION_RE.search(header)
    if rotation and round(abs(float(rotation.group(1)))) % 180 == 90:
        width, height = height, width
    return (width, height) if width > 0 and height > 0 else None


def _video_contain_rect(left, top, width, height, video_w, video_h):
    """Contain-fit (left, top, width, height) of a video_w x video_h video in a slot.

    Same rule as the linked-layout media window (``linked_layout._contain``):
    aspect ratio kept, centred, never cropped. Unknown video size = the slot.
    """
    if not video_w or not video_h:
        return left, top, width, height
    from linked_layout import _contain
    fitted = _contain({'x': left, 'y': top, 'w': width, 'h': height}, video_w, video_h)
    return fitted['x'], fitted['y'], fitted['w'], fitted['h']


def _video_duration_seconds(video_path):
    """Return a video duration from ffmpeg metadata, or None when unavailable."""
    try:
        from member_intro_media import FFMPEG as ffmpeg
        proc = subprocess.run([ffmpeg, '-hide_banner', '-i', video_path],
                              capture_output=True, text=True, timeout=30)
    except Exception:
        return None
    match = re.search(r'Duration:\s*(\d+):(\d+):([\d.]+)', proc.stderr or '')
    if not match:
        return None
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def _video_poster_dimensions(width, height):
    """Return a bounded PNG size with exactly the contained movie's aspect."""
    aspect = float(width) / float(height) if width and height else 16 / 9
    if aspect >= 1:
        poster_w = 1280
        poster_h = max(2, round(poster_w / aspect))
    else:
        poster_h = 720
        poster_w = max(2, round(poster_h * aspect))
    return int(poster_w), int(poster_h)


def _content_video_poster(video_path, movie_width, movie_height):
    """Return a cached real frame for a contained content movie, or black on failure."""
    poster_w, poster_h = _video_poster_dimensions(movie_width, movie_height)
    fallback = _generate_black_poster(poster_w, poster_h)
    try:
        digest = hashlib.sha256()
        with open(video_path, 'rb') as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b''):
                digest.update(chunk)
        duration = _video_duration_seconds(video_path)
        timestamp = min(1.0, duration / 2) if duration is not None else 1.0
        token = f"content-poster-v1-{digest.hexdigest()[:16]}-{poster_w}x{poster_h}-{round(timestamp * 1000)}"
        poster_path = os.path.join(ASSETS_DIR, f'{token}.png')
        if os.path.isfile(poster_path) and os.path.getsize(poster_path) > 0:
            return poster_path
        os.makedirs(ASSETS_DIR, exist_ok=True)
        fd, temporary = tempfile.mkstemp(suffix='.png', dir=ASSETS_DIR)
        os.close(fd)
        try:
            from member_intro_media import FFMPEG as ffmpeg
            result = subprocess.run(
                [
                    ffmpeg, '-y', '-ss', f'{timestamp:.3f}', '-i', video_path,
                    '-frames:v', '1', '-vf', f'scale={poster_w}:{poster_h},setsar=1',
                    temporary,
                ],
                capture_output=True,
                text=True,
                timeout=30,
            )
            if result.returncode != 0 or os.path.getsize(temporary) == 0:
                return fallback
            os.replace(temporary, poster_path)
            return poster_path
        finally:
            try:
                os.unlink(temporary)
            except FileNotFoundError:
                pass
    except Exception as exc:
        log.warning('content video poster unavailable for %s: %s', video_path, exc)
        return fallback


def _add_video_with_black_bg(slide, video_path, left, top, width, height, autoplay=False):
    """
    Add a video to a slide with a black rectangle background.
    If video file doesn't exist, just shows the black rectangle.
    Always uses a black poster frame instead of the speaker icon.

    The black rectangle fills the whole slot; the movie is contain-fit inside
    it (aspect ratio kept, centred) so a portrait video is never stretched.
    """
    # Always add black rectangle as background
    bg = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        left=int(left), top=int(top),
        width=int(width), height=int(height),
    )
    bg.fill.solid()
    bg.fill.fore_color.rgb = RGBColor(0x00, 0x00, 0x00)
    bg.line.fill.background()

    is_url = video_path and (video_path.startswith('http://') or video_path.startswith('https://'))
    if is_url:
        # URL-hosted videos cannot be embedded directly -- skip silently
        return None
    if video_path and os.path.exists(video_path):
        size = _video_display_size(video_path)
        if size is None:
            log.warning("skipping content video with unavailable display dimensions: %s", video_path)
            return None
        m_left, m_top, m_width, m_height = _video_contain_rect(
            left, top, width, height, *size)
        poster_path = _content_video_poster(video_path, m_width, m_height)
        movie_shape = slide.shapes.add_movie(
            video_path,
            left=int(m_left), top=int(m_top),
            width=int(m_width), height=int(m_height),
            mime_type='video/mp4',
            poster_frame_image=poster_path,
        )
        if autoplay:
            _set_video_autoplay(slide, movie_shape)
        return movie_shape
    return None


def _add_pptx_hyperlink(shape, relative_target):
    """Attach an external-presentation hyperlink to a shape.

    Uses a raw OPC rel with ``TargetMode=External`` plus an
    ``action="ppaction://hlinkpres"`` attribute on ``<a:hlinkClick>``. That is
    the exact OOXML PowerPoint writes when you use
    *Insert -> Action -> Hyperlink to -> Other PowerPoint Presentation*:
    clicking the shape in slideshow mode launches the target deck in slideshow
    and returns to the caller when the child ends.

    ``relative_target`` must be a forward-slash relative path like
    ``"./presentations/presentation-1.pptx"`` — absolute paths will not survive
    the trip across machines.
    """
    from lxml import etree
    slide_part = shape.part
    rel_id = slide_part.relate_to(
        relative_target,
        reltype="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    nvSpPr = shape._element.find(qn("p:nvSpPr"))
    cNvPr = nvSpPr.find(qn("p:cNvPr"))
    hlink = etree.SubElement(cNvPr, qn("a:hlinkClick"))
    hlink.set(qn("r:id"), rel_id)
    hlink.set("action", "ppaction://hlinkpres")


# ── Click actions on photos / shapes (A2.10) ────────────────────────────────
#
# Lets a member's photo on (e.g.) a multi_person slide jump straight to
# their video / weekly_presentation slide when the deck is shown in
# slideshow mode — no separate "click here to play" interstitial needed.
# Two flavors: internal slide jump and external URL. Both work on Picture
# (``<p:pic>``) and Shape (``<p:sp>``) elements; ``cNvPr`` lives under
# different parents so the helpers walk both.

def _add_shape_internal_slide_link(shape, target_slide):
    """Make clicking ``shape`` jump to ``target_slide`` in the same deck.

    Writes ``ppaction://hlinksldjump`` on ``<a:hlinkClick>`` plus a slide
    relationship from this slide to ``target_slide``. Returns the rel id
    on success or ``None`` if the shape couldn't be tagged (defensive —
    some custom shape constructions skip ``cNvPr``).
    """
    return _set_shape_click_action(
        shape,
        target=target_slide.part,
        action="ppaction://hlinksldjump",
        reltype="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide",
        is_external=False,
    )


def _add_shape_url_link(shape, url):
    """Make clicking ``shape`` open an external URL.

    Useful when a chapter wants member photos to point at YouTube / Vimeo
    instead of an embedded video slide. Returns the rel id or ``None``.
    """
    return _set_shape_click_action(
        shape,
        target=url,
        action=None,  # plain URL hyperlink; no ppaction attribute
        reltype="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )


def _set_shape_click_action(shape, target, action, reltype, is_external):
    """Generic click-action installer used by the helpers above."""
    from lxml import etree
    slide_part = shape.part
    rel_id = slide_part.relate_to(
        target,
        reltype=reltype,
        is_external=is_external,
    )
    cNvPr = _find_cNvPr(shape._element)
    if cNvPr is None:
        return None
    existing = cNvPr.find(qn("a:hlinkClick"))
    if existing is not None:
        cNvPr.remove(existing)
    hlink = etree.SubElement(cNvPr, qn("a:hlinkClick"))
    hlink.set(qn("r:id"), rel_id)
    if action:
        hlink.set("action", action)
    return rel_id


def _find_cNvPr(element):
    """Locate ``cNvPr`` under either ``nvSpPr`` (shapes) or ``nvPicPr`` (pictures)."""
    for parent_tag in ("p:nvSpPr", "p:nvPicPr"):
        parent = element.find(qn(parent_tag))
        if parent is not None:
            cNvPr = parent.find(qn("p:cNvPr"))
            if cNvPr is not None:
                return cNvPr
    return None


def _add_title(slide, text, font_size=38, color=RED, top=0.35, bold=True, italic=False):
    """Add a centered title at the top of the slide."""
    title_w = SLIDE_W - Inches(1.0)
    txBox = slide.shapes.add_textbox(
        left=Inches(0.5),
        top=Inches(top),
        width=title_w,
        height=Inches(0.9),
    )
    tf = txBox.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = Pt(font_size)
    p.font.color.rgb = color
    p.font.bold = bold
    p.font.italic = italic
    p.alignment = PP_ALIGN.CENTER
    mark_title(slide, txBox)        # R5: BASE_LAYOUT restyles every title from this mark
    return txBox


def place_lt20_grid_title(title_shape, text):
    """Apply the owner's raised LT20 photo-grid title position and measured fit.

    This is called only for BASE_LAYOUT rectangular grids with two to eight
    people; hero and champion title positions intentionally remain untouched.
    """
    sizes = {
        "visitor host team - members": 33,
        "double diamond club members": 29,
    }
    point_size = sizes.get(str(text or "").strip().casefold(), 35)
    # Keep the sample's title axis while letting the box hug its one-line
    # text. That keeps the *box* clear too, so the later keep-out pass does
    # not move a visually centred title to the right.
    from templates_weekly import _member_width_in
    axis = 2.263 + 7.133 / 2
    # The title helper normally carries 0.05-in side margins.  Remove them
    # here and retain only a 0.02-in measured breathing room, so a long title
    # remains centred on the sample axis without its *box* entering a header
    # keep-out zone.
    title_shape.text_frame.margin_left = Inches(0)
    title_shape.text_frame.margin_right = Inches(0)
    width = min(7.133, _member_width_in(str(text or ""), point_size, "Arial", True) + 0.02)
    title_shape.left = Inches(axis - width / 2)
    title_shape.top = Inches(0.988)
    title_shape.width = Inches(width)
    title_shape.height = Inches(0.677)
    title_shape.text_frame.word_wrap = False
    for paragraph in title_shape.text_frame.paragraphs:
        paragraph.font.size = Pt(point_size)
    return title_shape


def compute_crop_fractions(src_w, src_h, crop_x, crop_y, zoom, target_aspect):
    """Convert (cropX, cropY, zoom) form coords into python-pptx
    crop_left/top/right/bottom fractions, honoring the source image's
    aspect ratio.

    The form lays the image out at "cover" size in a frame with
    ``target_aspect`` (e.g. 3.8/4.5 portrait pill). At zoom z the
    visible source rectangle is centered on (crop_x, crop_y).

    When the source is wider than the frame, the frame fully fills the
    source HEIGHT; visible_w shrinks proportionally. When taller, the
    reverse applies. This matches the front-end PhotoPositioner's drag/
    zoom math — what the member sees is what gets printed.

    Args:
        src_w, src_h: source image dimensions in pixels.
        crop_x, crop_y: 0..1 source-image fractions at the frame center.
        zoom: 1..5 zoom multiplier (1.0 = fit-cover).
        target_aspect: width/height of the destination frame.

    Returns:
        (left, top, right, bottom) — each a 0..1 fraction of the source
        to crop off that side. python-pptx expects these on
        ``Picture.crop_left/top/right/bottom``.
    """
    z = max(1.0, float(zoom))
    src_aspect = float(src_w) / float(src_h) if src_h else 1.0
    if src_aspect >= target_aspect:
        # Source wider than frame → frame fills source height entirely.
        visible_h = 1.0 / z
        visible_w = visible_h * target_aspect / src_aspect
    else:
        # Source taller than frame → frame fills source width entirely.
        visible_w = 1.0 / z
        visible_h = visible_w * src_aspect / target_aspect
    # Clamp so the cropped window stays inside [0, 1] on both axes.
    left = max(0.0, min(1.0 - visible_w, float(crop_x) - visible_w / 2.0))
    top = max(0.0, min(1.0 - visible_h, float(crop_y) - visible_h / 2.0))
    right = max(0.0, 1.0 - left - visible_w)
    bottom = max(0.0, 1.0 - top - visible_h)
    return left, top, right, bottom


def compute_trimmed_crop_fractions(src_w, src_h, crop_x, crop_y, zoom, target_aspect, inset=0):
    """``compute_crop_fractions`` on the image minus ``inset`` px on every side (a baked-in red frame).

    ``crop_x`` / ``crop_y`` stay fractions of the FULL image (what the member saw in the form); they are
    re-expressed against the usable area, the usual crop is computed there, and the result is mapped back to
    fractions of the full image.  ``inset <= 0`` is exactly ``compute_crop_fractions``.
    """
    if inset <= 0 or src_w - 2 * inset < 1 or src_h - 2 * inset < 1:
        return compute_crop_fractions(src_w, src_h, crop_x, crop_y, zoom, target_aspect)
    uw, uh = src_w - 2.0 * inset, src_h - 2.0 * inset
    ux = max(0.0, min(1.0, (float(crop_x) * src_w - inset) / uw))
    uy = max(0.0, min(1.0, (float(crop_y) * src_h - inset) / uh))
    l, t, r, b = compute_crop_fractions(uw, uh, ux, uy, zoom, target_aspect)
    return (
        (inset + l * uw) / src_w, (inset + t * uh) / src_h,
        (inset + r * uw) / src_w, (inset + b * uh) / src_h,
    )


def _baked_frame_inset(image_path):
    """Rect mode only: pixels of a baked-in red frame to crop off every side of ``image_path`` (0 = none).

    Stored files are never modified; the crop is applied through the picture's source rectangle.
    """
    if not photo_rect_mode():
        return 0
    from photo_trim import baked_frame_inset
    return baked_frame_inset(image_path)


# Aspect (w/h) above which a person photo box is narrowed in rect mode, and the aspect it is narrowed to.
PORTRAIT_NORMALISE_ABOVE = 0.94
PORTRAIT_NORMALISED_ASPECT = 0.90


def photo_rect_mode():
    """True only inside a BASE_LAYOUT build whose chapter theme asks for plain rectangular portraits.

    LEGACY builds (no chapter theme, or ``chromeMode != BASE_LAYOUT``) get ``None`` from
    ``current_chapter_theme()`` and therefore never take a rect-mode branch.
    """
    from theme_runtime import current_chapter_theme
    chapter_theme = current_chapter_theme()
    return bool(chapter_theme) and chapter_theme.get('photoShape') == 'rect'


def normalise_portrait_box(left, width, height):
    """Rect mode portrait normalisation: ``(left, width)`` for a person photo box.

    A box wider than aspect 0.94 (w/h) is narrowed to 0.90 around its horizontal centre; its height and top
    are kept by the caller. Boxes already at or below 0.94 are returned unchanged.
    """
    if not height or height <= 0 or width <= 0:
        return left, width
    if float(width) / float(height) <= PORTRAIT_NORMALISE_ABOVE:
        return left, width
    new_width = PORTRAIT_NORMALISED_ASPECT * height
    return left + (width - new_width) / 2.0, new_width


def _remember_person_photo(slide, shape):
    """Record (rect mode) that ``shape`` is a person photo, picture or placeholder, so a later resize can re-normalise it."""
    ids = getattr(slide, '_person_photo_ids', None)
    if ids is None:
        ids = slide._person_photo_ids = set()
    ids.add(shape.shape_id)


def renormalise_person_photo(slide, shape):
    """Rect mode only: narrow a person photo that a bound slot has resized to a near-square or wide box.

    Keeps height and top, centres horizontally. No-op outside rect mode and for shapes that are not person photos.
    """
    if not photo_rect_mode():
        return False
    ids = getattr(slide, '_person_photo_ids', None) or ()
    if getattr(shape, 'shape_id', None) not in ids:
        return False
    left, width = normalise_portrait_box(shape.left, shape.width, shape.height)
    if width == shape.width:
        return False
    shape.left, shape.width = int(round(left)), int(round(width))
    return True


def _remember_portrait_crop(slide, pic, crop_x, crop_y, crop_zoom, fit):
    """Record the crop intent of a portrait added by ``_add_rounded_photo``.

    The registry lives on the Python slide object (never serialised) and is
    keyed by shape id. ``fit='stretch'`` pictures are not recorded: they are
    deliberately uncropped.
    """
    if fit == 'stretch' and (crop_x is None or crop_y is None or crop_zoom is None):
        return
    registry = getattr(slide, '_portrait_crop_intent', None)
    if registry is None:
        registry = slide._portrait_crop_intent = {}
    if crop_x is not None and crop_y is not None and crop_zoom is not None:
        try:
            registry[pic.shape_id] = (float(crop_x), float(crop_y), float(crop_zoom))
            return
        except (TypeError, ValueError):
            pass
    registry[pic.shape_id] = (0.5, 0.35, 1.0)


def _remember_trim_inset(slide, pic, inset):
    """Record (rect mode) the baked-frame inset of a portrait so ``refit_portrait_crop`` keeps trimming it."""
    if inset > 0:
        insets = getattr(slide, '_portrait_trim_inset', None)
        if insets is None:
            insets = slide._portrait_trim_inset = {}
        insets[pic.shape_id] = int(inset)


def refit_portrait_crop(slide, pic):
    """Recompute a portrait's crop for the frame it currently occupies.

    A builder crops its picture for the builder's own frame; when a bound
    layout then resizes the picture, the old crop would stretch the portrait.
    The member's crop centre and zoom (or the default cover crop, centre x,
    35 % y) are re-applied against the picture's final aspect ratio. Pictures
    that were not created by ``_add_rounded_photo`` (or were stretched on
    purpose) are left untouched. Returns True when a crop was written.
    """
    registry = getattr(slide, '_portrait_crop_intent', None) or {}
    intent = registry.get(getattr(pic, 'shape_id', None))
    if intent is None or not pic.width or not pic.height:
        return False
    crop_x, crop_y, zoom = intent
    try:
        src_w, src_h = pic.image.size
    except Exception:
        return False
    inset = (getattr(slide, '_portrait_trim_inset', None) or {}).get(pic.shape_id, 0)
    left, top, right, bottom = compute_trimmed_crop_fractions(
        src_w=src_w, src_h=src_h, crop_x=crop_x, crop_y=crop_y, zoom=zoom,
        target_aspect=float(pic.width) / float(pic.height), inset=inset,
    )
    pic.crop_left, pic.crop_top, pic.crop_right, pic.crop_bottom = left, top, right, bottom
    return True


def _add_rounded_photo(
    slide, image_path, left, top, width, height,
    border_color=None, ring_color_hex=None, ring_pt=2,
    crop_x=None, crop_y=None, crop_zoom=None,
    click_target_slide=None, click_url=None,
    fit='cover',
):
    """Add a photo with pill-shaped (roundRect adj=50000) crop and a border.

    By default (ring_color_hex=None) renders the legacy 2pt #BFBFBF grey
    border — zero behavior change for existing callers.

    When ring_color_hex is provided, the border is drawn in that color at
    ring_pt thickness (default 3 used by callers that opt in). Expected
    format is a 6-digit hex string with an optional leading ``#``
    (e.g. "#4caf50" or "4CAF50"). Malformed values (wrong length, non-hex
    characters) fall back to the legacy 2pt #BFBFBF grey "no ring" border.
    Used by weekly_presentation / referrals_testimonials main photos to show
    the member's previous-month score color.

    When crop_x / crop_y / crop_zoom are all provided (the member dragged /
    zoomed the photo in the form's PhotoPositioner), an additional source
    rectangle crop is applied via python-pptx ``Picture.crop_*``. The
    width/height args still describe the destination box; crop_* drives
    which slice of the source ends up in that box. NULL on any of the
    three falls back to ``fit``.

    ``fit='cover'`` (default) crops the source to the destination box's
    aspect (top-biased, crop_y=0.35) so the image is never stretched.
    ``fit='stretch'`` keeps the legacy behaviour (whole image forced into
    the box with no crop).

    A2.10: Optional ``click_target_slide`` / ``click_url`` kwargs make the
    photo a hyperlink in slideshow mode. Set ``click_target_slide`` to
    another slide in the deck (e.g. a member's video / weekly_presentation
    slide) so clicking the photo skips straight there. Set ``click_url``
    to point at an external video URL instead. ``click_target_slide``
    wins when both are supplied. Returns the picture/placeholder shape
    so callers can attach further click actions or rels themselves.
    """
    from lxml import etree

    rect_mode = photo_rect_mode()
    if rect_mode:
        # Plain portrait rectangle: a box wider than aspect 0.94 is narrowed to 0.90 about its centre.
        left, width = normalise_portrait_box(left, width, height)

    # Resolve ring color / width. When ring_color_hex is given AND parses
    # successfully, use it at the caller's ring_pt (typically 3pt).
    # Otherwise fall back to the legacy 2pt #BFBFBF grey border — this is
    # the documented "no ring" contract, so a malformed hex must not break
    # slide rendering.
    ring_rgb = None
    line_hex_xml = None
    line_width_emu = None
    line_width_pt = None
    has_status_ring = False
    if ring_color_hex:
        hex_clean = ring_color_hex.lstrip('#').upper()
        try:
            if len(hex_clean) != 6:
                raise ValueError(f"expected 6 hex chars, got {len(hex_clean)}")
            r = int(hex_clean[0:2], 16)
            g = int(hex_clean[2:4], 16)
            b = int(hex_clean[4:6], 16)
            ring_rgb = RGBColor(r, g, b)
            line_hex_xml = hex_clean
            line_width_emu = int(Pt(ring_pt))
            line_width_pt = ring_pt
            has_status_ring = True
        except (ValueError, TypeError):
            # Malformed hex → fall through to legacy grey below
            ring_rgb = None

    if ring_rgb is None:
        ring_rgb = RGBColor(0xBF, 0xBF, 0xBF)
        line_hex_xml = 'BFBFBF'
        line_width_emu = 25400  # 2pt
        line_width_pt = 2

    if image_path and os.path.exists(image_path):
        pic = slide.shapes.add_picture(
            image_path,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        # Remember how this portrait is cropped so a bound layout that later
        # resizes the picture can recompute the crop for the FINAL frame.
        _remember_portrait_crop(slide, pic, crop_x, crop_y, crop_zoom, fit)
        # Rect mode: a thin red frame baked into the photo's pixels is cropped away (stored file untouched).
        trim_inset = _baked_frame_inset(image_path)
        _remember_trim_inset(slide, pic, trim_inset)
        # Apply per-member crop positioning when all three coords are set.
        # NULL on any → fall back to default fit (whole image scaled into
        # the destination box, cropped only by the pill shape below).
        if crop_x is not None and crop_y is not None and crop_zoom is not None:
            try:
                from PIL import Image
                with Image.open(image_path) as src_img:
                    src_w, src_h = src_img.size
                target_aspect = float(width) / float(height) if height else 1.0
                cl, ct, cr, cb = compute_trimmed_crop_fractions(
                    src_w=src_w, src_h=src_h,
                    crop_x=float(crop_x), crop_y=float(crop_y),
                    zoom=float(crop_zoom),
                    target_aspect=target_aspect, inset=trim_inset,
                )
                pic.crop_left = cl
                pic.crop_top = ct
                pic.crop_right = cr
                pic.crop_bottom = cb
            except Exception:
                # Pillow open failure or weird image format — silently
                # fall back to no crop. The pill shape still crops the
                # output, so the slide renders something reasonable.
                pass
        elif fit != 'stretch':
            # No member crop: cover-crop to the box aspect instead of
            # stretching the source into it.
            try:
                from PIL import Image
                with Image.open(image_path) as src_img:
                    src_w, src_h = src_img.size
                target_aspect = float(width) / float(height) if height else 1.0
                src_aspect = float(src_w) / float(src_h) if src_h else 1.0
                if trim_inset > 0 or abs(src_aspect - target_aspect) >= 0.005:
                    cl, ct, cr, cb = compute_trimmed_crop_fractions(
                        src_w=src_w, src_h=src_h,
                        crop_x=0.5, crop_y=0.35, zoom=1.0,
                        target_aspect=target_aspect, inset=trim_inset,
                    )
                    pic.crop_left = cl
                    pic.crop_top = ct
                    pic.crop_right = cr
                    pic.crop_bottom = cb
            except Exception:
                pass
        elif trim_inset > 0:
            # fit='stretch' without a member crop: still drop the baked-in frame (uniform inset).
            try:
                src_w, src_h = pic.image.size
                pic.crop_left = pic.crop_right = trim_inset / float(src_w)
                pic.crop_top = pic.crop_bottom = trim_inset / float(src_h)
            except Exception:
                pass
        spPr = pic._element.spPr
        for child in list(spPr):
            if child.tag.endswith('prstGeom'):
                spPr.remove(child)
        prstGeom = etree.SubElement(spPr, qn('a:prstGeom'))
        if rect_mode:
            # LT20: plain rectangle, no fill. The outline is a status ring (rectangular border in the ring
            # colour, at the caller's width) when a ring colour was given, otherwise no outline at all.
            prstGeom.set('prst', 'rect')
            etree.SubElement(prstGeom, qn('a:avLst'))
            ln = etree.SubElement(spPr, qn('a:ln'))
            if has_status_ring:
                ln.set('w', str(line_width_emu))
                # LT20's thick traffic-light ring must not grow beyond the
                # saved photo frame: the adjacent timer and orange art touch
                # that outer edge. Drawing inward keeps their geometry clear.
                ln.set('algn', 'in')
                lnFill = etree.SubElement(ln, qn('a:solidFill'))
                lnClr = etree.SubElement(lnFill, qn('a:srgbClr'))
                lnClr.set('val', line_hex_xml)
            else:
                etree.SubElement(ln, qn('a:noFill'))
            etree.SubElement(spPr, qn('a:effectLst'))
            _remember_person_photo(slide, pic)
        else:
            prstGeom.set('prst', 'roundRect')
            avLst = etree.SubElement(prstGeom, qn('a:avLst'))
            gd = etree.SubElement(avLst, qn('a:gd'))
            gd.set('name', 'adj')
            gd.set('fmla', 'val 50000')
            # White fill with shade (matches 13april reference — adds subtle depth)
            solidFill = etree.SubElement(spPr, qn('a:solidFill'))
            srgbClr = etree.SubElement(solidFill, qn('a:srgbClr'))
            srgbClr.set('val', 'FFFFFF')
            shade = etree.SubElement(srgbClr, qn('a:shade'))
            shade.set('val', '85000')
            # Border: colored ring when ring_color_hex given, else 2pt #BFBFBF
            ln = etree.SubElement(spPr, qn('a:ln'))
            ln.set('w', str(line_width_emu))
            lnFill = etree.SubElement(ln, qn('a:solidFill'))
            lnClr = etree.SubElement(lnFill, qn('a:srgbClr'))
            lnClr.set('val', line_hex_xml)
            # Empty effects list (matches reference)
            etree.SubElement(spPr, qn('a:effectLst'))
        target_shape = pic
    else:
        if rect_mode:
            # Missing photo in rect mode: a plain #DDDDDD rectangle, outlined only by a status ring.
            ph = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE,
                left=int(left), top=int(top),
                width=int(width), height=int(height),
            )
            ph.fill.solid()
            ph.fill.fore_color.rgb = RGBColor(0xDD, 0xDD, 0xDD)
            if has_status_ring:
                ph.line.color.rgb = ring_rgb
                ph.line.width = Pt(line_width_pt)
                ph._element.spPr.find(qn('a:ln')).set('algn', 'in')
            else:
                ph.line.fill.background()
            _remember_person_photo(slide, ph)
        else:
            ph = slide.shapes.add_shape(
                MSO_SHAPE.ROUNDED_RECTANGLE,
                left=int(left), top=int(top),
                width=int(width), height=int(height),
            )
            ph.adjustments[0] = 0.5
            ph.fill.solid()
            ph.fill.fore_color.rgb = RGBColor(0xDD, 0xDD, 0xDD)
            ph.line.color.rgb = ring_rgb
            ph.line.width = Pt(line_width_pt)
        tf = ph.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = "No Photo"
        p.font.size = Pt(12)
        p.font.color.rgb = GRAY
        p.alignment = PP_ALIGN.CENTER
        target_shape = ph

    # A2.10 — optional click action. Internal slide jump wins over URL
    # when both are supplied (more useful for the "click photo to play
    # the member's video" flow that motivated this).
    if click_target_slide is not None:
        _add_shape_internal_slide_link(target_shape, click_target_slide)
    elif click_url:
        _add_shape_url_link(target_shape, click_url)

    return target_shape


def _add_label(slide, text, left, top, width, font_size=16, color=BLACK, bold=True, align=PP_ALIGN.CENTER):
    """Add a text label."""
    txBox = slide.shapes.add_textbox(
        left=int(left), top=int(top),
        width=int(width), height=Inches(0.5),
    )
    tf = txBox.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = Pt(font_size)
    p.font.color.rgb = color
    p.font.bold = bold
    p.alignment = align
    return txBox


def _add_multiline_label(slide, lines, left, top, width, font_sizes=None, colors=None, bolds=None, align=PP_ALIGN.CENTER):
    """Add a multi-line text label with per-line formatting."""
    height = Inches(0.35 * len(lines))
    txBox = slide.shapes.add_textbox(
        left=int(left), top=int(top),
        width=int(width), height=int(height),
    )
    tf = txBox.text_frame
    tf.word_wrap = True

    for i, line_text in enumerate(lines):
        if i == 0:
            p = tf.paragraphs[0]
        else:
            p = tf.add_paragraph()
        p.text = line_text
        p.font.size = Pt((font_sizes or [14])[min(i, len(font_sizes or [14]) - 1)])
        p.font.color.rgb = (colors or [BLACK])[min(i, len(colors or [BLACK]) - 1)]
        p.font.bold = (bolds or [True])[min(i, len(bolds or [True]) - 1)]
        p.alignment = align

    return txBox
