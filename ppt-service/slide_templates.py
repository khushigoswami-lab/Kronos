"""
BNI Kronos PPT Maker — Slide Templates
All 10+ slide types for the weekly BNI Kronos chapter meeting.
"""

import os
import io
import json
import math
import subprocess
import tempfile
from datetime import datetime

import imageio_ffmpeg

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE


def title_case(text: str) -> str:
    """Capitalize first letter of each word, preserving abbreviations like 'CA', 'Dr.'."""
    if not text:
        return text
    words = text.split()
    result = []
    for w in words:
        # Preserve all-caps words (2+ chars) like 'CA', 'LVH', 'IT'
        if len(w) >= 2 and w.isupper() and not w.endswith('.'):
            result.append(w)
        else:
            result.append(w[0].upper() + w[1:] if len(w) > 0 else w)
    return ' '.join(result)


def fit_font_size(text: str, max_pt: int, thresholds: list[tuple[int, int]] | None = None) -> Pt:
    """Return a font size that fits the text length. thresholds: [(max_chars, pt_size), ...]"""
    if thresholds is None:
        thresholds = [(18, max_pt), (24, max_pt - 8), (30, max_pt - 14), (40, max_pt - 18)]
    for max_chars, pt in thresholds:
        if len(text) <= max_chars:
            return Pt(pt)
    return Pt(thresholds[-1][1])
from pptx.oxml.ns import qn

# ── Paths ──────────────────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ASSETS_DIR = os.path.join(BASE_DIR, 'static', 'assets')
BNI_LOGO = os.path.join(ASSETS_DIR, 'bni_logo.png')
LT_LOGO = os.path.join(ASSETS_DIR, 'lt19_logo.png')
ICONS_DIR = os.path.join(ASSETS_DIR, 'icons')

# ── Brand colors ───────────────────────────────────────────────────
RED = RGBColor(0xC8, 0x10, 0x2E)
DARK_RED = RGBColor(0xB0, 0x0E, 0x28)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
BLACK = RGBColor(0x22, 0x22, 0x22)
DARK_GRAY = RGBColor(0x33, 0x33, 0x33)
GRAY = RGBColor(0x66, 0x66, 0x66)

# ── Slide dimensions (16:9 widescreen) ─────────────────────────────
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)

HASHTAG_TEXT = "#KronosFirst  #OneKronos100Possibilities  #BondingtoBusiness"

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
COUNTDOWN_CACHE = {}  # cache generated countdown videos by duration


def generate_countdown_video(duration=30, size=400, output_dir=None):
    """
    Generate a prominent countdown video with:
    - Dark semi-transparent background
    - Large white countdown number (30 → 0)
    - Red shrinking progress bar at bottom
    - Red accent ring around number
    Caches by (duration, size) to avoid regenerating.
    """
    if output_dir is None:
        output_dir = os.path.join(ASSETS_DIR)
    os.makedirs(output_dir, exist_ok=True)

    output_path = os.path.join(output_dir, f'countdown_{duration}s_{size}px.mp4')

    # Return cached if exists
    if os.path.exists(output_path) and output_path in COUNTDOWN_CACHE:
        return output_path

    fontsize = int(size * 0.45)  # Large countdown number
    bar_h = max(8, int(size * 0.04))

    cmd = [
        FFMPEG, '-y',
        '-f', 'lavfi',
        '-i', f'color=c=0x1a1a1a:s={size}x{size}:d={duration}:r=30',
        '-vf', (
            # Red progress bar at bottom (shrinks over time)
            f"drawbox=x=0:y={size - bar_h}:w='iw*({duration}-t)/{duration}':h={bar_h}:color=0xCC0000@0.95:t=fill,"
            # Dark red track bar (full width, behind progress)
            f"drawbox=x=0:y={size - bar_h}:w=iw:h={bar_h}:color=0x440000@0.5:t=fill,"
            # Countdown number centered
            f"drawtext=text='%{{eif\\:{duration}-t\\:d}}':"
            f"fontsize={fontsize}:fontcolor=white:"
            f"x=(w-tw)/2:y=(h-th)/2-{bar_h},"
            # "seconds" label below number
            f"drawtext=text='sec':"
            f"fontsize={int(fontsize * 0.2)}:fontcolor=0x999999:"
            f"x=(w-tw)/2:y=(h/2)+{int(fontsize * 0.35)}"
        ),
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-pix_fmt', 'yuv420p',
        '-t', str(duration),
        output_path,
    ]

    result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if result.returncode != 0:
        raise RuntimeError(f"Countdown video generation failed: {result.stderr}")

    COUNTDOWN_CACHE[output_path] = True
    return output_path


