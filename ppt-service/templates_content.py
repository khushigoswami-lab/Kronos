"""Content slide templates: welcome, video, stats, ethics, sponsor, champion, text."""
import os
import json
from datetime import datetime

from lxml import etree
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# C6 (2026-05-03): cascade-by-paragraph animation for quote slides.
# python-pptx has no animation API, so we emit raw <p:timing> XML.
_P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"

from theme import (
    RED, DARK_RED, BLACK, WHITE, GRAY, DARK_GRAY,
    SLIDE_W, SLIDE_H, BNI_LOGO, ICONS_DIR,
    SAFE_TOP, SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_H, SAFE_W,
    _add_rounded_photo, _add_title, _add_label,
    _add_video_with_black_bg, _add_pptx_hyperlink, fit_font_size, photo_rect_mode,
)
from templates_weekly import _fit_member_size
from template_text import fit_template_text, fit_template_builder_text, register_stats_text
from linked_bindings import bind_new_shapes, register_shape
from reference_member_cards import reference_card_geometry
from standard_people import LT20_PEOPLE_BBOX, render_standard_people_slide


@fit_template_builder_text
def build_welcome_slide(prs, data=None):
    """
    Welcome slide with center BNI logo, KRONOS text, and date.
    data: { 'date': '25- March - 2026' } (optional, auto-generates if missing)
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])


    # "WELCOME TO" -- centered, black
    txBox = slide.shapes.add_textbox(
        left=Inches(2.5), top=Inches(0.80),
        width=Inches(8.333), height=Inches(0.8),
    )
    tf = txBox.text_frame
    p = tf.paragraphs[0]
    chapter_name = str(data.get("chapter_name") or "").strip()
    welcome_line = f"WELCOME TO {chapter_name}".strip() if chapter_name else "WELCOME TO"
    p.text = welcome_line
    p.font.size = fit_font_size(welcome_line, 40)
    p.font.color.rgb = BLACK
    p.alignment = PP_ALIGN.CENTER
    register_shape(slide, "chapter_name", txBox)

    # Center BNI logo. Source asset is 1920x1024 (~1.875 aspect). We size to
    # 6.0" x 3.2" — exact aspect match — so the visible BNI letters use the
    # full vertical band available between the layout-11 top chrome (~1.21")
    # and the date textbox (top=4.85" below). This is up from the prior 4.5"
    # x 2.4" which left the logo floating small in the centre of the slide.
    center_logo_w = Inches(6.0)
    center_logo_h = Inches(3.2)
    if os.path.exists(BNI_LOGO):
        slide.shapes.add_picture(
            BNI_LOGO,
            left=int((SLIDE_W - center_logo_w) / 2),
            top=Inches(1.45),
            width=center_logo_w, height=center_logo_h,
        )

    # Date below logo. Pushed from 4.4" → 4.85" so the bigger logo (extending
    # to 4.65") doesn't overlap. Layout-11 footer chrome starts ~6.4", so 4.85
    # leaves ample room for the 0.7" date textbox.
    date_text = data.get('date', '')
    if not date_text:
        now = datetime.now()
        date_text = f"{now.day} - {now.strftime('%B')} - {now.year}"
    meeting_number = data.get("meeting_number")
    if meeting_number not in (None, ""):
        date_text = f"{date_text}  ·  Meeting {meeting_number}"

    txBox3 = slide.shapes.add_textbox(
        left=Inches(2.5), top=Inches(4.85),
        width=Inches(8.333), height=Inches(0.7),
    )
    tf3 = txBox3.text_frame
    p3 = tf3.paragraphs[0]
    p3.text = date_text
    p3.font.size = fit_font_size(date_text, 32, [(28, 32), (42, 26), (60, 22)])
    p3.font.color.rgb = BLACK
    p3.font.bold = True
    p3.alignment = PP_ALIGN.CENTER
    register_shape(slide, "meeting_details", txBox3)

    tagline = str(data.get("tagline") or "").strip()
    if tagline:
        tag_box = slide.shapes.add_textbox(
            left=Inches(1.2), top=Inches(5.55),
            width=Inches(10.9), height=Inches(0.55),
        )
        tag_p = tag_box.text_frame.paragraphs[0]
        tag_p.text = tagline
        tag_p.font.size = fit_font_size(tagline, 20)
        tag_p.font.color.rgb = DARK_GRAY
        tag_p.alignment = PP_ALIGN.CENTER
        register_shape(slide, "tagline", tag_box)

    return slide


@fit_template_builder_text
def build_video_slide(prs, data=None):
    """Video slide — title-bar variant or full-bleed depending on input.

    Two contracts in one function:

    1. **With ``title``** (e.g. slide_02 National Anthem): the slide keeps the
       Kronos theme background and the red title bar at the top; the video sits
       inset below the title so the chrome remains visible through playback.
    2. **Without ``title``** (e.g. slide_05b/40/49b sponsor videos,
       slide_26 Video Slide): the video is full-bleed — covers the entire
       13.333" × 7.5" canvas with no title, no theme bg, no chrome. The
       embedded movie *is* the slide.

    No-video fallback (no ``video_path``, empty string, or missing file): the
    full-bleed black rectangle from ``_add_video_with_black_bg`` covers the
    canvas (no centered "in the middle" placeholder). Sponsor video slides
    that haven't been uploaded yet remain navigable as a black slide rather
    than rendering an obviously-broken inset rectangle.

    data: { 'title': 'National Anthem', 'video_path': '...' }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', '')
    video_path = data.get('video_path', '')
    # Round 10 / M31 — explicit `full_bleed` override. When the key is absent
    # we fall back to the legacy heuristic (title-bearing → inset, no-title →
    # full-bleed) so existing meeting_config callers behave exactly as
    # before. When present, the boolean is authoritative.
    full_bleed_raw = data.get('full_bleed', None)
    if full_bleed_raw is None:
        full_bleed = not bool(title)
    elif isinstance(full_bleed_raw, bool):
        full_bleed = full_bleed_raw
    else:
        full_bleed = str(full_bleed_raw).lower() in ('true', '1', 'yes')

    if not full_bleed and title:
        # Inset variant: theme background + red title bar + inset video frame.
        # top=0.15 (was 0.35) — title sits closer to top edge so it doesn't
        # collide with the video frame below. Title textbox height is 0.9",
        # so title now occupies 0.15"-1.05" instead of 0.35"-1.25".
        register_shape(slide, "title", _add_title(slide, title, font_size=40, color=RED, top=0.15))
        # Inset leaves a clear margin above the top bar (y≤1.21") and below
        # the bottom bar (y≥6.41") so the theme frame remains visible through
        # the whole video playback.
        vid_left, vid_top, vid_w, vid_h = Inches(2.0), Inches(1.35), Inches(9.333), Inches(5.0)
    else:
        # Full-bleed variant: no _add_title — the video covers the canvas.
        # The no-video fallback (a black rectangle from
        # _add_video_with_black_bg) covers the canvas instead of appearing
        # as an inset block over the theme background.
        vid_left, vid_top, vid_w, vid_h = 0, 0, SLIDE_W, SLIDE_H

    media_start = len(slide.shapes)
    _add_video_with_black_bg(slide, video_path, vid_left, vid_top, vid_w, vid_h, autoplay=True)
    bind_new_shapes(slide, "video_path", media_start)

    return slide


