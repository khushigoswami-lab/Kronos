"""Champions of the Month auto-switching slide template (R11 M35).

Replaces the legacy STATIC `champion` template (chevron banner + single
member) with a DESIGNATION-driven auto-switch:

  - 0 members → empty placeholder ("No champions assigned this month")
  - 1 member  → sponsor_card geometry (photo LEFT, role/company + name RIGHT)
  - 2 members → 2 cols x 1 row grid
  - 3 members → 3 cols x 1 row grid
  - 4 members → 2 cols x 2 rows grid
  - 5-6 members → 3 cols x 2 rows grid

Title auto-pluralizes: N=1 → "Champion of the Month";
N>=2 (or N=0 placeholder) → "Champions of the Month".

NO chevron banner. NO truncation — fit-ladder shrinks long names.
Mirrors the visual family of sponsor_card (Round 5 M11) + multi_person
(Round 6 M18).

data keys:
    title (str): override title (else auto-pluralized "Champion(s) of the Month")
    members (list[dict]): each member dict carries
        name (str)
        role (str): optional, displayed as black subtitle
        company (str): optional, joined with role under "·" or used alone
        photo (str): absolute path to photo file (may be empty)
        photo_crop_x / photo_crop_y / photo_crop_zoom: optional
"""
from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_AUTO_SIZE, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, BLACK, GRAY,
    SLIDE_W,
    _add_rounded_photo, _add_title,
    fit_font_size,
)
from linked_bindings import register_shape, register_shapes


# ── Layout constants ─────────────────────────────────────────────────
#
# Single-member layout (mirrors sponsor_card per locked spec):
_SINGLE_PHOTO_LEFT = 0.55
_SINGLE_PHOTO_TOP = 1.5
_SINGLE_PHOTO_W = 4.0
_SINGLE_PHOTO_H = 4.0
_SINGLE_RIGHT_LEFT = 5.0
_SINGLE_SUBTITLE_TOP = 2.5
_SINGLE_DASH_TOP = 4.0
_SINGLE_DASH_W = 1.5
_SINGLE_DASH_H = 0.08
_SINGLE_NAME_TOP = 5.0

# Grid layout origin / extent. Cell padding accounts for both inter-card
# gap AND the text strip beneath each photo.
_GRID_ORIGIN_LEFT = 0.6
_GRID_ORIGIN_TOP = 1.6
_GRID_W = 12.13
_GRID_H = 5.4
_GRID_PAD_Y = 0.4   # vertical gap between rows
_GRID_NAME_RESERVE = 0.55   # height reserved below photo for name
_GRID_ROLE_RESERVE = 0.40   # height reserved below name for role/company

# Map count → (cols, rows, photo_size_in). Photo sizes hand-picked so the
# resulting card (photo + text strip) fits the grid band with comfortable
# breathing room. Single-row counts (2, 3) use larger photos; double-row
# counts (4, 5, 6) shrink so the second row clears.
_GRID_SPEC = {
    2: dict(cols=2, rows=1, photo=3.0),
    3: dict(cols=3, rows=1, photo=2.6),
    4: dict(cols=2, rows=2, photo=2.2),
    5: dict(cols=3, rows=2, photo=2.0),
    6: dict(cols=3, rows=2, photo=2.0),
}


def _compose_subtitle(member):
    """Combine role and company into one subtitle line. Returns ''
    when neither is provided so the row collapses gracefully."""
    role = (member.get('role') or '').strip()
    company = (member.get('company') or '').strip()
    if role and company:
        return f"{role} · {company}"
    return role or company


def _add_text(slide, text, *, left, top, width, height,
              size, color, bold=False, align=PP_ALIGN.LEFT,
              floor_thresholds=None):
    """Helper — auto_size=NONE + word_wrap + fit_font_size ladder."""
    box = slide.shapes.add_textbox(
        left=int(Inches(left)), top=int(Inches(top)),
        width=int(Inches(width)), height=int(Inches(height)),
    )
    tf = box.text_frame
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.NONE
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = fit_font_size(text, size, thresholds=floor_thresholds) if floor_thresholds else Pt(size)
    p.font.color.rgb = color
    p.font.bold = bold
    p.alignment = align
    return box


def _build_zero_members(slide):
    """Empty placeholder when no members assigned this month."""
    msg_box = slide.shapes.add_textbox(
        left=int(Inches(1.0)),
        top=int(Inches(3.2)),
        width=int(SLIDE_W - Inches(2.0)),
        height=int(Inches(1.0)),
    )
    tf = msg_box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = "No champions assigned this month"
    p.font.size = Pt(24)
    p.font.color.rgb = GRAY  # slate-500-ish
    p.font.bold = False
    p.alignment = PP_ALIGN.CENTER


