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


def generate_countdown_video(duration=30, output_dir=None):
    """
    Generate a countdown video (e.g., 30s or 60s) with a red circular timer.
    Returns the path to the generated mp4 file.
    Caches by duration to avoid regenerating.
    """
    if output_dir is None:
        output_dir = os.path.join(ASSETS_DIR)
    os.makedirs(output_dir, exist_ok=True)

    output_path = os.path.join(output_dir, f'countdown_{duration}s.mp4')

    # Return cached if exists
    if os.path.exists(output_path) and output_path in COUNTDOWN_CACHE:
        return output_path

    # Generate countdown video using ffmpeg
    # - Transparent-ish dark background
    # - Big white number counting down
    # - Red circular progress ring
    size = 200
    r = 85  # ring radius
    cx = size // 2
    cy = size // 2
    thickness = 10

    # Build ffmpeg command for countdown
    # Using lavfi virtual input to generate frames
    filter_complex = (
        f"color=c=0x222222:s={size}x{size}:d={duration}:r=30,"
        # Red circle background ring
        f"drawbox=x=0:y=0:w={size}:h={size}:color=0x222222@1:t=fill,"
        # Outer circle (dark red track)
        f"geq="
        f"lum='if(between(hypot(X-{cx},Y-{cy}),{r-thickness},{r}),40,lum(X,Y))':"
        f"cb='if(between(hypot(X-{cx},Y-{cy}),{r-thickness},{r}),128,cb(X,Y))':"
        f"cr='if(between(hypot(X-{cx},Y-{cy}),{r-thickness},{r}),160,cr(X,Y))',"
        # Countdown number
        f"drawtext=text='%{{eif\\:{duration}-t\\:d}}':"
        f"fontsize=72:fontcolor=white:"
        f"x=(w-tw)/2:y=(h-th)/2"
    )

    cmd = [
        FFMPEG, '-y',
        '-f', 'lavfi',
        '-i', f'color=c=0x222222:s={size}x{size}:d={duration}:r=30',
        '-vf', (
            f"drawtext=text='%{{eif\\:{duration}-t\\:d}}':"
            f"fontsize=80:fontcolor=white:x=(w-tw)/2:y=(h-th)/2,"
            f"drawbox=x=0:y={size-6}:w='iw*({duration}-t)/{duration}':h=6:color=red@0.9:t=fill"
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
    # "K R O N O S" text under logo
    txBox = slide.shapes.add_textbox(
        left=SLIDE_W - Inches(2.2),
        top=Inches(1.1),
        width=Inches(2.0),
        height=Inches(0.4),
    )
    tf = txBox.text_frame
    p = tf.paragraphs[0]
    p.text = "K R O N O S"
    p.font.size = Pt(13)
    p.font.color.rgb = DARK_GRAY
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER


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


def _add_title(slide, text, font_size=38, color=RED, top=0.15, bold=True):
    """Add a centered title at the top of the slide."""
    txBox = slide.shapes.add_textbox(
        left=Inches(0.5),
        top=Inches(top),
        width=SLIDE_W - Inches(3.5),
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

    # "K R O N O S" under center logo
    txBox2 = slide.shapes.add_textbox(
        left=Inches(2.5), top=Inches(4.7),
        width=Inches(8.333), height=Inches(0.6),
    )
    tf2 = txBox2.text_frame
    p2 = tf2.paragraphs[0]
    p2.text = "K R O N O S"
    p2.font.size = Pt(32)
    p2.font.color.rgb = DARK_GRAY
    p2.font.bold = True
    p2.alignment = PP_ALIGN.CENTER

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

    # Video area (black rectangle placeholder or actual video)
    video_path = data.get('video_path', '')
    vid_left = Inches(2.0)
    vid_top = Inches(1.3)
    vid_w = Inches(9.333)
    vid_h = Inches(5.0)

    if video_path and os.path.exists(video_path):
        slide.shapes.add_movie(
            video_path,
            left=int(vid_left), top=int(vid_top),
            width=int(vid_w), height=int(vid_h),
            mime_type='video/mp4',
        )
    else:
        # Black placeholder
        ph = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(vid_left), top=int(vid_top),
            width=int(vid_w), height=int(vid_h),
        )
        ph.fill.solid()
        ph.fill.fore_color.rgb = RGBColor(0x00, 0x00, 0x00)
        ph.line.fill.background()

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

def build_three_person_slide(prs, data=None):
    """
    Three people in a row with photos and labels.
    data: {
        'title': 'Chapter partners',
        'people': [
            {'name': 'Name', 'role': 'Hisab Kitab Partner', 'photo': '...'},
            ...
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Chapter Partners')
    _add_title(slide, title, font_size=40, color=RED, top=0.15)

    people = data.get('people', [{}, {}, {}])
    photo_w = Inches(2.8)
    photo_h = Inches(3.0)
    gap = Inches(0.6)
    total_w = photo_w * 3 + gap * 2
    start_left = (SLIDE_W - total_w) / 2
    photo_top = Inches(1.5)

    for i, person in enumerate(people[:3]):
        left = start_left + i * (photo_w + gap)
        _add_rounded_photo(slide, person.get('photo', ''), left, photo_top, photo_w, photo_h)

        # Name + Role below
        label_lines = []
        label_sizes = []
        label_colors = []
        label_bolds = []

        name = person.get('name', '')
        role = person.get('role', '')
        if name:
            label_lines.append(name)
            label_sizes.append(16)
            label_colors.append(BLACK)
            label_bolds.append(True)
        if role:
            label_lines.append(role)
            label_sizes.append(14)
            label_colors.append(RED)
            label_bolds.append(True)

        if label_lines:
            _add_multiline_label(slide, label_lines, left, Inches(4.7), photo_w,
                                 font_sizes=label_sizes, colors=label_colors, bolds=label_bolds)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 5: Multi-Person Row (4 people) — Visitor Gifting
# ═══════════════════════════════════════════════════════════════════

def build_four_person_slide(prs, data=None):
    """
    Four people in a row with photos.
    data: {
        'title': 'Visitor Gifting Partners',
        'people': [ {'name': '...', 'photo': '...'}, ... ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Visitor Gifting Partners')
    _add_title(slide, title, font_size=38, color=RED, top=0.15)

    people = data.get('people', [{}, {}, {}, {}])
    photo_w = Inches(2.4)
    photo_h = Inches(2.8)
    gap = Inches(0.5)
    total_w = photo_w * 4 + gap * 3
    start_left = (SLIDE_W - total_w) / 2
    photo_top = Inches(1.5)

    for i, person in enumerate(people[:4]):
        left = start_left + i * (photo_w + gap)
        _add_rounded_photo(slide, person.get('photo', ''), left, photo_top, photo_w, photo_h)

        name = person.get('name', '')
        if name:
            _add_label(slide, name, left, Inches(4.5), photo_w, font_size=14, color=BLACK)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 6: Committee Flow (2 rows with arrows)
# ═══════════════════════════════════════════════════════════════════

def build_committee_slide(prs, data=None):
    """
    Membership Committee style — 2 rows of people with arrow connectors.
    data: {
        'title': 'Membership Committee',
        'rows': [
            [ {'name': '...', 'role': '1-2-1 Q&Q', 'photo': '...'}, ... ],
            [ ... ]
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)

    title = data.get('title', 'Membership Committee')
    _add_title(slide, title, font_size=38, color=RED, top=0.15)

    rows = data.get('rows', [[], []])
    photo_w = Inches(1.8)
    photo_h = Inches(2.0)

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


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 7: Grid Layout — auto-paginates for any number of people
# ═══════════════════════════════════════════════════════════════════

def _build_single_grid_slide(prs, title, people, cols=5, max_rows=2):
    """Build one grid slide page with up to cols*max_rows people."""
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    _add_chrome(slide)
    _add_title(slide, title, font_size=40, color=RED, top=0.15)

    photo_w = Inches(1.6)
    photo_h = Inches(1.8)
    gap_x = Inches(0.7)
    gap_y = Inches(0.3)
    total_row_w = cols * photo_w + (cols - 1) * gap_x
    start_left = (SLIDE_W - total_row_w) / 2

    for idx, person in enumerate(people):
        row = idx // cols
        col = idx % cols
        left = start_left + col * (photo_w + gap_x)
        top = Inches(1.3) + row * (photo_h + Inches(1.2) + gap_y)

        _add_rounded_photo(slide, person.get('photo', ''), left, top, photo_w, photo_h)

        role = person.get('role', '')
        name = person.get('name', '')
        lines = []
        sizes = []
        colors = []
        bolds = []
        if role:
            lines.append(role)
            sizes.append(10)
            colors.append(BLACK)
            bolds.append(True)
        if name:
            lines.append(name)
            sizes.append(10)
            colors.append(RED)
            bolds.append(True)

        if lines:
            _add_multiline_label(slide, lines, left - Inches(0.2), top + photo_h + Inches(0.05),
                                 photo_w + Inches(0.4),
                                 font_sizes=sizes, colors=colors, bolds=bolds)

    return slide


def build_grid_slide(prs, data=None):
    """
    Grid of people with role + name labels. Auto-paginates into multiple
    slides if more than 10 people (2 rows x 5 cols per slide).
    data: {
        'title': 'Extended LT',
        'people': [ {'name': '...', 'role': '...', 'photo': '...'}, ... ]
    }
    """
    data = data or {}
    title = data.get('title', 'Extended LT')
    people = data.get('people', [])
    # Filter out empty entries
    people = [p for p in people if p.get('name') or p.get('photo') or p.get('role')]

    if not people:
        # Still create one empty slide
        return _build_single_grid_slide(prs, title, [], cols=5, max_rows=2)

    per_page = 10  # 2 rows x 5 cols
    slide = None
    for i in range(0, len(people), per_page):
        chunk = people[i:i + per_page]
        slide = _build_single_grid_slide(prs, title, chunk, cols=5, max_rows=2)

    return slide


# ═══════════════════════════════════════════════════════════════════
#  TEMPLATE 8: Stats / Infographic
# ═══════════════════════════════════════════════════════════════════

def build_stats_slide(prs, data=None):
    """
    Stats slide with icon-number-label blocks.
    data: {
        'title': 'Global Stats - Last 12 Months',
        'stats': [
            {'value': '11,707', 'label': 'Chapters', 'icon': '...'},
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

    # Layout: up to 3 per row, 2 rows
    cols = min(3, len(stats))
    rows = math.ceil(len(stats) / cols)
    item_w = Inches(3.5)
    item_h = Inches(2.0)
    gap_x = Inches(0.5)
    gap_y = Inches(0.3)

    total_row_w = cols * item_w + (cols - 1) * gap_x
    start_left = (SLIDE_W - total_row_w) / 2

    for idx, stat in enumerate(stats[:6]):
        row = idx // cols
        col = idx % cols
        left = start_left + col * (item_w + gap_x)
        top = Inches(1.5) + row * (item_h + gap_y)

        # Value (big number)
        val_box = slide.shapes.add_textbox(
            left=int(left), top=int(top),
            width=int(item_w), height=Inches(0.9),
        )
        tf = val_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = str(stat.get('value', ''))
        p.font.size = Pt(40)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

        # Label
        lbl_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(0.9)),
            width=int(item_w), height=Inches(0.5),
        )
        tf2 = lbl_box.text_frame
        p2 = tf2.paragraphs[0]
        p2.text = str(stat.get('label', ''))
        p2.font.size = Pt(20)
        p2.font.color.rgb = BLACK
        p2.font.bold = True
        p2.alignment = PP_ALIGN.CENTER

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

    # Name (big, bold)
    name = data.get('name', '')
    if name:
        name_box = slide.shapes.add_textbox(
            left=Inches(5.5), top=Inches(1.5),
            width=Inches(6.0), height=Inches(0.8),
        )
        tf = name_box.text_frame
        p = tf.paragraphs[0]
        p.text = name
        p.font.size = Pt(36)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    # Business type
    biz_type = data.get('business_type', '')
    if biz_type:
        biz_box = slide.shapes.add_textbox(
            left=Inches(5.5), top=Inches(2.5),
            width=Inches(6.0), height=Inches(0.6),
        )
        tf = biz_box.text_frame
        p = tf.paragraphs[0]
        p.text = biz_type
        p.font.size = Pt(22)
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

    # ── Embedded video (right side, below company) ──
    video_path = data.get('video_path', '')
    if video_path and os.path.exists(video_path):
        vid_left = Inches(5.5)
        vid_top = Inches(4.0)
        vid_w = Inches(5.5)
        vid_h = Inches(2.5)
        slide.shapes.add_movie(
            video_path,
            left=int(vid_left), top=int(vid_top),
            width=int(vid_w), height=int(vid_h),
            mime_type='video/mp4',
        )

    # ── Countdown timer (bottom-right) ──
    timer = data.get('timer', 30)
    badge_size = Inches(1.3)
    badge_left = SLIDE_W - badge_size - Inches(0.5)
    badge_top = SLIDE_H - badge_size - Inches(0.8)

    try:
        countdown_path = generate_countdown_video(duration=timer)
        movie_shape = slide.shapes.add_movie(
            countdown_path,
            left=int(badge_left), top=int(badge_top),
            width=int(badge_size), height=int(badge_size),
            mime_type='video/mp4',
        )
        _set_video_autoplay(slide, movie_shape)
    except Exception:
        # Fallback: static badge if video generation fails
        badge = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(badge_left), top=int(badge_top),
            width=int(badge_size), height=int(badge_size),
        )
        badge.fill.solid()
        badge.fill.fore_color.rgb = RED
        badge.line.fill.background()
        tf = badge.text_frame
        tf.word_wrap = False
        p = tf.paragraphs[0]
        p.text = str(timer)
        p.font.size = Pt(48)
        p.font.color.rgb = WHITE
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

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
#  MASTER BUILDER — builds full PPT from config
# ═══════════════════════════════════════════════════════════════════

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