# ═══════════════════════════════════════════════════════════════════
#  COMMON CHROME — added to every slide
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
    # Logo only — no chapter name text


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

    # The timing XML that PowerPoint uses for "play automatically"
    timing_xml = f'''<p:timing xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"
                               xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
      <p:tnLst>
        <p:par>
          <p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">
            <p:childTnLst>
              <p:seq concurrent="1" nextAc="seek">
                <p:cTn id="2" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq">
                  <p:stCondLst>
                    <p:cond evt="onClick" delay="0">
                      <p:tgtEl>
                        <p:spTgt spid="{sp_id}"/>
                      </p:tgtEl>
                    </p:cond>
                  </p:stCondLst>
                  <p:endSync evt="end" delay="0">
                    <p:rtn val="all"/>
                  </p:endSync>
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
                                <p:cmd type="call" cmd="togglePause">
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
                <p:cMediaNode vol="0">
                  <p:cTn id="6" fill="hold" display="0">
                    <p:stCondLst>
                      <p:cond delay="indefinite"/>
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

    # Replace with auto-start version (fullDur triggers on slide load)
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
    """Add all common BNI chrome to a slide."""
    _add_bni_logo_top_right(slide)
    _add_lt_logo_bottom_left(slide)
    _add_red_hashtag_bar(slide)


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


def _generate_countdown_poster(duration=30, size=400):
    """Generate a poster image for countdown: black bg with white number using ffmpeg."""
    poster_path = os.path.join(ASSETS_DIR, f'countdown_poster_{duration}s_{size}px.png')
    if os.path.exists(poster_path):
        return poster_path

    cmd = [
        FFMPEG, '-y',
        '-f', 'lavfi',
        '-i', f'color=c=0x1a1a1a:s={size}x{size}:d=1:r=1',
        '-vf', (
            f"drawtext=text='{duration}':"
            f"fontsize={int(size * 0.45)}:fontcolor=white:"
            f"x=(w-tw)/2:y=(h-th)/2-10,"
            f"drawtext=text='sec':"
            f"fontsize={int(size * 0.09)}:fontcolor=0x999999:"
            f"x=(w-tw)/2:y=(h/2)+{int(size * 0.2)},"
            f"drawbox=x=0:y={size-8}:w=iw:h=8:color=0xCC0000@0.95:t=fill"
        ),
        '-frames:v', '1',
        poster_path,
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    if result.returncode != 0:
        # Fallback to plain black
        return _generate_black_poster(size, size)
    return poster_path


def _add_video_with_black_bg(slide, video_path, left, top, width, height, autoplay=False):
    """
    Add a video to a slide with a black rectangle background.
    If video file doesn't exist, just shows the black rectangle.
    Always uses a black poster frame instead of the speaker icon.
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
        # URL-hosted videos cannot be embedded directly — skip silently
        return None
    if video_path and os.path.exists(video_path):
        poster_path = _generate_black_poster()
        movie_shape = slide.shapes.add_movie(
            video_path,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
            mime_type='video/mp4',
            poster_frame_image=poster_path,
        )
        if autoplay:
            _set_video_autoplay(slide, movie_shape)
        return movie_shape
    return None


def _add_title(slide, text, font_size=38, color=RED, top=0.15, bold=True, italic=False):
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
    return txBox


def _add_rounded_photo(slide, image_path, left, top, width, height, border_color=RED):
    """Add a photo with a rounded-corner red border frame."""
    # Draw rounded rectangle border first
    border_pad = Inches(0.08)
    border = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        left=int(left - border_pad),
        top=int(top - border_pad),
        width=int(width + border_pad * 2),
        height=int(height + border_pad * 2),
    )
    border.fill.background()
    border.line.color.rgb = border_color
    border.line.width = Pt(3)
    # Adjust corner rounding
    border.adjustments[0] = 0.05

    # Add the actual photo
    if image_path and os.path.exists(image_path):
        slide.shapes.add_picture(
            image_path,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
    else:
        # Placeholder gray box when no photo
        ph = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        ph.fill.solid()
        ph.fill.fore_color.rgb = RGBColor(0xDD, 0xDD, 0xDD)
        ph.line.fill.background()
        tf = ph.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = "No Photo"
        p.font.size = Pt(12)
        p.font.color.rgb = GRAY
        p.alignment = PP_ALIGN.CENTER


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


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 1: Welcome Slide
# ═══════════════════════════════════════════════════════════════════

def build_welcome_slide(prs, data=None):
    """
    Welcome slide with center BNI logo, KRONOS text, and date.
    data: { 'date': '25- March - 2026' } (optional, auto-generates if missing)
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])

    _add_chrome(slide)

    # "WELCOME TO" — centered, black per PLAN.md
    txBox = slide.shapes.add_textbox(
        left=Inches(2.5), top=Inches(0.15),
        width=Inches(8.333), height=Inches(0.8),
    )
    tf = txBox.text_frame
    p = tf.paragraphs[0]
    p.text = "WELCOME TO"
    p.font.size = Pt(40)
    p.font.color.rgb = BLACK
    p.alignment = PP_ALIGN.CENTER

    # Center BNI logo — 0.5" below title
    center_logo_w = Inches(4.5)
    center_logo_h = Inches(2.4)
    if os.path.exists(BNI_LOGO):
        slide.shapes.add_picture(
            BNI_LOGO,
            left=int((SLIDE_W - center_logo_w) / 2),
            top=Inches(1.5),
            width=center_logo_w, height=center_logo_h,
        )

    # Date below logo
    date_text = data.get('date', '')
    if not date_text:
        now = datetime.now()
        date_text = f"{now.day} - {now.strftime('%B')} - {now.year}"

    txBox3 = slide.shapes.add_textbox(
        left=Inches(2.5), top=Inches(4.4),
        width=Inches(8.333), height=Inches(0.7),
    )
    tf3 = txBox3.text_frame
    p3 = tf3.paragraphs[0]
    p3.text = date_text
    p3.font.size = Pt(32)
    p3.font.color.rgb = BLACK
    p3.font.bold = True
    p3.alignment = PP_ALIGN.CENTER

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 2: National Anthem / Video Slide
# ═══════════════════════════════════════════════════════════════════

def build_video_slide(prs, data=None):
    """
    Video slide with title and embedded video placeholder.
    data: { 'title': 'National Anthem', 'video_path': '...' }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', '')
    if title:
        _add_title(slide, title, font_size=40, color=RED, top=0.15)

    # Video area — full slide if no title, otherwise below title
    video_path = data.get('video_path', '')
    vid_left = Inches(0.5) if not title else Inches(2.0)
    vid_top = Inches(0.3) if not title else Inches(1.3)
    vid_w = Inches(12.333) if not title else Inches(9.333)
    vid_h = Inches(6.5) if not title else Inches(5.0)

    _add_video_with_black_bg(slide, video_path, vid_left, vid_top, vid_w, vid_h, autoplay=True)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 3: Single Person Spotlight
# ═══════════════════════════════════════════════════════════════════

def build_single_person_slide(prs, data=None):
    """
    Single person with photo and name (e.g., President Announcement).
    data: { 'title': 'President Announcement', 'name': 'Mit Patel', 'photo': '...' }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Announcement')
    italic = str(data.get('italic_title', '')).lower() in ('true', '1', 'yes')
    no_title = str(data.get('no_title', '')).lower() in ('true', '1', 'yes')
    if title and not no_title:
        _add_title(slide, title, font_size=40, color=RED, top=0.15, italic=italic)

    # Center photo — ~2.5 x 3 inches per spacing rules
    photo_w = Inches(2.5)
    photo_h = Inches(3.0)
    photo_left = (SLIDE_W - photo_w) / 2
    photo_top = Inches(1.5)  # 0.5" below title
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Name below photo — Red, bold, 22pt per spacing rules
    name = data.get('name', '')
    if name:
        _add_label(slide, name, Inches(2.5), Inches(4.7), Inches(8.333),
                   font_size=22, color=RED, bold=True)

    # Optional subtitle — Gray/black, 16pt per spacing rules
    subtitle = data.get('subtitle', '')
    if subtitle:
        _add_label(slide, subtitle, Inches(2.5), Inches(5.2), Inches(8.333),
                   font_size=16, color=GRAY, bold=False)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 3b: Side-by-Side (Leadership Team, VH Lead)
#  Photo LEFT (~40%), Role + Name RIGHT (~60%) with gray vertical bar
# ═══════════════════════════════════════════════════════════════════

def build_side_by_side_slide(prs, data=None):
    """
    Leadership Team / VH Lead slide: photo left, role + name right with gray accent bar.
    data: {
        'title': 'Leadership Team',
        'name': 'Mit Patel',
        'subtitle': 'President',  # role
        'photo': '...',
        'italic_title': True,  # Leadership Team + VH Lead have italic titles
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Leadership Team')
    italic = str(data.get('italic_title', '')).lower() in ('true', '1', 'yes')

    # Title — red, bold, optionally italic
    txBox = slide.shapes.add_textbox(
        left=Inches(0.5), top=Inches(0.15),
        width=SLIDE_W - Inches(1.0), height=Inches(0.9),
    )
    tf = txBox.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = title
    p.font.size = Pt(38)
    p.font.color.rgb = RED
    p.font.bold = True
    p.font.italic = italic
    p.alignment = PP_ALIGN.CENTER

    # LEFT side: Photo (~40% of slide width)
    photo_w = Inches(3.5)
    photo_h = Inches(4.2)
    photo_left = Inches(1.2)
    photo_top = Inches(1.5)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # RIGHT side: Gray vertical bar accent + Role + Name (~60%)
    right_left = Inches(6.0)

    # Gray vertical bar
    bar_w = Inches(0.08)
    bar_h = Inches(3.5)
    bar = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        left=int(right_left), top=int(Inches(2.0)),
        width=int(bar_w), height=int(bar_h),
    )
    bar.fill.solid()
    bar.fill.fore_color.rgb = GRAY
    bar.line.fill.background()

    text_left = right_left + Inches(0.4)
    text_w = Inches(5.5)

    # Role (large, black, bold)
    role = data.get('subtitle', '')
    if role:
        role_box = slide.shapes.add_textbox(
            left=int(text_left), top=int(Inches(2.3)),
            width=int(text_w), height=Inches(1.0),
        )
        tf = role_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = role
        p.font.size = Pt(32)
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT

    # Name (large, black, bold) below role
    name = data.get('name', '')
    if name:
        name_box = slide.shapes.add_textbox(
            left=int(text_left), top=int(Inches(3.5)),
            width=int(text_w), height=Inches(1.0),
        )
        tf = name_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = name
        p.font.size = Pt(28)
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 4: Multi-Person Row (3 people) — Chapter Partners
# ═══════════════════════════════════════════════════════════════════

# ═══════════════════════════════════════════════════════════════════
#  GENERIC: Person Grid — max 10 per slide, 5 per row, auto-scaling
# ═══════════════════════════════════════════════════════════════════

def _build_person_grid_slide(prs, title, people, show_role=False, cols=5, max_per_slide=10, title_color=None):
    """
    Build one slide with people arranged in a grid.
    Photos and text auto-scale based on count.
    """
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)
    _add_title(slide, title, font_size=38, color=title_color or RED, top=0.15)

    count = len(people)
    if count == 0:
        return slide

    num_rows = max(1, -(-count // cols))  # ceil division

    # Available area: 0.5" below title (title ends ~1.1") to ~6.8" (before footer)
    avail_h = Inches(5.3)   # vertical space for content
    avail_w = SLIDE_W - Inches(0.8)  # horizontal space
    start_top = Inches(1.15)  # 0.5" gap below title
    label_h = Inches(0.45) if show_role else Inches(0.3)

    # Calculate photo size — target ~2.5 x 3 per spacing rules
    gap_x = Inches(0.4)   # 0.3-0.5" horizontal gap
    gap_y = Inches(0.4)   # 0.3-0.5" vertical gap (was 0.15)
    max_photo_w = (avail_w - gap_x * (cols - 1)) / cols
    max_photo_h = (avail_h - (label_h + gap_y) * num_rows) / num_rows
    # Cap to ~2.5 x 3 per spacing rules
    photo_w = min(max_photo_w, Inches(2.5))
    photo_h = min(max_photo_h, Inches(3.0))
    # Ensure minimum readable size
    photo_w = max(photo_w, Inches(1.2))
    photo_h = max(photo_h, Inches(1.4))

    # Name: Red, bold, 20pt per spacing rules (scale down only for large grids)
    name_size = 20 if count <= 5 else 16 if count <= 8 else 14
    role_size = min(name_size - 2, 16)  # Subtitle: ~16pt gray/black

    row_height = photo_h + label_h + gap_y

    for idx, person in enumerate(people[:max_per_slide]):
        row = idx // cols
        col = idx % cols
        row_count = min(cols, count - row * cols)
        row_w = photo_w * row_count + gap_x * max(0, row_count - 1)
        row_left = (SLIDE_W - row_w) / 2

        left = row_left + col * (photo_w + gap_x)
        top = start_top + row * row_height

        _add_rounded_photo(slide, person.get('photo', ''), left, top, photo_w, photo_h)

        label_lines, label_sizes, label_colors, label_bolds = [], [], [], []
        name = person.get('name', '')
        role = person.get('role', '')
        if name:
            label_lines.append(name)
            label_sizes.append(name_size)
            label_colors.append(RED)       # Name: Red per spacing rules
            label_bolds.append(True)
        if show_role and role:
            label_lines.append(role)
            label_sizes.append(role_size)
            label_colors.append(GRAY)      # Subtitle: Gray per spacing rules
            label_bolds.append(False)
        if label_lines:
            _add_multiline_label(slide, label_lines, left, top + photo_h + Inches(0.03), photo_w,
                                 font_sizes=label_sizes, colors=label_colors, bolds=label_bolds)

    return slide


def _build_person_slides(prs, title, people, show_role=False, cols=5, max_per_slide=10, title_color=None):
    """Build multiple slides if people > max_per_slide, otherwise one slide."""
    slide = None
    for i in range(0, max(1, len(people)), max_per_slide):
        chunk = people[i:i + max_per_slide]
        slide = _build_person_grid_slide(prs, title, chunk, show_role=show_role, cols=cols, max_per_slide=max_per_slide, title_color=title_color)
    return slide


def build_multi_person_slide(prs, data=None):
    """
    Auto-layout multi-person slide with balanced pagination.
    Max 8 per slide, cols=4. Auto-splits into multiple slides if > 8.
    Balanced distribution: 9 → 5+4, 13 → 7+6, 17 → 6+6+5.
    data: {
        'title': 'Silver Club Members',
        'people': [ {'name': '...', 'role': '...', 'photo': '...'}, ... ],
        'title_color': 'black',  # optional
    }
    """
    import math
    data = data or {}
    title = data.get('title', '')
    people = data.get('people', [])
    people = [p for p in people if p.get('name') or p.get('photo') or p.get('role')]
    show_role = any(p.get('role') for p in people)
    tc_str = data.get('title_color', '')
    title_color = BLACK if tc_str == 'black' else None

    max_per_slide = 8
    count = len(people)

    if count == 0:
        return _build_person_grid_slide(prs, title, [], show_role=False, cols=4, max_per_slide=8, title_color=title_color)

    # Calculate balanced split
    num_slides = math.ceil(count / max_per_slide)
    base_size = count // num_slides
    remainder = count % num_slides

    # Build balanced chunks: first `remainder` chunks get base_size+1, rest get base_size
    chunks = []
    idx = 0
    for i in range(num_slides):
        chunk_size = base_size + (1 if i < remainder else 0)
        chunks.append(people[idx:idx + chunk_size])
        idx += chunk_size

    slide = None
    for chunk in chunks:
        slide = _build_person_grid_slide(prs, title, chunk, show_role=show_role, cols=4, max_per_slide=8, title_color=title_color)
    return slide


def build_three_person_slide(prs, data=None):
    """People grid — originally 3-person, now supports up to 10 per slide."""
    data = data or {}
    title = data.get('title', 'Chapter Partners')
    people = data.get('people', [])
    show_role = any(p.get('role') for p in people)
    return _build_person_slides(prs, title, people, show_role=show_role)


def build_four_person_slide(prs, data=None):
    """People grid — originally 4-person, now supports up to 10 per slide."""
    data = data or {}
    title = data.get('title', 'Visitor Gifting Partners')
    people = data.get('people', [])
    show_role = any(p.get('role') for p in people)
    return _build_person_slides(prs, title, people, show_role=show_role)


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 6: Committee Flow (2 rows with arrows)
# ═══════════════════════════════════════════════════════════════════

def _build_single_committee_slide(prs, title, rows, photo_w, photo_h):
    """Build one committee slide page with up to 2 rows of people."""
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)
    _add_title(slide, title, font_size=38, color=RED, top=0.15)

    for row_idx, row_people in enumerate(rows[:2]):
        row_top = Inches(1.5) + row_idx * Inches(2.8)
        count = len(row_people)
        if count == 0:
            continue

        # Calculate spacing
        arrow_w = Inches(1.8)
        item_w = photo_w
        total_items_w = count * item_w + (count - 1) * arrow_w
        start_left = (SLIDE_W - total_items_w) / 2

        for i, person in enumerate(row_people):
            left = start_left + i * (item_w + arrow_w)

            _add_rounded_photo(slide, person.get('photo', ''), left, row_top, photo_w, photo_h)

            # Role label below photo
            role = person.get('role', '')
            if role:
                _add_label(slide, role, left - Inches(0.2), row_top + photo_h + Inches(0.05),
                           photo_w + Inches(0.4), font_size=12, color=RED, bold=True)

            # Name below role
            name = person.get('name', '')
            if name:
                _add_label(slide, name, left - Inches(0.2), row_top + photo_h + Inches(0.25),
                           photo_w + Inches(0.4), font_size=11, color=BLACK, bold=True)

            # Arrow to next person
            if i < count - 1:
                arrow_left = left + photo_w + Inches(0.1)
                arrow_top = row_top + photo_h / 2 - Inches(0.2)
                arrow = slide.shapes.add_shape(
                    MSO_SHAPE.RIGHT_ARROW,
                    left=int(arrow_left), top=int(arrow_top),
                    width=int(arrow_w - Inches(0.3)), height=Inches(0.4),
                )
                arrow.fill.solid()
                arrow.fill.fore_color.rgb = DARK_RED
                arrow.line.fill.background()

    return slide


def build_committee_slide(prs, data=None):
    """
    Membership Committee — max 6 per slide (3 per row, 2 rows), with roles.
    Auto-paginates if > 6 members.
    data: {
        'title': 'Membership Committee',
        'rows': [ [ {'name': '...', 'role': '...', 'photo': '...'}, ... ], ... ]
    }
    """
    data = data or {}
    title = data.get('title', 'Membership Committee')

    # Flatten all people from rows
    all_people = []
    rows = data.get('rows', [[], []])
    for row in rows:
        if isinstance(row, list):
            all_people.extend([p for p in row if p.get('name') or p.get('photo')])

    # Max 6 per slide, 3 per row per PLAN.md
    return _build_person_slides(prs, title, all_people, show_role=True, cols=3, max_per_slide=6)


def build_grid_slide(prs, data=None):
    """
    Grid of people — uses generic person grid.
    Max 8 per slide, 4 per row. Auto-paginates if > 8.
    data: {
        'title': 'Extended LT',
        'people': [ {'name': '...', 'role': '...', 'photo': '...'}, ... ],
        'title_color': 'black',  # optional, defaults to RED
    }
    """
    data = data or {}
    title = data.get('title', 'Extended LT')
    people = data.get('people', [])
    people = [p for p in people if p.get('name') or p.get('photo') or p.get('role')]
    show_role = any(p.get('role') for p in people)
    # Max 8 per slide, 4 per row per PLAN.md grid rules
    # Support title_color override (e.g., Extended LT uses BLACK per PLAN.md)
    tc_str = data.get('title_color', '')
    title_color = BLACK if tc_str == 'black' else None
    return _build_person_slides(prs, title, people, show_role=show_role, cols=4, max_per_slide=8, title_color=title_color)


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 8: Stats / Infographic
# ═══════════════════════════════════════════════════════════════════

def build_stats_slide(prs, data=None):
    """
    Stats slide matching BNI Kronos style:
    - 1st stat: top center (large, hero stat)
    - 2nd-3rd: middle row (left + right)
    - 4th-5th: bottom row (left + right)
    - 6th: extra if needed
    Each stat has: decorative circle icon placeholder + big value + label
    data: {
        'title': 'Global Stats - Last 12 Months',
        'stats': [
            {'value': '11,707', 'label': 'Chapters'},
            {'value': '76', 'label': 'Countries'},
            ...
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Global Stats')
    _add_title(slide, title, font_size=38, color=RED, top=0.15)

    stats = data.get('stats', [])
    if isinstance(stats, str):
        try:
            stats = json.loads(stats)
        except (json.JSONDecodeError, TypeError):
            stats = []
    if not stats:
        return slide

    # Layout positions: 1 top center, 2-2 grid below
    # Each stat block: icon circle (left) + value + label (right)
    positions = []
    icon_size = Inches(1.0)

    if len(stats) >= 1:
        # Hero stat — top center
        positions.append({
            'icon_left': Inches(4.5), 'icon_top': Inches(1.2),
            'text_left': Inches(5.6), 'text_top': Inches(1.0),
            'text_w': Inches(4.0),
            'value_size': Pt(52), 'label_size': Pt(22),
            'icon_size': Inches(1.2),
        })
    if len(stats) >= 2:
        # Middle-left
        positions.append({
            'icon_left': Inches(1.5), 'icon_top': Inches(2.8),
            'text_left': Inches(2.7), 'text_top': Inches(2.7),
            'text_w': Inches(3.5),
            'value_size': Pt(40), 'label_size': Pt(20),
            'icon_size': icon_size,
        })
    if len(stats) >= 3:
        # Middle-right
        positions.append({
            'icon_left': Inches(7.5), 'icon_top': Inches(2.8),
            'text_left': Inches(8.7), 'text_top': Inches(2.7),
            'text_w': Inches(3.5),
            'value_size': Pt(40), 'label_size': Pt(20),
            'icon_size': icon_size,
        })
    if len(stats) >= 4:
        # Bottom-left
        positions.append({
            'icon_left': Inches(1.5), 'icon_top': Inches(4.5),
            'text_left': Inches(2.7), 'text_top': Inches(4.4),
            'text_w': Inches(3.5),
            'value_size': Pt(40), 'label_size': Pt(20),
            'icon_size': icon_size,
        })
    if len(stats) >= 5:
        # Bottom-right
        positions.append({
            'icon_left': Inches(7.5), 'icon_top': Inches(4.5),
            'text_left': Inches(8.7), 'text_top': Inches(4.4),
            'text_w': Inches(3.5),
            'value_size': Pt(40), 'label_size': Pt(20),
            'icon_size': icon_size,
        })
    if len(stats) >= 6:
        # Extra center bottom
        positions.append({
            'icon_left': Inches(4.5), 'icon_top': Inches(5.5),
            'text_left': Inches(5.6), 'text_top': Inches(5.4),
            'text_w': Inches(4.0),
            'value_size': Pt(36), 'label_size': Pt(18),
            'icon_size': icon_size,
        })

    for idx, stat in enumerate(stats[:6]):
        if idx >= len(positions):
            break
        pos = positions[idx]

        # Icon (try to load from icons dir, fallback to circle)
        icon_s = pos['icon_size']
        label_text = str(stat.get('label', ''))
        icon_name = stat.get('icon', '')
        icon_loaded = False

        # Try icon by explicit name, then by label
        for try_name in [icon_name, label_text.lower().replace(' ', '_')]:
            if not try_name:
                continue
            icon_path = os.path.join(ICONS_DIR, f'{try_name}_icon.png')
            if os.path.exists(icon_path):
                try:
                    slide.shapes.add_picture(
                        icon_path,
                        left=int(pos['icon_left']), top=int(pos['icon_top']),
                        width=int(icon_s), height=int(icon_s),
                    )
                    icon_loaded = True
                    break
                except Exception:
                    pass

        if not icon_loaded:
            # Fallback: gray circle with first letter
            circle = slide.shapes.add_shape(
                MSO_SHAPE.OVAL,
                left=int(pos['icon_left']), top=int(pos['icon_top']),
                width=int(icon_s), height=int(icon_s),
            )
            circle.fill.solid()
            circle.fill.fore_color.rgb = RGBColor(0xF5, 0xF5, 0xF5)
            circle.line.color.rgb = RGBColor(0xDD, 0xDD, 0xDD)
            circle.line.width = Pt(1.5)
            tf_icon = circle.text_frame
            tf_icon.word_wrap = False
            tf_icon.vertical_anchor = MSO_ANCHOR.MIDDLE
            p_icon = tf_icon.paragraphs[0]
            p_icon.text = label_text[0].upper() if label_text else '?'
            p_icon.font.size = Pt(28)
            p_icon.font.color.rgb = DARK_GRAY
            p_icon.font.bold = True
            p_icon.alignment = PP_ALIGN.CENTER

        # Value (big number)
        val_box = slide.shapes.add_textbox(
            left=int(pos['text_left']), top=int(pos['text_top']),
            width=int(pos['text_w']), height=Inches(0.7),
        )
        tf = val_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = str(stat.get('value', ''))
        p.font.size = pos['value_size']
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT

        # Label below value
        lbl_box = slide.shapes.add_textbox(
            left=int(pos['text_left']), top=int(pos['text_top'] + Inches(0.7)),
            width=int(pos['text_w']), height=Inches(0.4),
        )
        tf2 = lbl_box.text_frame
        p2 = tf2.paragraphs[0]
        p2.text = label_text
        p2.font.size = pos['label_size']
        p2.font.color.rgb = BLACK
        p2.font.bold = True
        p2.alignment = PP_ALIGN.LEFT

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 9: Person + Stats Side-by-Side
# ═══════════════════════════════════════════════════════════════════

def build_person_stats_slide(prs, data=None):
    """
    Photo on left, stat boxes on right (e.g., Ahmedabad Region Stats).
    data: {
        'title': 'Ahmedabad Region Stats (Till Date)',
        'photo': '...',
        'stats': [
            {'value': '3090+', 'label': 'Members'},
            {'value': '60', 'label': 'Chapters'},
            {'value': '200 +', 'label': 'International Awards'},
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Region Stats')
    _add_title(slide, title, font_size=38, color=RED, top=0.15, italic=True)

    # Photo on left — ~2.5 x 3 per spacing rules
    photo_w = Inches(2.5)
    photo_h = Inches(3.0)
    photo_left = Inches(1.0)
    photo_top = Inches(1.5)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Stat boxes on right
    stats = data.get('stats', [])
    if isinstance(stats, str):
        try:
            stats = json.loads(stats)
        except (json.JSONDecodeError, TypeError):
            stats = []
    box_left = Inches(5.0)
    box_w = Inches(4.5)
    box_h = Inches(1.2)
    gap = Inches(0.3)

    for idx, stat in enumerate(stats[:4]):
        top = Inches(1.5) + idx * (box_h + gap)

        # Box border
        box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(box_left), top=int(top),
            width=int(box_w), height=int(box_h),
        )
        box.fill.background()
        box.line.color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
        box.line.width = Pt(1.5)

        # Value + Label inside
        val_box = slide.shapes.add_textbox(
            left=int(box_left + Inches(0.3)), top=int(top + Inches(0.1)),
            width=int(box_w - Inches(0.6)), height=Inches(0.6),
        )
        tf = val_box.text_frame
        p = tf.paragraphs[0]
        p.text = str(stat.get('value', ''))
        p.font.size = Pt(32)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

        lbl_box = slide.shapes.add_textbox(
            left=int(box_left + Inches(0.3)), top=int(top + Inches(0.6)),
            width=int(box_w - Inches(0.6)), height=Inches(0.4),
        )
        tf2 = lbl_box.text_frame
        p2 = tf2.paragraphs[0]
        p2.text = str(stat.get('label', ''))
        p2.font.size = Pt(18)
        p2.font.color.rgb = BLACK
        p2.font.bold = False
        p2.alignment = PP_ALIGN.CENTER

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 10: Code of Ethics / Bullet List with red icons
# ═══════════════════════════════════════════════════════════════════

def build_ethics_slide(prs, data=None):
    """
    Bullet list with red diagonal stripe icons.
    data: {
        'title': 'BNI Code of Ethics',
        'items': [
            'I will provide the quality of services...',
            ...
        ],
        'footnote': '*(Professional standards...)'
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'BNI Code of Ethics')
    _add_title(slide, title, font_size=40, color=RED, top=0.15)

    items = data.get('items', [])
    start_top = Inches(1.4)
    item_height = Inches(0.7)

    for idx, item_text in enumerate(items):
        top = start_top + idx * item_height

        # Red diagonal stripe icon
        icon = slide.shapes.add_shape(
            MSO_SHAPE.PARALLELOGRAM,
            left=Inches(0.5), top=int(top + Inches(0.05)),
            width=Inches(0.8), height=Inches(0.4),
        )
        icon.fill.solid()
        icon.fill.fore_color.rgb = RED
        icon.line.fill.background()

        # Text
        txBox = slide.shapes.add_textbox(
            left=Inches(1.6), top=int(top),
            width=SLIDE_W - Inches(4.0), height=Inches(0.5),
        )
        tf = txBox.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = item_text
        p.font.size = Pt(18)
        p.font.color.rgb = BLACK
        p.alignment = PP_ALIGN.LEFT

    # Footnote
    footnote = data.get('footnote', '')
    if footnote:
        fn_top = start_top + len(items) * item_height + Inches(0.2)
        txBox = slide.shapes.add_textbox(
            left=Inches(1.6), top=int(fn_top),
            width=SLIDE_W - Inches(4.0), height=Inches(0.4),
        )
        tf = txBox.text_frame
        p = tf.paragraphs[0]
        p.text = footnote
        p.font.size = Pt(11)
        p.font.color.rgb = GRAY
        p.font.italic = True

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 11: Weekly Presentation (member slide with timer)
# ═══════════════════════════════════════════════════════════════════

def _add_countdown_timer(slide, timer, left, top, width, height):
    """Add countdown timer (video or static fallback) at the given position."""
    try:
        countdown_path = generate_countdown_video(duration=timer, size=180)
        poster_path = _generate_countdown_poster(duration=timer, size=180)

        # Black background for timer
        bg = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        bg.fill.solid()
        bg.fill.fore_color.rgb = RGBColor(0x1A, 0x1A, 0x1A)
        bg.line.fill.background()

        # Embed countdown video with poster showing the number
        movie_shape = slide.shapes.add_movie(
            countdown_path,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
            mime_type='video/mp4',
            poster_frame_image=poster_path,
        )
        _set_video_autoplay(slide, movie_shape)
    except Exception:
        # Fallback: static dark badge with timer number
        badge = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        badge.fill.solid()
        badge.fill.fore_color.rgb = RGBColor(0x1A, 0x1A, 0x1A)
        badge.line.fill.background()
        tf = badge.text_frame
        tf.word_wrap = False
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = str(timer)
        p.font.size = Pt(56)
        p.font.color.rgb = WHITE
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER
        p2 = tf.add_paragraph()
        p2.text = "sec"
        p2.font.size = Pt(14)
        p2.font.color.rgb = GRAY
        p2.alignment = PP_ALIGN.CENTER


def build_weekly_presentation_slide(prs, data=None):
    """
    Member weekly presentation slide with two layouts:
    - PHOTO MODE (no video): photo left, name + business right, timer badge
    - VIDEO MODE (video uploaded): dark sidebar left (logo, photo, name, company logo),
      video fills right ~80%, bottom bar with category + timer + next presenter
    data: {
        'title': 'Weekly Presentation',
        'name': 'Stavan Pandya',
        'business_type': 'Retail Loan',
        'company': 'Moneymine Professional Services Pvt.Ltd',
        'photo': '...',
        'company_logo': '...' (optional),
        'timer': 30,
        'next_presenter': 'Vipul Prajapati',
        'video_path': '' (optional)
    }
    """
    data = data or {}
    timer = int(data.get('timer', 30))
    video_path = data.get('video_path', '')
    _is_url = video_path and (video_path.startswith('http://') or video_path.startswith('https://'))
    has_video = video_path and not _is_url and os.path.exists(video_path)

    slide = prs.slides.add_slide(prs.slide_layouts[6])

    if has_video:
        # ═══ VIDEO MODE LAYOUT ═══
        # Left panel (~37%): BNI logo + large member photo + name + company + category label
        # Right panel (~63%): product/service video (black background)
        # Bottom right: red bar with "Next Presenter" text + countdown timer

        LEFT_W = Inches(5.0)    # ~37% of 13.33"
        BOTTOM_H = Inches(0.85)

        # ── Left panel background (light gray) ──
        panel = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=0, top=0,
            width=int(LEFT_W), height=int(SLIDE_H),
        )
        panel.fill.solid()
        panel.fill.fore_color.rgb = RGBColor(0xF7, 0xF7, 0xF7)
        panel.line.fill.background()

        # ── BNI Kronos logo (top center of left panel) ──
        if os.path.exists(BNI_LOGO):
            logo_w = Inches(2.2)
            logo_h = Inches(1.15)
            slide.shapes.add_picture(
                BNI_LOGO,
                left=int((LEFT_W - logo_w) / 2),
                top=int(Inches(0.2)),
                width=logo_w, height=logo_h,
            )

        # ── Member photo (large, centered below logo) ──
        photo_w = Inches(3.4)
        photo_h = Inches(3.1)
        photo_left = int((LEFT_W - photo_w) / 2)
        photo_top = int(Inches(1.5))
        photo_path = data.get('photo', '')
        if photo_path and os.path.exists(photo_path):
            slide.shapes.add_picture(
                photo_path,
                left=photo_left, top=photo_top,
                width=photo_w, height=photo_h,
            )
        else:
            ph = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE,
                left=photo_left, top=photo_top,
                width=int(photo_w), height=int(photo_h),
            )
            ph.fill.solid()
            ph.fill.fore_color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
            ph.line.fill.background()

        # ── Member name (red, bold) ──
        name = data.get('name', '')
        if name:
            name_size = Pt(22) if len(name) <= 18 else Pt(18) if len(name) <= 24 else Pt(15)
            name_box = slide.shapes.add_textbox(
                left=int(Inches(0.15)), top=int(Inches(4.75)),
                width=int(LEFT_W - Inches(0.3)), height=int(Inches(0.6)),
            )
            tf = name_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = name
            p.font.size = name_size
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # ── Company logo (if available) or company name text ──
        company_logo = data.get('company_logo', '')
        company = data.get('company', '')
        if company_logo and os.path.exists(company_logo):
            clogo_w = Inches(2.6)
            clogo_h = Inches(0.9)
            slide.shapes.add_picture(
                company_logo,
                left=int((LEFT_W - clogo_w) / 2),
                top=int(Inches(5.45)),
                width=clogo_w, height=clogo_h,
            )
        elif company:
            comp_box = slide.shapes.add_textbox(
                left=int(Inches(0.15)), top=int(Inches(5.45)),
                width=int(LEFT_W - Inches(0.3)), height=int(Inches(0.5)),
            )
            tf = comp_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = company
            p.font.size = Pt(13)
            p.font.color.rgb = DARK_GRAY
            p.font.bold = False
            p.alignment = PP_ALIGN.CENTER

        # ── Category label at bottom of left panel (red pill) ──
        biz_type = data.get('business_type', '')
        if biz_type:
            short_cat = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            cat_label_h = Inches(0.55)
            cat_label_top = int(SLIDE_H - cat_label_h - Inches(0.15))
            cat_bg = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE,
                left=int(Inches(0.15)), top=cat_label_top,
                width=int(LEFT_W - Inches(0.3)), height=int(cat_label_h),
            )
            cat_bg.fill.solid()
            cat_bg.fill.fore_color.rgb = RED
            cat_bg.line.fill.background()

            cat_box = slide.shapes.add_textbox(
                left=int(Inches(0.15)), top=cat_label_top,
                width=int(LEFT_W - Inches(0.3)), height=int(cat_label_h),
            )
            tf = cat_box.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            p.text = f"Category:  {short_cat}"
            p.font.size = Pt(14)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # ── Video fills right panel (full height minus bottom bar) ──
        vid_left = int(LEFT_W)
        vid_w = int(SLIDE_W - LEFT_W)
        vid_h = int(SLIDE_H - BOTTOM_H)
        _add_video_with_black_bg(slide, video_path, vid_left, 0, vid_w, vid_h, autoplay=True)

        # ── Bottom bar (right side only): red background ──
        bottom_top = int(SLIDE_H - BOTTOM_H)
        red_bar = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(LEFT_W), top=bottom_top,
            width=int(SLIDE_W - LEFT_W), height=int(BOTTOM_H),
        )
        red_bar.fill.solid()
        red_bar.fill.fore_color.rgb = RED
        red_bar.line.fill.background()

        # Timer badge (right side of red bar)
        timer_w = Inches(0.75)
        timer_h = Inches(0.65)
        timer_left = int(SLIDE_W - timer_w - Inches(0.2))
        timer_top = int(bottom_top + (BOTTOM_H - timer_h) / 2)
        _add_countdown_timer(slide, timer, timer_left, timer_top, timer_w, timer_h)

        # "Next Presenter" text (left portion of red bar)
        next_pres = data.get('next_presenter', '')
        if next_pres:
            next_box = slide.shapes.add_textbox(
                left=int(LEFT_W), top=bottom_top,
                width=int(SLIDE_W - LEFT_W - timer_w - Inches(0.4)), height=int(BOTTOM_H),
            )
            tf = next_box.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            p.text = f"Next Presenter \u2013 {next_pres}"
            p.font.size = Pt(18)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

    else:
        # ═══ PHOTO MODE LAYOUT (no video) ═══
        _add_chrome(slide)

        # Small title top-left
        txBox = slide.shapes.add_textbox(
            left=Inches(0.5), top=Inches(0.2),
            width=Inches(4.0), height=Inches(0.5),
        )
        tf = txBox.text_frame
        p = tf.paragraphs[0]
        p.text = data.get('title', 'Weekly Presentation')
        p.font.size = Pt(18)
        p.font.color.rgb = DARK_GRAY
        p.alignment = PP_ALIGN.LEFT

        # Photo on left
        photo_w = Inches(3.8)
        photo_h = Inches(4.2)
        photo_left = Inches(0.8)
        photo_top = Inches(1.2)
        _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

        # Name — Red, Bold, 48pt (scale down for very long names)
        name = data.get('name', '')
        if name:
            name_size = Pt(48) if len(name) <= 18 else Pt(40) if len(name) <= 24 else Pt(34) if len(name) <= 30 else Pt(28)
            name_box = slide.shapes.add_textbox(
                left=Inches(5.0), top=Inches(1.4),
                width=Inches(7.0), height=Inches(1.1),
            )
            tf = name_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = name
            p.font.size = name_size
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Business type — Black, Bold, 32pt (show last segment after ">")
        biz_type = data.get('business_type', '')
        if biz_type:
            short_biz = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            biz_box = slide.shapes.add_textbox(
                left=Inches(5.0), top=Inches(2.65),
                width=Inches(7.0), height=Inches(0.8),
            )
            tf = biz_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = short_biz
            p.font.size = fit_font_size(short_biz, 32, [(20, 32), (30, 26), (45, 22), (60, 18)])
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Company name — Red, Bold
        company = data.get('company', '')
        if company:
            comp_box = slide.shapes.add_textbox(
                left=Inches(5.0), top=Inches(3.6),
                width=Inches(7.0), height=Inches(0.85),
            )
            tf = comp_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = company
            p.font.size = fit_font_size(company, 36, [(20, 36), (30, 30), (45, 24), (60, 20)])
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Next presenter — Black, Bold
        next_pres = data.get('next_presenter', '')
        if next_pres:
            full_next = f"Next Presenter \u2013 {next_pres}"
            next_box = slide.shapes.add_textbox(
                left=Inches(5.0), top=Inches(4.65),
                width=Inches(7.0), height=Inches(0.65),
            )
            tf = next_box.text_frame
            p = tf.paragraphs[0]
            p.text = full_next
            p.font.size = fit_font_size(full_next, 28, [(30, 28), (40, 24), (50, 20)])
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Countdown timer — bottom-right
        timer_w = Inches(1.2)
        timer_h = Inches(1.2)
        timer_left = SLIDE_W - timer_w - Inches(0.5)
        timer_top = SLIDE_H - timer_h - Inches(0.8)
        _add_countdown_timer(slide, timer, timer_left, timer_top, timer_w, timer_h)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 11b: Referrals & Testimonials Slide
#  Same as weekly_presentation but adds Referrals / 1-2-1s / CEUs
#  from the latest Slips Audit (this week's data)
# ═══════════════════════════════════════════════════════════════════

def build_referrals_testimonials_slide(prs, data=None):
    """
    Member Referrals & Testimonials slide — extends weekly_presentation
    with three stat boxes (this week from Slips Audit): Referrals, 1-2-1s, CEUs.
    Stats row appears below "Next Presenter" in one row.

    data: {
        'name': 'Gaurang Shah',
        'business_type': 'Finance',
        'company': 'Acme Corp',
        'photo': '...',
        'video_path': '' (optional),
        'timer': 15,
        'next_presenter': 'Ravi Patel',
        'referrals': '3',    # from RawActivityData SLIPS_AUDIT referralsGiven
        'one_to_ones': '2',  # from RawActivityData SLIPS_AUDIT oneToOnes
        'ceus': '1',         # from RawActivityData SLIPS_AUDIT ceus
    }
    """
    data = data or {}
    timer = int(data.get('timer', 15))
    video_path = data.get('video_path', '')
    _is_url = video_path and (video_path.startswith('http://') or video_path.startswith('https://'))
    has_video = video_path and not _is_url and os.path.exists(video_path)

    # --- helper to draw one stat box ---
    def _draw_stat_box(slide, left, top, width, height, value, label):
        # Light background
        bg = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        bg.fill.solid()
        bg.fill.fore_color.rgb = RGBColor(0xF2, 0xF2, 0xF2)
        bg.line.color.rgb = RGBColor(0xDD, 0xDD, 0xDD)
        bg.line.width = Pt(0.75)

        # Value text
        val_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(0.06)),
            width=int(width), height=int(Inches(0.55)),
        )
        tf = val_box.text_frame
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = str(value) if value else '—'
        p.font.size = Pt(26)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

        # Label text
        lbl_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(0.6)),
            width=int(width), height=int(Inches(0.32)),
        )
        tf2 = lbl_box.text_frame
        p2 = tf2.paragraphs[0]
        p2.text = label
        p2.font.size = Pt(11)
        p2.font.color.rgb = DARK_GRAY
        p2.font.bold = False
        p2.alignment = PP_ALIGN.CENTER

    slide = prs.slides.add_slide(prs.slide_layouts[6])

    if has_video:
        # ═══ VIDEO MODE — same as weekly_presentation but with stats in left panel ═══
        LEFT_W = Inches(5.0)
        BOTTOM_H = Inches(0.85)

        # Left panel background
        panel = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=0, top=0,
            width=int(LEFT_W), height=int(SLIDE_H),
        )
        panel.fill.solid()
        panel.fill.fore_color.rgb = RGBColor(0xF7, 0xF7, 0xF7)
        panel.line.fill.background()

        # BNI logo
        if os.path.exists(BNI_LOGO):
            logo_w = Inches(2.2)
            logo_h = Inches(1.0)
            slide.shapes.add_picture(
                BNI_LOGO,
                left=int((LEFT_W - logo_w) / 2),
                top=int(Inches(0.15)),
                width=logo_w, height=logo_h,
            )

        # Member photo
        photo_w = Inches(2.8)
        photo_h = Inches(2.5)
        photo_left = int((LEFT_W - photo_w) / 2)
        photo_top = int(Inches(1.25))
        photo_path = data.get('photo', '')
        if photo_path and os.path.exists(photo_path):
            slide.shapes.add_picture(photo_path, left=photo_left, top=photo_top, width=photo_w, height=photo_h)
        else:
            ph = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left=photo_left, top=photo_top, width=int(photo_w), height=int(photo_h))
            ph.fill.solid()
            ph.fill.fore_color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
            ph.line.fill.background()

        # Member name
        name = data.get('name', '')
        if name:
            name_size = Pt(20) if len(name) <= 18 else Pt(16) if len(name) <= 24 else Pt(13)
            name_box = slide.shapes.add_textbox(
                left=int(Inches(0.1)), top=int(Inches(3.85)),
                width=int(LEFT_W - Inches(0.2)), height=int(Inches(0.5)),
            )
            tf = name_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = name
            p.font.size = name_size
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Company
        company = data.get('company', '')
        if company:
            comp_box = slide.shapes.add_textbox(
                left=int(Inches(0.1)), top=int(Inches(4.4)),
                width=int(LEFT_W - Inches(0.2)), height=int(Inches(0.4)),
            )
            tf = comp_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = company
            p.font.size = Pt(11)
            p.font.color.rgb = DARK_GRAY
            p.alignment = PP_ALIGN.CENTER

        # Stat boxes — 3 across in left panel (this week's slips data)
        stat_data = [
            (data.get('referrals', '—'), 'Referrals'),
            (data.get('one_to_ones', '—'), '1-2-1s'),
            (data.get('ceus', '—'), 'CEUs'),
        ]
        box_w = Inches(1.5)
        box_h = Inches(0.95)
        box_top = Inches(4.9)
        total_w = 3 * box_w + 2 * Inches(0.05)
        box_start_x = (LEFT_W - total_w) / 2
        for i, (val, lbl) in enumerate(stat_data):
            bx = box_start_x + i * (box_w + Inches(0.05))
            _draw_stat_box(slide, bx, box_top, box_w, box_h, val, lbl)

        # Category label
        biz_type = data.get('business_type', '')
        if biz_type:
            short_cat = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            cat_label_h = Inches(0.45)
            cat_label_top = int(SLIDE_H - cat_label_h - Inches(0.08))
            cat_bg = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE,
                left=int(Inches(0.1)), top=cat_label_top,
                width=int(LEFT_W - Inches(0.2)), height=int(cat_label_h),
            )
            cat_bg.fill.solid()
            cat_bg.fill.fore_color.rgb = RED
            cat_bg.line.fill.background()
            cat_box = slide.shapes.add_textbox(
                left=int(Inches(0.1)), top=cat_label_top,
                width=int(LEFT_W - Inches(0.2)), height=int(cat_label_h),
            )
            tf = cat_box.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            p.text = f"Category:  {short_cat}"
            p.font.size = Pt(12)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Video fills right panel
        vid_left = int(LEFT_W)
        vid_w = int(SLIDE_W - LEFT_W)
        vid_h = int(SLIDE_H - BOTTOM_H)
        _add_video_with_black_bg(slide, video_path, vid_left, 0, vid_w, vid_h, autoplay=True)

        # Bottom bar
        bottom_top = int(SLIDE_H - BOTTOM_H)
        red_bar = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(LEFT_W), top=bottom_top,
            width=int(SLIDE_W - LEFT_W), height=int(BOTTOM_H),
        )
        red_bar.fill.solid()
        red_bar.fill.fore_color.rgb = RED
        red_bar.line.fill.background()

        timer_w = Inches(0.75)
        timer_h = Inches(0.65)
        timer_left = int(SLIDE_W - timer_w - Inches(0.2))
        timer_top = int(bottom_top + (BOTTOM_H - timer_h) / 2)
        _add_countdown_timer(slide, timer, timer_left, timer_top, timer_w, timer_h)

        next_pres = data.get('next_presenter', '')
        if next_pres:
            next_box = slide.shapes.add_textbox(
                left=int(LEFT_W), top=bottom_top,
                width=int(SLIDE_W - LEFT_W - timer_w - Inches(0.4)), height=int(BOTTOM_H),
            )
            tf = next_box.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            p.text = f"Next Presenter \u2013 {next_pres}"
            p.font.size = Pt(18)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

    else:
        # ═══ PHOTO MODE — photo left, name/business center, stats column right ═══
        _add_chrome(slide)

        # Small title top-left
        txBox = slide.shapes.add_textbox(
            left=Inches(0.5), top=Inches(0.2),
            width=Inches(4.0), height=Inches(0.5),
        )
        tf = txBox.text_frame
        p = tf.paragraphs[0]
        p.text = data.get('title', 'Referrals & Testimonials')
        p.font.size = Pt(18)
        p.font.color.rgb = DARK_GRAY
        p.alignment = PP_ALIGN.LEFT

        # Photo on left (same as weekly_presentation)
        photo_w = Inches(3.8)
        photo_h = Inches(4.2)
        photo_left = Inches(0.8)
        photo_top = Inches(1.2)
        _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

        # Right side layout: name/business in center column, stats stacked on far right
        info_left = Inches(5.0)
        info_width = Inches(5.2)
        stat_col_left = Inches(10.5)
        stat_col_width = Inches(2.5)

        # Name — Red, Bold
        name = data.get('name', '')
        if name:
            name_size = Pt(44) if len(name) <= 18 else Pt(36) if len(name) <= 24 else Pt(30) if len(name) <= 30 else Pt(26)
            name_box = slide.shapes.add_textbox(
                left=int(info_left), top=int(Inches(1.2)),
                width=int(info_width), height=int(Inches(1.0)),
            )
            tf = name_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = name
            p.font.size = name_size
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.LEFT

        # Business type — Black, Bold
        biz_type = data.get('business_type', '')
        if biz_type:
            short_biz = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            biz_box = slide.shapes.add_textbox(
                left=int(info_left), top=int(Inches(2.3)),
                width=int(info_width), height=int(Inches(0.7)),
            )
            tf = biz_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = short_biz
            p.font.size = fit_font_size(short_biz, 28, [(20, 28), (30, 24), (45, 20), (60, 16)])
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.alignment = PP_ALIGN.LEFT

        # Company name — Red, Bold
        company = data.get('company', '')
        if company:
            comp_box = slide.shapes.add_textbox(
                left=int(info_left), top=int(Inches(3.1)),
                width=int(info_width), height=int(Inches(0.75)),
            )
            tf = comp_box.text_frame
            tf.word_wrap = True
            p = tf.paragraphs[0]
            p.text = company
            p.font.size = fit_font_size(company, 32, [(20, 32), (30, 26), (45, 22), (60, 18)])
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.LEFT

        # Next presenter
        next_pres = data.get('next_presenter', '')
        if next_pres:
            next_box = slide.shapes.add_textbox(
                left=int(info_left), top=int(Inches(4.15)),
                width=int(info_width), height=int(Inches(0.6)),
            )
            tf = next_box.text_frame
            p = tf.paragraphs[0]
            p.text = f"Next Presenter \u2013 {next_pres}"
            p.font.size = Pt(24)
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.alignment = PP_ALIGN.LEFT

        # ── Stats stacked vertically on the right column ──
        stat_data = [
            (data.get('referrals', '—'), 'Referrals'),
            (data.get('one_to_ones', '—'), '1-2-1s'),
            (data.get('ceus', '—'), 'CEUs'),
        ]
        box_w = stat_col_width
        box_h = Inches(1.15)
        box_gap = Inches(0.15)
        box_start_top = Inches(1.2)
        for i, (val, lbl) in enumerate(stat_data):
            bx_top = box_start_top + i * (box_h + box_gap)
            _draw_stat_box(slide, stat_col_left, bx_top, box_w, box_h, val, lbl)

        # Countdown timer — bottom-right
        timer_w = Inches(1.2)
        timer_h = Inches(1.2)
        timer_left = SLIDE_W - timer_w - Inches(0.5)
        timer_top = SLIDE_H - timer_h - Inches(0.8)
        _add_countdown_timer(slide, timer, timer_left, timer_top, timer_w, timer_h)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 12: Sponsor Slide (logo + person photo + company name)
# ═══════════════════════════════════════════════════════════════════

def build_sponsor_slide(prs, data=None):
    """
    Sponsor slide with company logo, person photo, and branding.
    data: {
        'title': 'Title Sponsor',
        'sponsor_name': 'Name',
        'company_name': 'Company',
        'photo': '...',
        'logo': '...',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Sponsor')
    _add_title(slide, title, font_size=40, color=RED, top=0.15)

    # Company logo (centered, top area)
    logo_path = data.get('logo', '')
    logo_w = Inches(4.0)
    logo_h = Inches(2.0)
    if logo_path and os.path.exists(logo_path):
        slide.shapes.add_picture(
            logo_path,
            left=int((SLIDE_W - logo_w) / 2),
            top=Inches(1.2),
            width=int(logo_w), height=int(logo_h),
        )

    # Person photo (centered, below logo) — ~2.5 x 3 per spacing rules
    photo_w = Inches(2.5)
    photo_h = Inches(3.0)
    photo_left = (SLIDE_W - photo_w) / 2
    photo_top = Inches(3.4)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Sponsor name — Red, bold, 22pt per spacing rules
    sponsor_name = data.get('sponsor_name', '')
    if sponsor_name:
        _add_label(slide, sponsor_name, Inches(2.5), Inches(6.5), Inches(8.333),
                   font_size=22, color=RED, bold=True)

    # Company name — Gray subtitle, 16pt per spacing rules
    company_name = data.get('company_name', '')
    if company_name:
        _add_label(slide, company_name, Inches(2.5), Inches(6.9), Inches(8.333),
                   font_size=16, color=GRAY, bold=True)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 13: Text Content Slide (title + bullet points)
# ═══════════════════════════════════════════════════════════════════

def build_text_content_slide(prs, data=None):
    """
    General content slide with title and bullet points.
    data: {
        'title': 'Purpose and Overview',
        'content': 'Point 1\\nPoint 2\\nPoint 3',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Content')
    _add_title(slide, title, font_size=40, color=RED, top=0.15)

    content = data.get('content', '')
    if isinstance(content, str):
        items = [line.strip() for line in content.split('\n') if line.strip()]
    else:
        items = content

    start_top = Inches(1.4)
    item_height = Inches(0.65)

    for idx, item_text in enumerate(items):
        top = start_top + idx * item_height

        # Red bullet circle
        bullet = slide.shapes.add_shape(
            MSO_SHAPE.OVAL,
            left=Inches(1.0), top=int(top + Inches(0.12)),
            width=Inches(0.25), height=Inches(0.25),
        )
        bullet.fill.solid()
        bullet.fill.fore_color.rgb = RED
        bullet.line.fill.background()

        # Text
        txBox = slide.shapes.add_textbox(
            left=Inches(1.6), top=int(top),
            width=SLIDE_W - Inches(3.5), height=Inches(0.5),
        )
        tf = txBox.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = item_text
        p.font.size = Pt(20)
        p.font.color.rgb = BLACK
        p.alignment = PP_ALIGN.LEFT

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 14: Champion of the Month
# ═══════════════════════════════════════════════════════════════════

def build_champion_slide(prs, data=None):
    """
    Champion slide: dark arrow banner LEFT with category, photo RIGHT.
    PLAN.md: side-by-side layout per champion.
    data: {
        'title': 'Champion of the Month',
        'name': 'John Doe',
        'achievement': 'Referral Champion',
        'value': '25',
        'photo': '...',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Champion of the Month')
    _add_title(slide, title, font_size=38, color=RED, top=0.15)

    # LEFT: Dark arrow banner with achievement category
    achievement = data.get('achievement', '')
    banner_left = Inches(0.8)
    banner_top = Inches(2.0)
    banner_w = Inches(5.5)
    banner_h = Inches(2.5)

    # Dark gray arrow shape
    arrow = slide.shapes.add_shape(
        MSO_SHAPE.CHEVRON,
        left=int(banner_left), top=int(banner_top),
        width=int(banner_w), height=int(banner_h),
    )
    arrow.fill.solid()
    arrow.fill.fore_color.rgb = DARK_GRAY
    arrow.line.fill.background()
    tf = arrow.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = achievement or 'Champion'
    p.font.size = Pt(28)
    p.font.color.rgb = WHITE
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER

    # RIGHT: Photo with red border
    photo_w = Inches(3.5)
    photo_h = Inches(4.0)
    photo_left = Inches(7.5)
    photo_top = Inches(1.5)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Name below photo — Red, bold
    name = data.get('name', '')
    if name:
        _add_label(slide, name, Inches(7.0), Inches(5.7), Inches(4.5),
                   font_size=22, color=RED, bold=True)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 15: Visitor Welcome (names + hosts, no photos)
# ═══════════════════════════════════════════════════════════════════

def build_visitor_welcome_slide(prs, data=None):
    """
    Welcome visitors slide — a table of visitor names paired with their hosts.
    data: {
        'title': 'Welcome Visitors',
        'visitors': [
            {'visitor_name': 'John', 'invited_by': 'Mike'},
            ...
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Welcome Visitors')
    _add_title(slide, title, font_size=40, color=RED, top=0.15)

    visitors = data.get('visitors', [])
    visitors = [v for v in visitors if v.get('visitor_name')]

    if not visitors:
        return slide

    # Table layout
    table_left = Inches(1.5)
    table_top = Inches(1.5)
    table_w = Inches(10.333)
    row_h = Inches(0.55)
    cols = 3  # #, Visitor Name, Invited By

    rows = len(visitors) + 1  # +1 for header
    table_shape = slide.shapes.add_table(rows, cols, int(table_left), int(table_top),
                                          int(table_w), int(row_h * rows))
    table = table_shape.table

    # Column widths
    table.columns[0].width = Inches(1.0)
    table.columns[1].width = Inches(5.0)
    table.columns[2].width = Inches(4.333)

    # Header row
    headers = ['#', 'Visitor Name', 'Invited By']
    for col_idx, header in enumerate(headers):
        cell = table.cell(0, col_idx)
        cell.text = header
        for paragraph in cell.text_frame.paragraphs:
            paragraph.font.size = Pt(16)
            paragraph.font.bold = True
            paragraph.font.color.rgb = WHITE
            paragraph.alignment = PP_ALIGN.CENTER
        cell.fill.solid()
        cell.fill.fore_color.rgb = RED

    # Data rows
    for row_idx, visitor in enumerate(visitors):
        row = row_idx + 1
        table.cell(row, 0).text = str(row_idx + 1)
        table.cell(row, 1).text = visitor.get('visitor_name', '')
        table.cell(row, 2).text = visitor.get('invited_by', '')

        for col_idx in range(cols):
            cell = table.cell(row, col_idx)
            for paragraph in cell.text_frame.paragraphs:
                paragraph.font.size = Pt(14)
                paragraph.font.color.rgb = BLACK
                paragraph.alignment = PP_ALIGN.CENTER
            if row % 2 == 0:
                cell.fill.solid()
                cell.fill.fore_color.rgb = RGBColor(0xF5, 0xF5, 0xF5)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TITLE ONLY SLIDE
# ═══════════════════════════════════════════════════════════════════

def build_title_only_slide(prs, data=None):
    """
    Simple slide with a large centered title + optional subtitle.
    Supports title_color override and subtitle with different color.
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', '')
    tc_str = data.get('title_color', '')
    title_color = BLACK if tc_str == 'black' else RED
    subtitle = data.get('subtitle', '')

    if title:
        top_pos = Inches(1.5) if not subtitle else Inches(0.8)
        txBox = slide.shapes.add_textbox(
            left=Inches(1.0), top=top_pos,
            width=Inches(11.0), height=Inches(1.5),
        )
        tf = txBox.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(40)
        p.font.color.rgb = title_color
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    if subtitle:
        sc_str = data.get('subtitle_color', '')
        sub_color = BLACK if sc_str == 'black' else RED
        sub_box = slide.shapes.add_textbox(
            left=Inches(1.0), top=Inches(2.5),
            width=Inches(11.0), height=Inches(1.5),
        )
        tf2 = sub_box.text_frame
        tf2.word_wrap = True
        tf2.vertical_anchor = MSO_ANCHOR.MIDDLE
        p2 = tf2.paragraphs[0]
        p2.text = subtitle
        p2.font.size = Pt(38)
        p2.font.color.rgb = sub_color
        p2.font.bold = True
        p2.alignment = PP_ALIGN.CENTER

    return slide


# ═══════════════════════════════════════════════════════════════════
#  I HAVE SLIDE (static template)
# ═══════════════════════════════════════════════════════════════════

def build_i_have_slide(prs, data=None):
    """
    Static 'I have' slide with blanks for members to fill during meeting:
    - Done ___ 1-2-1s
    - ___ Referrals
    - ___ Testimonials
    - ___ Visitors
    - ___ Thank you slips
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    # Title: "Referrals & Testimonials" (black, bold) per PLAN.md
    _add_title(slide, "Referrals & Testimonials", font_size=38, color=BLACK, top=0.15, bold=True)

    # Subtitle: "I have:" (red, bold) per PLAN.md
    sub_box = slide.shapes.add_textbox(
        left=Inches(2.0), top=Inches(1.0),
        width=Inches(9.0), height=Inches(0.7),
    )
    tf = sub_box.text_frame
    p = tf.paragraphs[0]
    p.text = "I have:"
    p.font.size = Pt(36)
    p.font.color.rgb = RED
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER

    # Items with blanks
    items = [
        "Done ____ 1-2-1s",
        "____ Referrals",
        "____ Testimonials",
        "____ Visitors",
        "____ Thank you slips",
    ]

    y_start = Inches(2.2)
    line_height = Inches(0.85)

    for i, item in enumerate(items):
        item_box = slide.shapes.add_textbox(
            left=Inches(2.0), top=y_start + (i * line_height),
            width=Inches(9.333), height=Inches(0.7),
        )
        tf = item_box.text_frame
        p = tf.paragraphs[0]
        p.text = item
        p.font.size = Pt(32)
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    return slide


# ═══════════════════════════════════════════════════════════════════
#  SPEAKER ROTATION SLIDE
# ═══════════════════════════════════════════════════════════════════

def build_speaker_rotation_slide(prs, data=None):
    """
    Speaker rotation grid: 4 date slots with presenter names.
    data: {
        'title': 'Speaker Rotation',
        'slots': '01-04-2026: Name1 & Name2\\n08-04-2026: Name3 & Name4',
        'launchpad': 'Dr. Kathan Talsania'
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    # Title
    title_box = slide.shapes.add_textbox(
        left=Inches(0.5), top=Inches(0.2),
        width=Inches(10.0), height=Inches(0.8),
    )
    tf = title_box.text_frame
    p = tf.paragraphs[0]
    p.text = data.get('title', 'Speaker Rotation')
    p.font.size = Pt(36)
    p.font.color.rgb = RED
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER

    # Parse slots
    slots_text = data.get('slots', '')
    slots = []
    if slots_text:
        for line in slots_text.strip().split('\n'):
            line = line.strip()
            if ':' in line:
                date_part, names_part = line.split(':', 1)
                slots.append({'date': date_part.strip(), 'names': names_part.strip()})
            elif line:
                slots.append({'date': '', 'names': line})

    # Layout: 2x2 grid
    positions = [
        (Inches(0.8), Inches(1.5)),   # top-left
        (Inches(7.0), Inches(1.5)),   # top-right
        (Inches(0.8), Inches(4.0)),   # bottom-left
        (Inches(7.0), Inches(4.0)),   # bottom-right
    ]
    box_w = Inches(5.0)

    for i, slot in enumerate(slots[:4]):
        if i >= len(positions):
            break
        left, top = positions[i]

        # Date badge
        if slot['date']:
            date_box = slide.shapes.add_shape(
                MSO_SHAPE.ROUNDED_RECTANGLE,
                left=int(left + Inches(0.5)), top=int(top),
                width=int(Inches(2.5)), height=int(Inches(0.4)),
            )
            date_box.fill.solid()
            date_box.fill.fore_color.rgb = RED
            date_box.line.fill.background()
            tf = date_box.text_frame
            p = tf.paragraphs[0]
            p.text = slot['date']
            p.font.size = Pt(14)
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Names
        names_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(0.6)),
            width=int(box_w), height=int(Inches(1.2)),
        )
        tf = names_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = slot['names']
        p.font.size = Pt(20)
        p.font.color.rgb = BLACK
        p.font.bold = False
        p.alignment = PP_ALIGN.CENTER

    # Launchpad
    launchpad = data.get('launchpad', '')
    if launchpad:
        lp_box = slide.shapes.add_textbox(
            left=Inches(5.5), top=Inches(3.5),
            width=Inches(6.0), height=Inches(0.5),
        )
        tf = lp_box.text_frame
        p = tf.paragraphs[0]
        p.text = f"Launchpad: {launchpad}"
        p.font.size = Pt(20)
        p.font.color.rgb = RED
        p.font.bold = True
        p.font.italic = True
        p.alignment = PP_ALIGN.CENTER

    return slide


# ═══════════════════════════════════════════════════════════════════
#  BIG VALUE SLIDE (Average Value of a Seat style)
# ═══════════════════════════════════════════════════════════════════

def build_big_value_slide(prs, data=None):
    """
    Large centered value with label below. E.g.:
    ₹ 75,32,000/-
    Per Annum
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', '')
    if title:
        _add_title(slide, title, font_size=38, color=RED, top=0.15, bold=True, italic=True)

    # Big value
    value = data.get('value', '')
    if value:
        val_box = slide.shapes.add_textbox(
            left=Inches(1.0), top=Inches(2.0),
            width=SLIDE_W - Inches(2.0), height=Inches(2.5),
        )
        tf = val_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = value
        p.font.size = Pt(72)
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    # Label below
    label = data.get('label', '')
    if label:
        lbl_box = slide.shapes.add_textbox(
            left=Inches(1.0), top=Inches(4.2),
            width=SLIDE_W - Inches(2.0), height=Inches(1.0),
        )
        tf = lbl_box.text_frame
        p = tf.paragraphs[0]
        p.text = label
        p.font.size = Pt(36)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    return slide


# ═══════════════════════════════════════════════════════════════════
#  CORE VALUES SLIDE (2-column grid with icons)
# ═══════════════════════════════════════════════════════════════════

def build_core_values_slide(prs, data=None):
    """
    Core values in 2-column grid layout with icons.
    data: {
        'title': 'Our Core Values',
        'values': [
            {'label': 'Givers Gain', 'icon': 'handshake'},
            {'label': 'Traditions', 'icon': 'gears'},
            ...
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Our Core Values')
    _add_title(slide, title, font_size=38, color=RED, top=0.15, bold=True, italic=True)

    values = data.get('values', [])
    if not values:
        # Default BNI core values
        values = [
            {'label': 'Givers Gain®', 'icon': 'handshake'},
            {'label': 'Traditions', 'icon': 'gears'},
            {'label': 'Building Relationships', 'icon': 'relationships'},
            {'label': 'Positive Attitude', 'icon': 'positive'},
            {'label': 'Lifelong Learning', 'icon': 'lightbulb'},
            {'label': 'Accountability', 'icon': 'checkbox'},
            {'label': 'Recognition', 'icon': 'trophy'},
        ]

    # Layout: 2 columns, up to 4 rows
    icon_size = Inches(0.9)
    col_left = [Inches(1.0), Inches(7.0)]
    row_start = Inches(1.5)
    row_height = Inches(1.4)

    for idx, val in enumerate(values[:8]):
        col = idx % 2
        row = idx // 2
        left = col_left[col]
        top = row_start + row * row_height

        # Try to load icon
        icon_name = val.get('icon', '')
        icon_path = os.path.join(ICONS_DIR, f'{icon_name}_icon.png')
        if icon_name and os.path.exists(icon_path):
            try:
                slide.shapes.add_picture(
                    icon_path,
                    left=int(left), top=int(top),
                    width=int(icon_size), height=int(icon_size),
                )
            except Exception:
                pass
        else:
            # Fallback: gray circle with first letter
            circle = slide.shapes.add_shape(
                MSO_SHAPE.OVAL,
                left=int(left), top=int(top),
                width=int(icon_size), height=int(icon_size),
            )
            circle.fill.solid()
            circle.fill.fore_color.rgb = RGBColor(0xF0, 0xF0, 0xF0)
            circle.line.color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
            circle.line.width = Pt(1)
            tf = circle.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            label_text = val.get('label', '')
            p.text = label_text[0].upper() if label_text else '?'
            p.font.size = Pt(22)
            p.font.color.rgb = GRAY
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Label text
        label_text = val.get('label', '')
        if label_text:
            lbl_box = slide.shapes.add_textbox(
                left=int(left + icon_size + Inches(0.3)),
                top=int(top + Inches(0.15)),
                width=Inches(4.0),
                height=Inches(0.6),
            )
            tf = lbl_box.text_frame
            p = tf.paragraphs[0]
            p.text = label_text
            p.font.size = Pt(24)
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.LEFT

    return slide


# ═══════════════════════════════════════════════════════════════════
#  IMAGE SLIDE (Purpose & Overview, Education Slot style)
# ═══════════════════════════════════════════════════════════════════

def build_image_slide(prs, data=None):
    """
    Title + centered image slide.
    data: { 'title': 'Purpose & Overview', 'image': '...' }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', '')
    tc_str = data.get('title_color', '')
    title_color = BLACK if tc_str == 'black' else RED
    italic = str(data.get('italic_title', '')).lower() in ('true', '1', 'yes')
    if title:
        _add_title(slide, title, font_size=38, color=title_color, top=0.15, bold=True, italic=italic)

    image_path = data.get('image', '') or data.get('photo', '')
    if image_path and os.path.exists(image_path):
        img_w = Inches(8.0)
        img_h = Inches(5.0)
        img_left = (SLIDE_W - img_w) / 2
        img_top = Inches(1.3)
        try:
            slide.shapes.add_picture(
                image_path,
                left=int(img_left), top=int(img_top),
                width=int(img_w), height=int(img_h),
            )
        except Exception:
            pass
    else:
        # Placeholder
        ph = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int((SLIDE_W - Inches(8.0)) / 2), top=int(Inches(1.5)),
            width=int(Inches(8.0)), height=int(Inches(4.5)),
        )
        ph.fill.solid()
        ph.fill.fore_color.rgb = RGBColor(0xF5, 0xF5, 0xF5)
        ph.line.color.rgb = RGBColor(0xDD, 0xDD, 0xDD)
        ph.line.width = Pt(1)
        tf = ph.text_frame
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = "No Image"
        p.font.size = Pt(24)
        p.font.color.rgb = GRAY
        p.alignment = PP_ALIGN.CENTER

    return slide


# ═══════════════════════════════════════════════════════════════════
#  MASTER BUILDER — builds full PPT from config
# ═══════════════════════════════════════════════════════════════════

def build_member_stats_slide(prs, data=None):
    """
    Per-member stats slide: name + company on top, 3 stat boxes below.
    Shows current week's Slips Draft data only.
    data: {
        'name': 'John Doe',
        'company': 'Acme Corp',
        'referrals': '4',
        'oneToOnes': '2',
        'ceus': '0',
        'photo': '',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    name = data.get('name', '')
    company = data.get('company', '')

    # Name — Red, bold, 22pt per spacing rules (top=0.15")
    name_box = slide.shapes.add_textbox(
        left=Inches(0.5), top=Inches(0.15),
        width=Inches(10.0), height=Inches(0.7),
    )
    tf = name_box.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = name
    p.font.size = Pt(22)
    p.font.color.rgb = RED
    p.font.bold = True
    p.alignment = PP_ALIGN.LEFT

    # Company — Gray subtitle, 16pt per spacing rules
    if company:
        comp_box = slide.shapes.add_textbox(
            left=Inches(0.5), top=Inches(0.8),
            width=Inches(10.0), height=Inches(0.5),
        )
        tf = comp_box.text_frame
        p = tf.paragraphs[0]
        p.text = company
        p.font.size = Pt(16)
        p.font.color.rgb = GRAY
        p.alignment = PP_ALIGN.LEFT

    # Stat boxes — 1 row of 3 (Slips Draft: Referrals, 1-2-1s, CEUs)
    stats = [
        {'value': data.get('referrals', '0'), 'label': 'Referrals'},
        {'value': data.get('oneToOnes', '0'), 'label': '1-2-1s'},
        {'value': data.get('ceus', '0'), 'label': 'CEUs'},
    ]

    cols = 3
    box_w = Inches(3.5)
    box_h = Inches(2.5)
    gap_x = Inches(0.4)
    start_left = Inches(0.7)
    start_top = Inches(2.0)

    for idx, stat in enumerate(stats):
        col = idx % cols
        left = start_left + col * (box_w + gap_x)
        top = start_top

        box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(left), top=int(top),
            width=int(box_w), height=int(box_h),
        )
        box.fill.background()
        box.line.color.rgb = RGBColor(0xDD, 0xDD, 0xDD)
        box.line.width = Pt(1.5)

        # Value
        val_box = slide.shapes.add_textbox(
            left=int(left + Inches(0.2)), top=int(top + Inches(0.2)),
            width=int(box_w - Inches(0.4)), height=Inches(0.9),
        )
        tf = val_box.text_frame
        p = tf.paragraphs[0]
        p.text = str(stat['value'])
        p.font.size = Pt(36)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

        # Label
        lbl_box = slide.shapes.add_textbox(
            left=int(left + Inches(0.2)), top=int(top + Inches(1.0)),
            width=int(box_w - Inches(0.4)), height=Inches(0.6),
        )
        tf = lbl_box.text_frame
        p = tf.paragraphs[0]
        p.text = stat['label']
        p.font.size = Pt(14)
        p.font.color.rgb = DARK_GRAY
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    return slide


# ═══════════════════════════════════════════════════════════════════
#  RENEWAL COLUMNS SLIDE (3-column layout for Upcoming Renewals)
# ═══════════════════════════════════════════════════════════════════

def build_renewal_columns_slide(prs, data=None):
    """
    3-column layout for Secretary Treasurer Upcoming Renewals.
    data: {
        'title': 'Secretary Treasurer\\'s Report',
        'subtitle': 'Upcoming Renewals:',
        'col1_header': 'Members who Renewed',
        'col1_names': 'Name1\\nName2\\nName3',
        'col2_header': 'Renewal for April',
        'col2_names': 'Name4\\nName5',
        'col3_header': 'Renewal for May',
        'col3_names': 'Name6\\nName7',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', "Secretary Treasurer's Report")
    _add_title(slide, title, font_size=36, color=RED, top=0.15, bold=True)

    # Subtitle
    subtitle = data.get('subtitle', 'Upcoming Renewals:')
    sub_box = slide.shapes.add_textbox(
        left=Inches(0.8), top=Inches(1.1),
        width=SLIDE_W - Inches(1.6), height=Inches(0.5),
    )
    tf = sub_box.text_frame
    p = tf.paragraphs[0]
    p.text = subtitle
    p.font.size = Pt(24)
    p.font.color.rgb = BLACK
    p.font.bold = True

    # 3 columns
    col_w = Inches(3.6)
    col_gap = Inches(0.5)
    total_w = 3 * col_w + 2 * col_gap
    start_left = int((SLIDE_W - total_w) / 2)
    col_top = Inches(1.9)
    col_height = Inches(4.5)

    columns = [
        (data.get('col1_header', 'Members who Renewed'), data.get('col1_names', ''), RGBColor(0x22, 0x8B, 0x22)),
        (data.get('col2_header', 'Renewal for Month'), data.get('col2_names', ''), BLACK),
        (data.get('col3_header', 'Renewal for Month'), data.get('col3_names', ''), BLACK),
    ]

    for i, (header, names_str, name_color) in enumerate(columns):
        left = int(start_left + i * (col_w + col_gap))

        # Column border box
        box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=left, top=int(col_top),
            width=int(col_w), height=int(col_height),
        )
        box.fill.background()
        box.line.color.rgb = RED
        box.line.width = Pt(2)

        # Header
        hdr_box = slide.shapes.add_textbox(
            left=left + Inches(0.2), top=int(col_top + Inches(0.15)),
            width=int(col_w - Inches(0.4)), height=Inches(0.5),
        )
        tf = hdr_box.text_frame
        p = tf.paragraphs[0]
        p.text = header
        p.font.size = Pt(18)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

        # Names list
        if isinstance(names_str, str):
            names = [n.strip() for n in names_str.split('\n') if n.strip()]
        else:
            names = names_str or []

        names_box = slide.shapes.add_textbox(
            left=left + Inches(0.3), top=int(col_top + Inches(0.7)),
            width=int(col_w - Inches(0.6)), height=int(col_height - Inches(1.0)),
        )
        tf = names_box.text_frame
        tf.word_wrap = True
        for j, name in enumerate(names):
            p = tf.paragraphs[0] if j == 0 else tf.add_paragraph()
            p.text = name
            p.font.size = Pt(16)
            p.font.color.rgb = name_color
            p.font.bold = True
            p.space_after = Pt(4)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  INVESTMENT CARD SLIDE (2-card side-by-side for Annual Investment)
# ═══════════════════════════════════════════════════════════════════

def build_investment_card_slide(prs, data=None):
    """
    2-card side-by-side layout for Total Annual Investment.
    data: {
        'title': 'TOTAL ANNUAL INVESTMENT',
        'left_header': 'For New Members',
        'left_items': 'Annual Membership Fees: INR 25,000\\nAnnual Experience Fees: INR 35,000\\nTotal: INR 60,000 + GST',
        'right_header': 'For Renewing Members',
        'right_items': 'Annual Membership Fees: INR 20,000\\nAnnual Experience Fees: INR 30,000\\nTotal: INR 50,000 + GST',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'TOTAL ANNUAL INVESTMENT')
    _add_title(slide, title, font_size=38, color=RED, top=0.15, bold=True)

    # Two cards side by side
    card_w = Inches(5.5)
    card_gap = Inches(0.6)
    total_w = 2 * card_w + card_gap
    start_left = int((SLIDE_W - total_w) / 2)
    card_top = Inches(1.6)
    card_height = Inches(4.5)

    cards = [
        (data.get('left_header', 'For New Members'), data.get('left_items', '')),
        (data.get('right_header', 'For Renewing Members'), data.get('right_items', '')),
    ]

    for i, (header, items_str) in enumerate(cards):
        left = int(start_left + i * (card_w + card_gap))

        # Card background
        box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=left, top=int(card_top),
            width=int(card_w), height=int(card_height),
        )
        box.fill.solid()
        box.fill.fore_color.rgb = RGBColor(0xF8, 0xF8, 0xF8)
        box.line.color.rgb = RED
        box.line.width = Pt(2)

        # Card header with red background
        hdr_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=left + Inches(0.3), top=int(card_top + Inches(0.25)),
            width=int(card_w - Inches(0.6)), height=Inches(0.6),
        )
        hdr_box.fill.solid()
        hdr_box.fill.fore_color.rgb = RED
        hdr_box.line.fill.background()

        hdr_txt = slide.shapes.add_textbox(
            left=left + Inches(0.3), top=int(card_top + Inches(0.3)),
            width=int(card_w - Inches(0.6)), height=Inches(0.5),
        )
        tf = hdr_txt.text_frame
        p = tf.paragraphs[0]
        p.text = header
        p.font.size = Pt(20)
        p.font.color.rgb = WHITE
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

        # Items list
        if isinstance(items_str, str):
            items = [ln.strip() for ln in items_str.split('\n') if ln.strip()]
        else:
            items = items_str or []

        items_box = slide.shapes.add_textbox(
            left=left + Inches(0.5), top=int(card_top + Inches(1.2)),
            width=int(card_w - Inches(1.0)), height=int(card_height - Inches(1.6)),
        )
        tf = items_box.text_frame
        tf.word_wrap = True
        for j, item in enumerate(items):
            p = tf.paragraphs[0] if j == 0 else tf.add_paragraph()
            p.text = item
            p.font.size = Pt(18)
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.space_after = Pt(8)

    return slide


TEMPLATE_MAP = {
    'welcome': build_welcome_slide,
    'video': build_video_slide,
    'single_person': build_single_person_slide,
    'side_by_side': build_side_by_side_slide,
    'three_person': build_three_person_slide,
    'four_person': build_four_person_slide,
    'committee': build_committee_slide,
    'grid': build_grid_slide,
    'multi_person': build_multi_person_slide,
    'stats': build_stats_slide,
    'person_stats': build_person_stats_slide,
    'ethics': build_ethics_slide,
    'weekly_presentation': build_weekly_presentation_slide,
    'referrals_testimonials': build_referrals_testimonials_slide,
    'sponsor': build_sponsor_slide,
    'text_content': build_text_content_slide,
    'champion': build_champion_slide,
    'visitor_welcome': build_visitor_welcome_slide,
    'title_only': build_title_only_slide,
    'i_have': build_i_have_slide,
    'speaker_rotation': build_speaker_rotation_slide,
    'big_value': build_big_value_slide,
    'core_values': build_core_values_slide,
    'image_slide': build_image_slide,
    'member_stats': build_member_stats_slide,
    'renewal_columns': build_renewal_columns_slide,
    'investment_card': build_investment_card_slide,
}


def build_full_presentation(slides_config, output_path=None):
    """
    Build a complete BNI Kronos presentation from a list of slide configs.

    slides_config: [
        { 'template': 'welcome', 'data': { ... } },
        { 'template': 'video', 'data': { ... } },
        ...
    ]
    """
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H

    # Keys containing person names that should be title-cased
    NAME_KEYS = {'name', 'sponsor_name', 'next_presenter', 'company', 'business_type', 'subtitle'}

    for slide_cfg in slides_config:
        template_name = slide_cfg.get('template', 'welcome')
        data = slide_cfg.get('data', {})

        # Title-case name fields across all slides
        for key in NAME_KEYS:
            val = data.get(key)
            if val and isinstance(val, str):
                data[key] = title_case(val)
        # Also handle person lists (grid, committee, etc.)
        if 'people' in data and isinstance(data['people'], list):
            for person in data['people']:
                if isinstance(person, dict):
                    for key in NAME_KEYS:
                        val = person.get(key)
                        if val and isinstance(val, str):
                            person[key] = title_case(val)

        builder_fn = TEMPLATE_MAP.get(template_name)
        if builder_fn:
            builder_fn(prs, data)

    if output_path:
        prs.save(output_path)

    return prs