def _build_single_member(slide, member):
    """N=1: mirror sponsor_card geometry exactly per locked spec."""
    # Photo LEFT 4x4 at (0.55, 1.5)
    register_shape(slide, "photos", _add_rounded_photo(
        slide, member.get('photo', '') or '',
        Inches(_SINGLE_PHOTO_LEFT), Inches(_SINGLE_PHOTO_TOP),
        Inches(_SINGLE_PHOTO_W), Inches(_SINGLE_PHOTO_H),
        crop_x=member.get('photo_crop_x'),
        crop_y=member.get('photo_crop_y'),
        crop_zoom=member.get('photo_crop_zoom'),
    ))

    right_w = SLIDE_W - Inches(_SINGLE_RIGHT_LEFT) - Inches(0.5)

    # Subtitle (role/company) BLACK 24pt at (5.0, 2.5)
    subtitle = _compose_subtitle(member)
    if subtitle:
        subtitle_shape = _add_text(
            slide, subtitle,
            left=_SINGLE_RIGHT_LEFT, top=_SINGLE_SUBTITLE_TOP,
            width=right_w / 914400.0, height=1.2,
            size=24, color=BLACK, bold=False, align=PP_ALIGN.LEFT,
            floor_thresholds=[(28, 24), (40, 20), (60, 18), (90, 16)],
        )

        # RED dash 1.5"x0.08 at (5.0, 4.0)
        accent = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(Inches(_SINGLE_RIGHT_LEFT)),
            top=int(Inches(_SINGLE_DASH_TOP)),
            width=int(Inches(_SINGLE_DASH_W)),
            height=int(Inches(_SINGLE_DASH_H)),
        )
        accent.fill.solid()
        accent.fill.fore_color.rgb = RED
        accent.line.fill.background()
        register_shapes(slide, "subtitles", (subtitle_shape, accent))

    # Name RED 36pt at (5.0, 5.0). Fit ladder 36 → 30 → 26.
    name = (member.get('name') or '').strip()
    if name:
        register_shape(slide, "names", _add_text(
            slide, name,
            left=_SINGLE_RIGHT_LEFT, top=_SINGLE_NAME_TOP,
            width=right_w / 914400.0, height=1.2,
            size=36, color=RED, bold=True, align=PP_ALIGN.LEFT,
            floor_thresholds=[(18, 36), (28, 30), (40, 26), (60, 22), (90, 18)],
        ))


def _build_grid(slide, members):
    """Render 2-6 members as a grid using _GRID_SPEC."""
    count = len(members)
    spec = _GRID_SPEC.get(count) or _GRID_SPEC[6]
    cols = spec['cols']
    rows = spec['rows']
    photo_w = photo_h = spec['photo']

    # Card width includes photo plus a wider text strip beneath.
    text_strip = _GRID_NAME_RESERVE + _GRID_ROLE_RESERVE
    card_w = photo_w
    card_h = photo_h + text_strip

    # Distribute cards horizontally inside the grid band: equal padding
    # left, right, and between cards.
    total_card_w = card_w * cols
    leftover_x = max(0.0, _GRID_W - total_card_w)
    pad_x = leftover_x / (cols + 1)

    # Distribute rows vertically inside the grid band.
    total_card_h = card_h * rows
    leftover_y = max(0.0, _GRID_H - total_card_h)
    if rows == 1:
        pad_y_top = leftover_y / 2.0
        gap_y = 0.0
    else:
        # Equal padding above first row, between rows, and below last.
        pad_y_top = leftover_y / (rows + 1)
        gap_y = pad_y_top
    # Honor a minimum vertical gap between rows for visual breathing room.
    if rows > 1:
        gap_y = max(gap_y, _GRID_PAD_Y)

    for idx, member in enumerate(members):
        col = idx % cols
        row = idx // cols
        photo_left = _GRID_ORIGIN_LEFT + pad_x + col * (card_w + pad_x)
        photo_top = _GRID_ORIGIN_TOP + pad_y_top + row * (card_h + gap_y)

        register_shape(slide, "photos", _add_rounded_photo(
            slide, member.get('photo', '') or '',
            Inches(photo_left), Inches(photo_top),
            Inches(photo_w), Inches(photo_h),
            crop_x=member.get('photo_crop_x'),
            crop_y=member.get('photo_crop_y'),
            crop_zoom=member.get('photo_crop_zoom'),
        ))

        # Name RED 22pt centered under photo (full card width, fit ladder).
        name = (member.get('name') or '').strip()
        if name:
            register_shape(slide, "names", _add_text(
                slide, name,
                left=photo_left,
                top=photo_top + photo_h + 0.05,
                width=card_w,
                height=_GRID_NAME_RESERVE,
                size=22, color=RED, bold=True,
                align=PP_ALIGN.CENTER,
                floor_thresholds=[(14, 22), (20, 18), (28, 16), (40, 14)],
            ))

        # Role/company BLACK 14pt under name (optional).
        subtitle = _compose_subtitle(member)
        if subtitle:
            register_shape(slide, "subtitles", _add_text(
                slide, subtitle,
                left=photo_left,
                top=photo_top + photo_h + 0.05 + _GRID_NAME_RESERVE,
                width=card_w,
                height=_GRID_ROLE_RESERVE,
                size=14, color=BLACK, bold=False,
                align=PP_ALIGN.CENTER,
                floor_thresholds=[(28, 14), (44, 12), (60, 11)],
            ))


def build_champions_auto_slide(prs, data=None):
    """Champions of the Month — auto-switch by member count.

    data: {
        'title': str,                    # optional override
        'members': list[dict],           # one planned page: 0..6 members
    }
    """
    data = data or {}
    members = data.get('members') or []
    members = list(members)
    if len(members) > 6:
        raise ValueError("champions_auto accepts at most 6 members per page")
    count = len(members)

    slide = prs.slides.add_slide(prs.slide_layouts[11])

    # Title — auto-pluralize unless caller overrides.
    explicit_title = (data.get('title') or '').strip()
    if explicit_title:
        title = explicit_title
    else:
        title = "Champion of the Month" if count == 1 else "Champions of the Month"
    register_shape(slide, "title", _add_title(slide, title, font_size=40, color=RED, top=0.35, bold=True))

    if count == 0:
        _build_zero_members(slide)
    elif count == 1:
        _build_single_member(slide, members[0])
    else:
        _build_grid(slide, members)

    return slide