@fit_template_builder_text
def build_external_pptx_slide(prs, data=None):
    """Presentation slide that hands off to a member's own .pptx via hyperlink.

    In slideshow mode, clicking the red button launches the member's deck in
    slideshow and returns to this presentation when the child ends. The click
    target is baked as a relative path so the generated file + the member
    decks must ship together (typically as a zip bundle).

    data keys:
        title (str): display title, default "Presentation".
        pptx_rel_target (str): relative path baked into the hyperlink, e.g.
            ``"./presentations/presentation-1.pptx"``. Only the bundle preparer
            supplies this target after registering the external attachment.
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title') or 'Presentation'
    fit_template_text(_add_title(slide, title, font_size=44, color=RED, top=0.5), 44, bold=True)

    pptx_rel_target = data.get('pptx_rel_target') or ''

    # Compact pill (5.5" x 1.1") \u2014 replaces the prior 8" x 3.5" billboard
    # rectangle so the play target is recognizable in slideshow mode without
    # dominating the canvas. Vertical center sits at ~4.0" Y (top=3.45")
    # which lands neatly between the title (top=0.5") and the subcaption
    # (top=6.0"). Brand-red fill + white play icon keeps the call-to-action
    # obvious without the 90s-billboard feel.
    btn_w = Inches(5.5)
    btn_h = Inches(1.1)
    btn_left = int((SLIDE_W - btn_w) / 2)
    btn_top = Inches(3.45)
    btn = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        left=btn_left, top=btn_top,
        width=int(btn_w), height=int(btn_h),
    )
    btn.fill.solid()
    if pptx_rel_target:
        btn.fill.fore_color.rgb = RED
        btn_label = "\u25B6  Start Presentation"
    else:
        btn.fill.fore_color.rgb = GRAY
        btn_label = "No presentation uploaded"
    btn.line.fill.background()

    tf = btn.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.2)
    tf.margin_right = Inches(0.2)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = btn_label
    p.font.size = Pt(28)
    p.font.bold = True
    p.font.color.rgb = WHITE
    p.alignment = PP_ALIGN.CENTER

    if pptx_rel_target:
        _add_pptx_hyperlink(btn, pptx_rel_target)

    if pptx_rel_target:
        _add_label(
            slide,
            "Click to play in slideshow mode",
            left=Inches(0.5), top=Inches(5.8), width=SLIDE_W - Inches(1.0),
            font_size=14, color=GRAY, bold=False,
        )

    return slide


# Stats slide geometry (inches). Each slot is one icon + big number + label group.
# Text boxes keep python-pptx's default 0.1 in left/right insets, which the
# measured fit removes from the box width.
_STAT_TEXT_FRAME = {'unit': 'in', 'marginLeft': 0.1, 'marginRight': 0.1,
                    'marginTop': 0.05, 'marginBottom': 0.05}
_STAT_LINE_FACTOR = 1.2          # line box height / point size
_STAT_BOX_PAD = 0.10             # top + bottom text inset of a stat text box
_STAT_VALUE_LABEL_GAP = 0.10     # clear space between the number and its label
_STAT_ICON_TEXT_GAP = 0.20       # clear space between the icon box and the text boxes
_STATS_SLOTS = (
    # hero (top centre), 2 x 2 grid, then a bottom centre sixth
    dict(icon_left=4.3, icon_size=1.2, text_w=4.0, top=1.15, value_pt=52, label_pt=22),
    dict(icon_left=1.5, icon_size=1.0, text_w=3.5, top=2.90, value_pt=40, label_pt=20),
    dict(icon_left=7.5, icon_size=1.0, text_w=3.5, top=2.90, value_pt=40, label_pt=20),
    dict(icon_left=1.5, icon_size=1.0, text_w=3.5, top=4.45, value_pt=40, label_pt=20),
    dict(icon_left=7.5, icon_size=1.0, text_w=3.5, top=4.45, value_pt=40, label_pt=20),
    dict(icon_left=4.5, icon_size=1.0, text_w=4.0, top=5.95, value_pt=36, label_pt=18),
)


def _stat_geometry(slot):
    """Resolve one stats slot into absolute box positions (inches).

    The value box and the label box are stacked with a clear gap between them,
    the text starts a clear gap right of the icon box, and the icon box is
    centred vertically on the whole group.
    """
    value_h = slot['value_pt'] * _STAT_LINE_FACTOR / 72 + _STAT_BOX_PAD
    label_h = slot['label_pt'] * _STAT_LINE_FACTOR / 72 + _STAT_BOX_PAD
    group_h = value_h + _STAT_VALUE_LABEL_GAP + label_h
    return dict(
        slot,
        value_top=slot['top'], value_h=value_h,
        label_top=slot['top'] + value_h + _STAT_VALUE_LABEL_GAP, label_h=label_h,
        icon_top=slot['top'] + (group_h - slot['icon_size']) / 2,
        text_left=slot['icon_left'] + slot['icon_size'] + _STAT_ICON_TEXT_GAP,
    )


@fit_template_builder_text
def build_stats_slide(prs, data=None):
    """
    Stats slide matching BNI Kronos style.
    data: {
        'title': 'Global Stats - Last 12 Months',
        'stats': [
            {'value': '11,707', 'label': 'Chapters'},
            ...
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Global Stats')
    title_shape = _add_title(slide, title, font_size=38, color=RED, top=0.15)
    complete_stats = data.get('_k61_complete_stats') is True
    if complete_stats:
        title_shape.text_frame.paragraphs[0].font.name = "Arial"
    register_shape(slide, "title", title_shape)
    if complete_stats:
        slide.part._k61_stats_page = (prs.slide_width, prs.slide_height)
        register_stats_text(slide, title_shape, "title", title)

    stats = data.get('stats', [])
    if isinstance(stats, str):
        try:
            stats = json.loads(stats)
        except (json.JSONDecodeError, TypeError):
            stats = []
    if not stats:
        return slide

    # K2.1: no stat is dropped. Six or more use a 2-column safe-area grid.
    if len(stats) < len(_STATS_SLOTS):
        slots = _STATS_SLOTS
    else:
        rows = -(-len(stats) // 2)
        region_top = SAFE_TOP / Inches(1)
        region_bottom = min(SAFE_BOTTOM, prs.slide_height) / Inches(1)
        pitch = (region_bottom - region_top) / rows
        # Scale the type and icon, then fit against the rendered text boxes.
        # actual text boxes. The old sixth hero slot entered footer artwork.
        scale = min(1.0, (pitch - .15) / 1.3)
        value_pt, label_pt = 40 * scale, 20 * scale
        icon_size = min(1.0, pitch * .6)
        slots = tuple(
            dict(icon_left=1.5 if i % 2 == 0 else 7.5, icon_size=icon_size, text_w=3.5,
                 top=region_top + (i // 2) * pitch, value_pt=value_pt, label_pt=label_pt)
            for i in range(len(stats))
        )

    for idx, stat in enumerate(stats):
        pos = _stat_geometry(slots[idx])
        stat_start = len(slide.shapes)

        # Icon: strict lookup by explicit `icon` key. If missing or not found,
        # skip the icon entirely (no letter-circle fallback). The icon keeps its
        # own aspect ratio: it is contained in, and centred on, a square box.
        label_text = str(stat.get('label', ''))
        value_text = str(stat.get('value', ''))
        icon_name = stat.get('icon', '') or ''
        if icon_name:
            icon_path = os.path.join(ICONS_DIR, f'{icon_name}_icon.png')
            if os.path.exists(icon_path):
                try:
                    from PIL import Image
                    with Image.open(icon_path) as source:
                        icon_px_w, icon_px_h = source.size
                    scale = min(1.0 / icon_px_w, 1.0 / icon_px_h)
                    icon_w = icon_px_w * scale * pos['icon_size']
                    icon_h = icon_px_h * scale * pos['icon_size']
                    slide.shapes.add_picture(
                        icon_path,
                        left=Inches(pos['icon_left'] + (pos['icon_size'] - icon_w) / 2),
                        top=Inches(pos['icon_top'] + (pos['icon_size'] - icon_h) / 2),
                        width=Inches(icon_w), height=Inches(icon_h),
                    )
                except Exception:
                    pass

        # Value (big number): measured to fit its box, never truncated.
        val_box = slide.shapes.add_textbox(
            left=Inches(pos['text_left']), top=Inches(pos['value_top']),
            width=Inches(pos['text_w']), height=Inches(pos['value_h']),
        )
        tf = val_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = value_text
        p.font.size = Pt(pos['value_pt'])
        if complete_stats:
            p.font.name = 'Arial'
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT

        # Label below the value, with clear space between them.
        lbl_box = slide.shapes.add_textbox(
            left=Inches(pos['text_left']), top=int(val_box.top + val_box.height + Inches(_STAT_VALUE_LABEL_GAP)),
            width=Inches(pos['text_w']), height=Inches(pos['label_h']),
        )
        tf2 = lbl_box.text_frame
        p2 = tf2.paragraphs[0]
        p2.text = label_text
        p2.font.size = Pt(pos['label_pt'])
        if complete_stats:
            p2.font.name = 'Arial'
        p2.font.color.rgb = BLACK
        p2.font.bold = True
        p2.alignment = PP_ALIGN.LEFT
        if complete_stats:
            register_stats_text(slide, val_box, f"stats[{idx}].value", value_text)
            register_stats_text(slide, lbl_box, f"stats[{idx}].label", label_text)
        bind_new_shapes(slide, "stats", stat_start)

    return slide


@fit_template_builder_text
def build_person_stats_slide(prs, data=None):
    """
    Photo on left, stat boxes on right (e.g., Ahmedabad Region Stats).
    data: {
        'title': 'Ahmedabad Region Stats (Till Date)',
        'photo': '...',
        'stats': [
            {'value': '3090+', 'label': 'Members'},
            ...
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Region Stats')
    title_shape = _add_title(slide, title, font_size=38, color=RED, top=0.15, italic=True)
    register_shape(slide, "title", title_shape)

    # Photo on left
    photo_w = Inches(4.0)
    photo_h = Inches(4.0)
    photo_left = Inches(0.75)
    photo_top = Inches(1.35)
    if photo_rect_mode():
        # The measured Ahmedabad portrait uses the standard LT20 hero frame.
        # Keep this slide's vertical position and stat boxes; routing the whole
        # slide through the people renderer would discard its stats.
        frame = reference_card_geometry(1, [], LT20_PEOPLE_BBOX, style="lt20")["cards"][0]["portrait"]["bbox"]
        photo_left = Inches(frame["x"])
        photo_w = Inches(frame["w"])
        photo_h = Inches(frame["h"])
    photo_start = len(slide.shapes)
    _add_rounded_photo(
        slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
        crop_x=data.get('photo_crop_x'),
        crop_y=data.get('photo_crop_y'),
        crop_zoom=data.get('photo_crop_zoom'),
    )
    bind_new_shapes(slide, "photo", photo_start)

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
    # K2.1: no stat is dropped. Four or more scale above the footer keepout.
    scale = 1.0
    if len(stats) > 3:
        pitch = (min(SAFE_BOTTOM, prs.slide_height) / Inches(1) - 1.5) / len(stats)
        scale = min(1.0, pitch / 1.5)
        box_h = Inches(1.2 * scale)
        gap = Inches(0.3 * scale)

    for idx, stat in enumerate(stats):
        top = Inches(1.5) + idx * (box_h + gap)
        stat_start = len(slide.shapes)

        # Box border
        box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(box_left), top=int(top),
            width=int(box_w), height=int(box_h),
        )
        box.fill.background()
        box.line.color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
        box.line.width = Pt(1.5)

        # Value + label use measured fit and a real 0.10 in clear gap.  The
        # older boxes overlapped by 0.10 in, which put the number on the label
        # on slide 45 when PowerPoint used its actual line metrics.
        value_width = (box_w - Inches(0.6)) / Inches(1)
        value_height = 0.55 * scale
        label_height = 0.35 * scale
        value_text = str(stat.get('value', ''))
        label_text = str(stat.get('label', ''))
        val_box = slide.shapes.add_textbox(
            left=int(box_left + Inches(0.3)), top=int(top + Inches(0.1 * scale)),
            width=int(box_w - Inches(0.6)), height=Inches(value_height),
        )
        tf = val_box.text_frame
        tf.word_wrap = True
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = value_text
        p.font.size = Pt(32 * scale)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

        lbl_box = slide.shapes.add_textbox(
            left=int(box_left + Inches(0.3)), top=int(top + Inches(0.75 * scale)),
            width=int(box_w - Inches(0.6)), height=Inches(label_height),
        )
        tf2 = lbl_box.text_frame
        tf2.word_wrap = True
        tf2.margin_left = tf2.margin_right = tf2.margin_top = tf2.margin_bottom = 0
        tf2.vertical_anchor = MSO_ANCHOR.MIDDLE
        p2 = tf2.paragraphs[0]
        p2.text = label_text
        p2.font.size = Pt(18 * scale)
        p2.font.color.rgb = BLACK
        p2.font.bold = False
        p2.alignment = PP_ALIGN.CENTER
        bind_new_shapes(slide, "stats", stat_start)

    return slide


@fit_template_builder_text
def build_ethics_slide(prs, data=None):
    """
    Bullet list with red diagonal stripe icons.
    data: {
        'title': 'BNI Code of Ethics',
        'items': [ 'I will provide the quality of services...', ... ],
        'footnote': '*(Professional standards...)'
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'BNI Code of Ethics')
    register_shape(slide, "title", _add_title(slide, title, font_size=40, color=RED, top=0.15))

    items = data.get('items', [])
    if isinstance(items, str):
        items = [line.strip() for line in items.split('\n') if line.strip()]
    start_top = Inches(1.4)
    item_height = Inches(0.7)

    for idx, item_text in enumerate(items):
        top = start_top + idx * item_height
        item_start = len(slide.shapes)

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
        bind_new_shapes(slide, "items", item_start)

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
        register_shape(slide, "footnote", txBox)

    return slide


@fit_template_builder_text
def build_text_content_slide(prs, data=None):
    """
    General content slide with title and bullet points.
    data: {
        'title': 'Purpose and Overview',
        'content': 'Point 1\\nPoint 2\\nPoint 3',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Content')
    register_shape(slide, "title", _add_title(slide, title, font_size=40, color=RED, top=0.15))

    content = data.get('content', '')
    if isinstance(content, str):
        items = [line.strip() for line in content.split('\n') if line.strip()]
    else:
        items = content

    start_top = Inches(1.4)
    item_height = Inches(0.65)

    for idx, item_text in enumerate(items):
        top = start_top + idx * item_height
        content_start = len(slide.shapes)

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
        bind_new_shapes(slide, "content", content_start)

    return slide


@fit_template_builder_text
def build_quote_slide(prs, data=None):
    """
    Free-flowing prose slide for quotes (e.g. slide_92 Positive Quote).

    Renders the entire ``content`` value as a single centered paragraph
    block with a dynamic font size — NO bullets, NO decorative quotation
    marks. Authors include their own punctuation/attribution if desired.

    Architectural note: ``build_text_content_slide`` is a list-renderer
    (red-oval bullet per line). For prose like quotes that's structurally
    wrong — multi-line attribution gets bullet points. This template is
    the prose counterpart.

    data: {
        'title': 'Positive Quote',
        'content': 'The way to get started is to quit talking and begin doing.\\n— Walt Disney',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Positive Quote')
    register_shape(slide, "title", _add_title(slide, title, font_size=40, color=RED, top=0.15))

    content = data.get('content', '') or ''
    if not isinstance(content, str):
        content = str(content)
    content = content.strip()
    if not content:
        return slide

    # Body box: horizontally centered with ~1" left/right breathing room,
    # vertically centered around the slide midpoint (3.75").
    # Fix #6: previously the body extended from SAFE_TOP+1.25"=2.6" all the
    # way to SAFE_BOTTOM=6.31", so its centre sat at 4.45" — 0.7" below the
    # slide midpoint, making short quotes look bottom-weighted. Now we use
    # a fixed body height of 3.5" centred on the slide vertical midpoint
    # (so body_top=2.0", body_bottom=5.5"). With MSO_ANCHOR.MIDDLE on the
    # text frame, the text always sits at the slide vertical centre.
    body_height = Inches(3.5)
    body_top = (SLIDE_H - body_height) / 2  # = 2.0"
    # Defensive: never overlap the title baseline.
    title_clearance_min = SAFE_TOP + Inches(0.4)
    if body_top < title_clearance_min:
        body_top = title_clearance_min
    body_margin = Inches(1.0)
    body_left = SAFE_LEFT + body_margin
    body_width = SAFE_W - 2 * body_margin

    txBox = slide.shapes.add_textbox(
        left=int(body_left), top=int(body_top),
        width=int(body_width), height=int(body_height),
    )
    tf = txBox.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf.margin_left = Inches(0.1)
    tf.margin_right = Inches(0.1)
    tf.margin_top = Inches(0.05)
    tf.margin_bottom = Inches(0.05)

    # Dynamic font: 44pt cap → 20pt floor based on total length.
    # Fix #6: prior cap of 32pt left short quotes looking small in the
    # available band. Bumped to 44pt so a one-liner has visual presence;
    # floor lifted from 18→20pt so very long quotes stay readable.
    font_size = fit_font_size(
        content,
        max_pt=44,
        thresholds=[
            (40, 44),
            (90, 36),
            (160, 28),
            (260, 24),
            (380, 22),
            (10_000, 20),
        ],
    )

    # Render each line as its own paragraph (preserving author intent —
    # e.g. attribution on its own line) but WITHOUT bullets. python-pptx
    # textboxes default to no bullets at the XML level (no <a:buChar> /
    # <a:buAutoNum>), so we don't need to emit <a:buNone>.
    lines = content.split('\n')
    for idx, line in enumerate(lines):
        if idx == 0:
            p = tf.paragraphs[0]
        else:
            p = tf.add_paragraph()
        p.text = line
        p.alignment = PP_ALIGN.CENTER
        for run in p.runs:
            run.font.size = font_size
            run.font.color.rgb = DARK_GRAY
    register_shape(slide, "content", txBox)

    # C6 (2026-05-03): auto-cascade animation — each line appears 1500ms
    # after the previous on slide entry. Skip for single-line quotes.
    if len(lines) > 1:
        _add_quote_cascade_animation(slide, txBox, num_paragraphs=len(lines), delay_ms=1500)

    return slide


def _add_quote_cascade_animation(slide, shape, num_paragraphs, delay_ms=1500):
    """Inject a per-paragraph cascade-appear animation into the slide.

    The first paragraph appears on slide entry (delay=0); each subsequent
    paragraph appears delay_ms milliseconds after the previous. Implemented
    by emitting raw <p:timing> XML since python-pptx has no animation API.

    The presetID=1 / presetClass="entr" combination is PowerPoint's
    "Appear" entrance effect — the simplest cross-version-compatible
    animation. Each effect targets a single paragraph via <p:pRg st=N end=N>.
    """
    shape_id = shape.shape_id
    nsmap = {'p': _P_NS}

    effect_xml_parts = []
    for i in range(num_paragraphs):
        delay = 0 if i == 0 else delay_ms
        # First paragraph runs as "afterEffect" of slide-start;
        # subsequent paragraphs as "afterEffect" with their own delay.
        effect_xml_parts.append(f"""
        <p:par xmlns:p="{_P_NS}">
          <p:cTn id="{10 + i * 10}" presetID="1" presetClass="entr" presetSubtype="0"
                 fill="hold" grpId="0" nodeType="afterEffect">
            <p:stCondLst><p:cond delay="{delay}"/></p:stCondLst>
            <p:childTnLst>
              <p:set>
                <p:cBhvr>
                  <p:cTn id="{11 + i * 10}" dur="1" fill="hold"/>
                  <p:tgtEl><p:spTgt spid="{shape_id}"><p:txEl><p:pRg st="{i}" end="{i}"/></p:txEl></p:spTgt></p:tgtEl>
                  <p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst>
                </p:cBhvr>
                <p:to><p:strVal val="visible"/></p:to>
              </p:set>
            </p:childTnLst>
          </p:cTn>
        </p:par>""".strip())

    timing_xml = f"""<p:timing xmlns:p="{_P_NS}">
      <p:tnLst>
        <p:par>
          <p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot">
            <p:childTnLst>
              <p:seq concurrent="1" nextAc="seek">
                <p:cTn id="2" dur="indefinite" nodeType="mainSeq">
                  <p:childTnLst>{''.join(effect_xml_parts)}</p:childTnLst>
                </p:cTn>
                <p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>
                <p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>
              </p:seq>
            </p:childTnLst>
          </p:cTn>
        </p:par>
      </p:tnLst>
    </p:timing>"""

    timing_el = etree.fromstring(timing_xml)
    slide._element.append(timing_el)


@fit_template_builder_text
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
    if photo_rect_mode():
        company = (data.get('company_name', '') or '').strip()
        return render_standard_people_slide(
            prs, title=data.get('title', 'Sponsor'),
            people=[{
                'name': data.get('sponsor_name', ''), 'company': company,
                'photo': data.get('photo', ''), 'photo_crop_x': data.get('photo_crop_x'),
                'photo_crop_y': data.get('photo_crop_y'), 'photo_crop_zoom': data.get('photo_crop_zoom'),
                **({key: data.get(key, company if key == 'company' else '') for key in ('role', 'category', 'company')} if data.get('memberFields') is not None else {}),
            }],
            detail_fields=['company'] if company else [],
            title_color=RED, title_font_size=40, title_top=0.15,
            bindings={'title': 'title', 'photo': 'photo', 'name': 'sponsor_name', 'company': 'company_name'},
            member_fields=data.get('memberFields'),
        )
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Sponsor')
    register_shape(slide, "title", _add_title(slide, title, font_size=40, color=RED, top=0.15))

    # Company logo (centered, top area)
    logo_path = data.get('logo', '')
    logo_w = Inches(4.0)
    logo_h = Inches(2.0)
    if logo_path and os.path.exists(logo_path):
        logo_start = len(slide.shapes)
        slide.shapes.add_picture(
            logo_path,
            left=int((SLIDE_W - logo_w) / 2),
            top=Inches(1.2),
            width=int(logo_w), height=int(logo_h),
        )
        bind_new_shapes(slide, "logo", logo_start)

    # Person photo (centered, below logo)
    photo_w = Inches(2.5)
    photo_h = Inches(3.0)
    photo_left = (SLIDE_W - photo_w) / 2
    photo_top = Inches(3.4)
    photo_start = len(slide.shapes)
    _add_rounded_photo(
        slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
        crop_x=data.get('photo_crop_x'),
        crop_y=data.get('photo_crop_y'),
        crop_zoom=data.get('photo_crop_zoom'),
    )
    bind_new_shapes(slide, "photo", photo_start)

    # Sponsor name
    sponsor_name = data.get('sponsor_name', '')
    if sponsor_name:
        register_shape(slide, "sponsor_name", _add_label(slide, sponsor_name, Inches(8.3), Inches(4.2), Inches(4.533),
                   font_size=22, color=RED, bold=True))

    # Company name
    company_name = data.get('company_name', '')
    if company_name:
        register_shape(slide, "company_name", _add_label(slide, company_name, Inches(8.3), Inches(5.1), Inches(4.533),
                   font_size=16, color=GRAY, bold=True))

    return slide


@fit_template_builder_text
def build_champion_slide(prs, data=None):
    """
    Champion slide: dark arrow banner LEFT with category, photo RIGHT.
    data: {
        'title': 'Champion of the Month',
        'name': 'John Doe',
        'achievement': 'Referral Champion',
        'value': '25',
        'photo': '...',
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Champion of the Month')
    register_shape(slide, "title", _add_title(slide, title, font_size=38, color=RED, top=0.15))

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
    register_shape(slide, "achievement", arrow)

    # RIGHT: Photo with border
    photo_w = Inches(3.5)
    photo_h = Inches(4.0)
    photo_left = Inches(7.5)
    photo_top = Inches(1.5)
    photo_start = len(slide.shapes)
    _add_rounded_photo(
        slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
        crop_x=data.get('photo_crop_x'),
        crop_y=data.get('photo_crop_y'),
        crop_zoom=data.get('photo_crop_zoom'),
    )
    bind_new_shapes(slide, "photo", photo_start)

    # Name below photo
    name = data.get('name', '')
    if name:
        register_shape(slide, "name", _add_label(slide, name, Inches(7.0), Inches(5.7), Inches(4.5),
                   font_size=22, color=RED, bold=True))

    return slide


GREEN_TL = RGBColor(0x16, 0xA3, 0x4A)
YELLOW_TL = RGBColor(0xCA, 0x8A, 0x04)


@fit_template_builder_text
def build_traffic_lights_slide(prs, data=None):
    """Board of member traffic-light counts. Never truncates names."""
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_title(slide, data.get("title") or "Traffic Lights", font_size=36, color=RED, top=0.15)

    columns = (
        ("green", "Green", GREEN_TL, data.get("green", 0)),
        ("yellow", "Yellow", YELLOW_TL, data.get("yellow", 0)),
        ("red", "Red", RED, data.get("red", 0)),
    )
    width = Inches(3.4)
    for i, (_key, label, color, count) in enumerate(columns):
        left = Inches(1.1 + i * 3.7)
        box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, left, Inches(1.3), width, Inches(2.2),
        )
        box.fill.solid()
        box.fill.fore_color.rgb = color
        box.line.fill.background()
        tf = box.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = f"{label}\n{count}"
        p.font.size = Pt(28)
        p.font.bold = True
        p.font.color.rgb = WHITE
        p.alignment = PP_ALIGN.CENTER

    members = data.get("members") or []
    if isinstance(members, str):
        try:
            members = json.loads(members)
        except (json.JSONDecodeError, TypeError):
            members = []
    names = [
        str(m.get("name") or "")
        for m in members
        if isinstance(m, dict) and m.get("name")
    ]
    if names:
        list_box = slide.shapes.add_textbox(
            left=Inches(1.1), top=Inches(3.7),
            width=Inches(11.1), height=Inches(2.4),
        )
        frame = list_box.text_frame
        frame.word_wrap = True
        p = frame.paragraphs[0]
        p.text = "  ·  ".join(names)
        p.font.size = fit_font_size(p.text, 16, [(80, 16), (160, 13), (240, 11)])
        p.font.color.rgb = BLACK

    return slide
