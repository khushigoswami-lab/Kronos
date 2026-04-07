"""
BNI Kronos PPT Maker — Slide Templates
All 10+ slide types for the weekly BNI Kronos chapter meeting.
"""

import os
import io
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


def _add_title(slide, text, font_size=38, color=RED, top=0.15, bold=True):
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

    # "WELCOME TO" centered
    txBox = slide.shapes.add_textbox(
        left=Inches(2.5), top=Inches(1.5),
        width=Inches(8.333), height=Inches(0.8),
    )
    tf = txBox.text_frame
    p = tf.paragraphs[0]
    p.text = "WELCOME TO"
    p.font.size = Pt(40)
    p.font.color.rgb = BLACK
    p.alignment = PP_ALIGN.CENTER

    # Center BNI logo
    center_logo_w = Inches(4.5)
    center_logo_h = Inches(2.4)
    if os.path.exists(BNI_LOGO):
        slide.shapes.add_picture(
            BNI_LOGO,
            left=int((SLIDE_W - center_logo_w) / 2),
            top=Inches(2.4),
            width=center_logo_w, height=center_logo_h,
        )

    # Logo only — no chapter name text on welcome slide

    # Date
    date_text = data.get('date', '')
    if not date_text:
        now = datetime.now()
        date_text = f"{now.day}- {now.strftime('%B')} - {now.year}"

    txBox3 = slide.shapes.add_textbox(
        left=Inches(2.5), top=Inches(5.4),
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

    title = data.get('title', 'National Anthem')
    _add_title(slide, title, font_size=40, color=RED, top=0.15)

    # Video area (black background + video with black poster)
    video_path = data.get('video_path', '')
    vid_left = Inches(2.0)
    vid_top = Inches(1.3)
    vid_w = Inches(9.333)
    vid_h = Inches(5.0)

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
    _add_title(slide, title, font_size=40, color=RED, top=0.15)

    # Center photo
    photo_w = Inches(3.5)
    photo_h = Inches(3.8)
    photo_left = (SLIDE_W - photo_w) / 2
    photo_top = Inches(1.5)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Name below photo
    name = data.get('name', '')
    if name:
        _add_label(slide, name, Inches(2.5), Inches(5.5), Inches(8.333),
                   font_size=32, color=BLACK, bold=True)

    # Optional subtitle (e.g., topic, business, story headline)
    subtitle = data.get('subtitle', '')
    if subtitle:
        _add_label(slide, subtitle, Inches(2.5), Inches(6.1), Inches(8.333),
                   font_size=20, color=GRAY, bold=False)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 4: Multi-Person Row (3 people) — Chapter Partners
# ═══════════════════════════════════════════════════════════════════

# ═══════════════════════════════════════════════════════════════════
#  GENERIC: Person Grid — max 10 per slide, 5 per row, auto-scaling
# ═══════════════════════════════════════════════════════════════════

def _build_person_grid_slide(prs, title, people, show_role=False, cols=5, max_per_slide=10):
    """
    Build one slide with people arranged in a grid.
    Max 5 per row, max 10 per slide (2 rows of 5).
    Photos and text auto-scale based on count.
    """
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)
    _add_title(slide, title, font_size=38, color=RED, top=0.15)

    count = len(people)
    if count == 0:
        return slide

    num_rows = max(1, -(-count // cols))  # ceil division

    # Available area: top=1.3" to bottom=~6.8" (before footer), width=~12.5"
    avail_h = Inches(5.3)   # vertical space for content
    avail_w = SLIDE_W - Inches(0.8)  # horizontal space
    start_top = Inches(1.3)
    label_h = Inches(0.45) if show_role else Inches(0.3)

    # Calculate photo size to fit
    gap_x = Inches(0.3)
    gap_y = Inches(0.15)
    max_photo_w = (avail_w - gap_x * (cols - 1)) / cols
    max_photo_h = (avail_h - (label_h + gap_y) * num_rows) / num_rows
    # Keep aspect ratio roughly square-ish, cap size
    photo_w = min(max_photo_w, Inches(2.4))
    photo_h = min(max_photo_h, Inches(2.8))
    # Ensure minimum readable size
    photo_w = max(photo_w, Inches(1.2))
    photo_h = max(photo_h, Inches(1.4))

    name_size = 14 if count <= 5 else 12 if count <= 8 else 10
    role_size = name_size - 2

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
            label_colors.append(BLACK)
            label_bolds.append(True)
        if show_role and role:
            label_lines.append(role)
            label_sizes.append(role_size)
            label_colors.append(RED)
            label_bolds.append(True)
        if label_lines:
            _add_multiline_label(slide, label_lines, left, top + photo_h + Inches(0.03), photo_w,
                                 font_sizes=label_sizes, colors=label_colors, bolds=label_bolds)

    return slide


def _build_person_slides(prs, title, people, show_role=False, cols=5, max_per_slide=10):
    """Build multiple slides if people > max_per_slide, otherwise one slide."""
    slide = None
    for i in range(0, max(1, len(people)), max_per_slide):
        chunk = people[i:i + max_per_slide]
        slide = _build_person_grid_slide(prs, title, chunk, show_role=show_role, cols=cols, max_per_slide=max_per_slide)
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
    Membership Committee — uses generic person grid.
    Max 10 per slide, 5 per row. Auto-paginates if > 10.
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

    return _build_person_slides(prs, title, all_people, show_role=True)


def build_grid_slide(prs, data=None):
    """
    Grid of people — uses generic person grid.
    Max 10 per slide, 5 per row. Auto-paginates if > 10.
    data: {
        'title': 'Extended LT',
        'people': [ {'name': '...', 'role': '...', 'photo': '...'}, ... ]
    }
    """
    data = data or {}
    title = data.get('title', 'Extended LT')
    people = data.get('people', [])
    people = [p for p in people if p.get('name') or p.get('photo') or p.get('role')]
    show_role = any(p.get('role') for p in people)
    return _build_person_slides(prs, title, people, show_role=show_role)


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
    _add_title(slide, title, font_size=36, color=RED, top=0.15)

    stats = data.get('stats', [])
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
    _add_title(slide, title, font_size=34, color=RED, top=0.15)

    # Photo on left
    photo_w = Inches(3.8)
    photo_h = Inches(4.2)
    photo_left = Inches(1.0)
    photo_top = Inches(1.5)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Stat boxes on right
    stats = data.get('stats', [])
    box_left = Inches(6.5)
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

def build_weekly_presentation_slide(prs, data=None):
    """
    Member weekly presentation: photo left, name + business right, timer badge.
    data: {
        'title': 'Weekly Presentation',
        'name': 'Stavan Pandya',
        'business_type': 'Retail Loan',
        'company': 'Moneymine Professional Services Pvt.Ltd',
        'photo': '...',
        'timer': 30,
        'next_presenter': 'Vipul Prajapati',
        'video_path': '' (optional)
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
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

    # Name (big, bold) — auto-size font for long names
    name = data.get('name', '')
    if name:
        name_size = Pt(36) if len(name) <= 20 else Pt(28) if len(name) <= 30 else Pt(22)
        name_box = slide.shapes.add_textbox(
            left=Inches(5.5), top=Inches(1.5),
            width=Inches(6.0), height=Inches(1.0),
        )
        tf = name_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = name
        p.font.size = name_size
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    # Business type — split at ">" into multiple lines
    biz_type = data.get('business_type', '')
    if biz_type:
        biz_lines = [part.strip() for part in biz_type.split('>')]
        line_count = len(biz_lines)
        biz_size = Pt(14) if line_count <= 2 else Pt(12)
        biz_box = slide.shapes.add_textbox(
            left=Inches(5.5), top=Inches(2.5),
            width=Inches(6.0), height=Inches(1.2),
        )
        tf = biz_box.text_frame
        tf.word_wrap = True
        # First line
        p = tf.paragraphs[0]
        p.text = biz_lines[0]
        p.font.size = biz_size
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER
        # Remaining lines
        for line in biz_lines[1:]:
            p = tf.add_paragraph()
            p.text = line
            p.font.size = biz_size
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

    # Company name
    company = data.get('company', '')
    if company:
        comp_box = slide.shapes.add_textbox(
            left=Inches(5.5), top=Inches(3.2),
            width=Inches(6.0), height=Inches(0.8),
        )
        tf = comp_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = company
        p.font.size = Pt(20)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    # Next presenter
    next_pres = data.get('next_presenter', '')
    if next_pres:
        next_box = slide.shapes.add_textbox(
            left=Inches(5.5), top=Inches(4.5),
            width=Inches(6.0), height=Inches(0.5),
        )
        tf = next_box.text_frame
        p = tf.paragraphs[0]
        p.text = f"Next Presenter \u2013 {next_pres}"
        p.font.size = Pt(18)
        p.font.color.rgb = DARK_GRAY
        p.alignment = PP_ALIGN.CENTER

    timer = int(data.get('timer', 30))

    # ── Video: trim to 30s + countdown overlay baked in ──
    video_path = data.get('video_path', '')
    if video_path and os.path.exists(video_path):
        vid_left = Inches(5.5)
        vid_top = Inches(1.5)
        vid_w = Inches(6.5)
        vid_h = Inches(4.5)
        _add_video_with_black_bg(slide, video_path, vid_left, vid_top, vid_w, vid_h, autoplay=True)

    # ── Countdown timer — ALWAYS added to every weekly presentation slide ──
    timer_w = Inches(1.2)
    timer_h = Inches(1.2)
    timer_left = SLIDE_W - timer_w - Inches(0.5)
    timer_top = SLIDE_H - timer_h - Inches(0.8)

    try:
        countdown_path = generate_countdown_video(duration=timer, size=180)
        poster_path = _generate_countdown_poster(duration=timer, size=180)

        # Black background for timer
        bg = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(timer_left), top=int(timer_top),
            width=int(timer_w), height=int(timer_h),
        )
        bg.fill.solid()
        bg.fill.fore_color.rgb = RGBColor(0x1A, 0x1A, 0x1A)
        bg.line.fill.background()

        # Embed countdown video with poster showing the number
        movie_shape = slide.shapes.add_movie(
            countdown_path,
            left=int(timer_left), top=int(timer_top),
            width=int(timer_w), height=int(timer_h),
            mime_type='video/mp4',
            poster_frame_image=poster_path,
        )
        _set_video_autoplay(slide, movie_shape)
    except Exception:
        # Fallback: static dark badge with timer number
        badge = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(timer_left), top=int(timer_top),
            width=int(timer_w), height=int(timer_h),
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
        # "sec" label
        p2 = tf.add_paragraph()
        p2.text = "sec"
        p2.font.size = Pt(14)
        p2.font.color.rgb = GRAY
        p2.alignment = PP_ALIGN.CENTER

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

    # Person photo (centered, below logo)
    photo_w = Inches(2.8)
    photo_h = Inches(3.0)
    photo_left = (SLIDE_W - photo_w) / 2
    photo_top = Inches(3.4)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Sponsor name
    sponsor_name = data.get('sponsor_name', '')
    if sponsor_name:
        _add_label(slide, sponsor_name, Inches(2.5), Inches(6.5), Inches(8.333),
                   font_size=24, color=BLACK, bold=True)

    # Company name
    company_name = data.get('company_name', '')
    if company_name:
        _add_label(slide, company_name, Inches(2.5), Inches(6.9), Inches(8.333),
                   font_size=18, color=RED, bold=True)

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
    Champion slide with photo, name, achievement category, and value.
    data: {
        'title': 'Champion of the Month',
        'name': 'John Doe',
        'achievement': 'Most Referrals',
        'value': '25',
        'photo': '...',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Champion of the Month')
    _add_title(slide, title, font_size=38, color=RED, top=0.15)

    # Photo (centered)
    photo_w = Inches(3.5)
    photo_h = Inches(3.8)
    photo_left = (SLIDE_W - photo_w) / 2
    photo_top = Inches(1.3)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Achievement badge (value in red circle)
    value = data.get('value', '')
    if value:
        badge_size = Inches(1.5)
        badge_left = SLIDE_W / 2 + Inches(2.5)
        badge_top = Inches(1.5)
        badge = slide.shapes.add_shape(
            MSO_SHAPE.OVAL,
            left=int(badge_left), top=int(badge_top),
            width=int(badge_size), height=int(badge_size),
        )
        badge.fill.solid()
        badge.fill.fore_color.rgb = RED
        badge.line.fill.background()
        tf = badge.text_frame
        tf.word_wrap = False
        p = tf.paragraphs[0]
        p.text = str(value)
        p.font.size = Pt(36)
        p.font.color.rgb = WHITE
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER
        tf.paragraphs[0].space_before = Pt(15)

    # Name
    name = data.get('name', '')
    if name:
        _add_label(slide, name, Inches(2.5), Inches(5.3), Inches(8.333),
                   font_size=32, color=BLACK, bold=True)

    # Achievement category
    achievement = data.get('achievement', '')
    if achievement:
        _add_label(slide, achievement, Inches(2.5), Inches(5.9), Inches(8.333),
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
    Simple slide with just a large centered title.
    Used for: Did We Skip Anyone, Door Prizes, Golden Mic, Thank You, etc.
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', '')
    if title:
        txBox = slide.shapes.add_textbox(
            left=Inches(1.0), top=Inches(2.0),
            width=Inches(11.0), height=Inches(2.5),
        )
        tf = txBox.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = title
        p.font.size = Pt(48)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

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

    # Title
    title_box = slide.shapes.add_textbox(
        left=Inches(2.0), top=Inches(0.5),
        width=Inches(9.0), height=Inches(1.0),
    )
    tf = title_box.text_frame
    p = tf.paragraphs[0]
    p.text = data.get('title', 'I have:')
    p.font.size = Pt(44)
    p.font.color.rgb = RED
    p.font.bold = True
    p.font.italic = True
    p.alignment = PP_ALIGN.CENTER

    # Items with blanks
    items = [
        "Done ____ 1-2-1s",
        "____ Referrals",
        "____ Testimonials",
        "____ Visitors",
        "____ Thank you slips",
    ]

    y_start = Inches(2.0)
    line_height = Inches(0.9)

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
        _add_title(slide, title, font_size=36, color=RED, top=0.15, bold=True)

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
    _add_title(slide, title, font_size=40, color=RED, top=0.15, bold=True)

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
    if title:
        _add_title(slide, title, font_size=40, color=RED, top=0.15, bold=True)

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
    Per-member stats slide: name + company on top, stat boxes below.
    data: {
        'name': 'John Doe',
        'company': 'Acme Corp',
        'referrals': '3.5',
        'oneToOnes': '2.0',
        'tyfcb': '1.5',
        'visitors': '4',
        'sponsors': '1',
        'score': '85',
        'color': 'GREEN',
        'photo': '',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    name = data.get('name', '')
    company = data.get('company', '')

    # Name
    name_size = Pt(32) if len(name) <= 20 else Pt(26) if len(name) <= 30 else Pt(20)
    name_box = slide.shapes.add_textbox(
        left=Inches(0.5), top=Inches(0.3),
        width=Inches(10.0), height=Inches(0.7),
    )
    tf = name_box.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = name
    p.font.size = name_size
    p.font.color.rgb = RED
    p.font.bold = True
    p.alignment = PP_ALIGN.LEFT

    # Company
    if company:
        comp_box = slide.shapes.add_textbox(
            left=Inches(0.5), top=Inches(0.9),
            width=Inches(10.0), height=Inches(0.5),
        )
        tf = comp_box.text_frame
        p = tf.paragraphs[0]
        p.text = company
        p.font.size = Pt(16)
        p.font.color.rgb = DARK_GRAY
        p.alignment = PP_ALIGN.LEFT

    # Score badge (top right, before BNI logo)
    score = data.get('score', '0')
    color = data.get('color', 'RED')
    score_color = RGBColor(0x22, 0x8B, 0x22) if color == 'GREEN' else RGBColor(0xFF, 0xA5, 0x00) if color == 'ORANGE' else RED

    score_circle = slide.shapes.add_shape(
        MSO_SHAPE.OVAL,
        left=int(Inches(9.0)), top=int(Inches(0.3)),
        width=int(Inches(1.0)), height=int(Inches(1.0)),
    )
    score_circle.fill.solid()
    score_circle.fill.fore_color.rgb = score_color
    score_circle.line.fill.background()

    score_tf = score_circle.text_frame
    score_tf.word_wrap = False
    sp = score_tf.paragraphs[0]
    sp.text = score
    sp.font.size = Pt(28)
    sp.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    sp.font.bold = True
    sp.alignment = PP_ALIGN.CENTER
    score_tf.paragraphs[0].space_before = Pt(8)

    # Stat boxes — 2 rows of 3
    stats = [
        {'value': data.get('referrals', '0'), 'label': 'Referrals/Week'},
        {'value': data.get('oneToOnes', '0'), 'label': '1-2-1s/Week'},
        {'value': data.get('tyfcb', '0'), 'label': 'TYFCB Ratio'},
        {'value': data.get('visitors', '0'), 'label': 'Visitors'},
        {'value': data.get('sponsors', '0'), 'label': 'Sponsors'},
        {'value': score, 'label': 'Total Score'},
    ]

    cols = 3
    box_w = Inches(3.5)
    box_h = Inches(1.8)
    gap_x = Inches(0.4)
    gap_y = Inches(0.3)
    start_left = Inches(0.7)
    start_top = Inches(1.8)

    for idx, stat in enumerate(stats):
        col = idx % cols
        row = idx // cols
        left = start_left + col * (box_w + gap_x)
        top = start_top + row * (box_h + gap_y)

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


TEMPLATE_MAP = {
    'welcome': build_welcome_slide,
    'video': build_video_slide,
    'single_person': build_single_person_slide,
    'three_person': build_three_person_slide,
    'four_person': build_four_person_slide,
    'committee': build_committee_slide,
    'grid': build_grid_slide,
    'stats': build_stats_slide,
    'person_stats': build_person_stats_slide,
    'ethics': build_ethics_slide,
    'weekly_presentation': build_weekly_presentation_slide,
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

    for slide_cfg in slides_config:
        template_name = slide_cfg.get('template', 'welcome')
        data = slide_cfg.get('data', {})
        builder_fn = TEMPLATE_MAP.get(template_name)
        if builder_fn:
            builder_fn(prs, data)

    if output_path:
        prs.save(output_path)

    return prs
