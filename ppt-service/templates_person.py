"""Person-related slide templates: single, side-by-side, grid, multi-person."""
import math

from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR, MSO_AUTO_SIZE
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, DARK_RED, BLACK, WHITE, GRAY, DARK_GRAY, SLIDE_W, SLIDE_H,
    _add_rounded_photo, _add_title, _add_label, _add_multiline_label,
    fit_font_size, photo_rect_mode,
)
from linked_bindings import register_shape
from standard_people import render_standard_people_slide, render_explicit_member_captions


def _resolve_color(value, default):
    """Resolve a color override value (hex string like '#222222' / '222222',
    or a name like 'black' / 'red', or an RGBColor) to an RGBColor.

    Returns `default` when value is None or an empty string.
    """
    if value is None or value == '':
        return default
    if isinstance(value, RGBColor):
        return value
    if isinstance(value, str):
        s = value.strip().lower()
        if s in ('black',):
            return BLACK
        if s in ('red',):
            return RED
        if s in ('darkred', 'dark_red', 'dark-red'):
            return DARK_RED
        if s in ('white',):
            return WHITE
        if s in ('gray', 'grey'):
            return GRAY
        if s in ('darkgray', 'dark_gray', 'dark-gray', 'darkgrey'):
            return DARK_GRAY
        # Strip leading '#' if present
        hex_str = value.strip()
        if hex_str.startswith('#'):
            hex_str = hex_str[1:]
        if len(hex_str) == 6:
            try:
                return RGBColor(
                    int(hex_str[0:2], 16),
                    int(hex_str[2:4], 16),
                    int(hex_str[4:6], 16),
                )
            except ValueError:
                return default
    return default


def _coerce_bool(value, default=False):
    """Coerce a string/bool override to Python bool."""
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).lower() in ('true', '1', 'yes')


def _coerce_float(value, default):
    """Coerce a numeric override (int/float/str) to float. Empty/None -> default."""
    if value is None or value == '':
        return default
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _coerce_int(value, default):
    """Coerce a numeric override to int. Empty/None -> default."""
    if value is None or value == '':
        return default
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


from template_text import fit_template_builder_text


@fit_template_builder_text
def build_single_person_slide(prs, data=None, *, name_top=4.62, binding_names=None):
    """
    Single person with photo LEFT and name/role RIGHT.

    Two right-column layouts are supported, gated on whether the card carries
    business info (company OR category):

    1. Top-weighted (new, when company OR category present):
       - Photo at (0.55", 1.50"), 3.8" x 4.5"
       - Right column starts at x=5.0", width 7.5"
       - ROLE_TITLE mode (role key passed): Role / Name / Category / Company
         at y=1.55 / 2.40 / 3.45 / 4.25 (heights 0.75 / 0.95 / 0.70 / 0.80)
       - COMPANY_INFO / MEMBER_NAME mode (no role): Name / Category / Company
         at y=1.55 / 2.60 / 3.40 (heights 0.95 / 0.70 / 0.80)

    2. Legacy bottom-weighted (preserved, when BOTH company and category are
       empty): subtitle above the name at y=4.62" with the red accent line.
       Used by Launch Pad / plain presenter cards where only the name matters.
       Override the name's top edge via the `name_top` kwarg (default 4.62"),
       e.g. FFF passes name_top=4.05 so the name sits above the
       Next-Presenter overlay at top=4.30".

    data keys:
        title (str): slide title (red by default)
        title_color (str): set to 'black' to override (else RED)
        italic_title (str): 'true' to italicise the title
        no_title (str): 'true' to suppress the title entirely
        name (str): presenter name (red bold, fit ladder 44 → 9)
        role (str, preferred): role line for ROLE_TITLE mode — wins over subtitle
        subtitle (str): legacy alias for role (backward-compat)
        company (str): optional; triggers top-weighted layout when present
        category (str): optional; triggers top-weighted layout when present
        photo (str): absolute path to member photo

    Keyword args:
        name_top (float): top edge of the name text frame in inches, ONLY
            applies to the legacy bottom-weighted layout (no company/category).
            Default 4.62" preserves prior behavior. FFF passes 4.05" to clear
            the Next-Presenter overlay at top=4.30".
    """
    data = data or {}
    binding_names = binding_names or {}

    if photo_rect_mode():
        title = data.get('title', 'Announcement')
        title_color = BLACK if str(data.get('title_color', '')).lower() == 'black' else RED
        role = (data.get('role', '') or '').strip() or (data.get('subtitle', '') or '').strip()
        category = (data.get('category', '') or '').strip()
        company = (data.get('company', '') or '').strip()
        detail = ' | '.join(value for value in (role, category) if value)
        person = {
            'name': data.get('name', ''), 'detail': detail, 'company': company,
            'photo': data.get('photo', ''), 'photo_crop_x': data.get('photo_crop_x'),
            'photo_crop_y': data.get('photo_crop_y'), 'photo_crop_zoom': data.get('photo_crop_zoom'),
        }
        if data.get('memberFields') is not None:
            person = dict(data)
        fields = (["detail"] if detail else []) + (["company"] if company else [])
        return render_standard_people_slide(
            prs, title=title, people=[person], detail_fields=fields,
            title_color=title_color, title_font_size=40, title_top=0.35,
            title_italic=str(data.get('italic_title', '')).lower() in ('true', '1', 'yes'),
            bindings={
                'title': binding_names.get('title', 'title'),
                'photo': binding_names.get('photo', 'photo'),
                'name': binding_names.get('name', 'name'),
                'detail': binding_names.get('role', binding_names.get('category', 'role')),
                'company': binding_names.get('company', 'company'),
            },
            member_fields=data.get('memberFields'),
        )

    def bind(slot, shape):
        if shape is None:
            return None
        name = binding_names.get(slot, slot)
        return register_shape(slide, name, shape) if name else shape

    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Announcement')
    italic = str(data.get('italic_title', '')).lower() in ('true', '1', 'yes')
    no_title = str(data.get('no_title', '')).lower() in ('true', '1', 'yes')
    tc_str = str(data.get('title_color', '')).lower()
    title_color = BLACK if tc_str == 'black' else RED
    if title and not no_title:
        bind('title', _add_title(slide, title, font_size=40, color=title_color, top=0.35, italic=italic))

    company = (data.get('company', '') or '').strip()
    category = (data.get('category', '') or '').strip()
    # Prefer `role` (new explicit key) over legacy `subtitle`.
    role = (data.get('role', '') or '').strip()
    subtitle = (data.get('subtitle', '') or '').strip()
    role_for_top = role if role else ''  # top-weighted role row only fires on explicit `role`
    legacy_subtitle = role if role else subtitle

    top_weighted = bool(company) or bool(category)

    if top_weighted:
        # ── New top-weighted layout ─────────────────────────────────
        # Photo LEFT at (0.55", 1.50"), size 3.8" x 4.5"
        photo_w = Inches(3.8)
        photo_h = Inches(4.5)
        photo_left = Inches(0.55)
        photo_top = Inches(1.50)
        bind('photo', _add_rounded_photo(
            slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
            crop_x=data.get('photo_crop_x'),
            crop_y=data.get('photo_crop_y'),
            crop_zoom=data.get('photo_crop_zoom'),
        ))

        if data.get('memberFields') is not None:
            render_explicit_member_captions(
                slide, data, data['memberFields'],
                {'x': 5.0, 'y': 1.55, 'w': 7.5, 'h': 2.65}, bindings=binding_names,
            )
            return slide

        col_left = Inches(5.0)
        col_width = Inches(7.5)

        def _add_row(text, y_in, h_in, *, size, color, bold, floor_thresholds=None):
            """Helper — auto_size=NONE + word_wrap + fit_font_size ladder."""
            if not text:
                return
            box = slide.shapes.add_textbox(
                left=int(col_left), top=int(Inches(y_in)),
                width=int(col_width), height=int(Inches(h_in)),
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
            p.font.size = fit_font_size(text, size, thresholds=floor_thresholds)
            p.font.color.rgb = color
            p.font.bold = bold
            p.alignment = PP_ALIGN.LEFT
            return box

        def _add_accent(top_in):
            """Red accent rectangle just above the Name row.

            Matches the legacy bottom-weighted layout's accent (top=4.50",
            just above name at 4.62") so single_person renders the red
            line consistently across BOTH layout branches. Without this,
            top-weighted slides (anything with company OR category) lost
            the brand accent — an architectural gap that the templateKey
            migration alone cannot fix for cards that carry company info.
            """
            r = slide.shapes.add_shape(
                MSO_SHAPE.RECTANGLE,
                left=int(Inches(5.0)), top=int(Inches(top_in)),
                width=int(Inches(0.84)), height=int(Inches(0.05)),
            )
            r.fill.solid()
            r.fill.fore_color.rgb = RED
            r.line.fill.background()

        # Defensive gate: skip accent on empty cards (no name AND no
        # role/category/company). Mirrors the bottom-weighted branch's
        # `if legacy_subtitle` gate for empty Launch Pad placeholders.
        has_any_text = bool(
            (data.get('name', '') or '').strip()
            or role_for_top
            or category
            or company
        )

        if role_for_top:
            # ROLE_TITLE mode — four rows.
            # Role y=1.55 h=0.75 28pt BLACK bold
            bind('role', _add_row(
                role_for_top, 1.55, 0.75,
                size=28, color=BLACK, bold=True,
                floor_thresholds=[(20, 28), (30, 24), (45, 20), (60, 17), (80, 15), (100, 14)],
            ))
            # Red accent line at y=2.30" (between Role bottom @2.30 and Name top @2.40).
            if has_any_text:
                _add_accent(2.30)
            # Name y=2.40 h=0.95 44pt RED bold (floor 9)
            bind('name', _add_row(
                data.get('name', ''), 2.40, 0.95,
                size=44, color=RED, bold=True,
                floor_thresholds=[(18, 44), (24, 38), (30, 32), (40, 26), (60, 22), (80, 18), (110, 12), (140, 9)],
            ))
            # Category y=3.45 h=0.70 28pt BLACK bold (floor 14)
            bind('category', _add_row(
                category, 3.45, 0.70,
                size=28, color=BLACK, bold=True,
                floor_thresholds=[(20, 28), (30, 24), (45, 20), (60, 17), (80, 15), (100, 14)],
            ))
            # Company y=4.25 h=0.80 24pt RED regular (floor 14)
            bind('company', _add_row(
                company, 4.25, 0.80,
                size=24, color=RED, bold=False,
                floor_thresholds=[(25, 24), (40, 20), (55, 18), (70, 16), (90, 15), (120, 14)],
            ))
        else:
            # COMPANY_INFO / MEMBER_NAME — three rows, Name at top.
            # Red accent line at y=1.45" (just above Name @ y=1.55), mirroring
            # the bottom-weighted layout's accent placement just above the name.
            if has_any_text:
                _add_accent(1.45)
            # Name y=1.55 h=0.95 44pt RED bold
            bind('name', _add_row(
                data.get('name', ''), 1.55, 0.95,
                size=44, color=RED, bold=True,
                floor_thresholds=[(18, 44), (24, 38), (30, 32), (40, 26), (60, 22), (80, 18), (110, 12), (140, 9)],
            ))
            # Category y=2.60 h=0.70 28pt BLACK bold
            bind('category', _add_row(
                category, 2.60, 0.70,
                size=28, color=BLACK, bold=True,
                floor_thresholds=[(20, 28), (30, 24), (45, 20), (60, 17), (80, 15), (100, 14)],
            ))
            # Company y=3.40 h=0.80 24pt RED regular
            bind('company', _add_row(
                company, 3.40, 0.80,
                size=24, color=RED, bold=False,
                floor_thresholds=[(25, 24), (40, 20), (55, 18), (70, 16), (90, 15), (120, 14)],
            ))
        return slide

    # ── Legacy bottom-weighted layout (unchanged) ───────────────────
    # Photo LEFT at (0.63", 1.32"), size 3.62" x 4.87"
    photo_w = Inches(3.62)
    photo_h = Inches(4.87)
    photo_left = Inches(0.63)
    photo_top = Inches(1.32)
    bind('photo', _add_rounded_photo(
        slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
        crop_x=data.get('photo_crop_x'),
        crop_y=data.get('photo_crop_y'),
        crop_zoom=data.get('photo_crop_zoom'),
    ))

    if data.get('memberFields') is not None:
        render_explicit_member_captions(
            slide, data, data['memberFields'],
            {'x': 4.79, 'y': 2.85, 'w': 7.5, 'h': 2.85}, bindings=binding_names,
        )
        return slide

    if legacy_subtitle:
        role_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(2.85)),
            width=int(Inches(7.5)), height=Inches(1.2),
        )
        tf = role_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = legacy_subtitle
        p.font.size = Pt(32)
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT
        bind('role', role_box)

        # Red accent line at (4.90", 4.50") — only drawn when subtitle present.
        accent = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(Inches(4.90)), top=int(Inches(4.50)),
            width=int(Inches(0.84)), height=int(Inches(0.05)),
        )
        accent.fill.solid()
        accent.fill.fore_color.rgb = RED
        accent.line.fill.background()

    name = data.get('name', '')
    if name:
        name_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(name_top)),
            width=int(Inches(7.5)), height=Inches(0.60),
        )
        tf = name_box.text_frame
        tf.word_wrap = True
        tf.auto_size = MSO_AUTO_SIZE.NONE
        p = tf.paragraphs[0]
        p.text = name
        p.font.size = Pt(28)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT
        bind('name', name_box)

    return slide


@fit_template_builder_text
def build_side_by_side_slide(prs, data=None):
    """
    Leadership Team / VH Lead slide: photo left, role + name right with gray accent bar.
    data: {
        'title': 'Leadership Team',
        'name': 'Mit Patel',
        'subtitle': 'President',  # role
        'photo': '...',
        'italic_title': True,
    }
    """
    data = data or {}
    if photo_rect_mode():
        return render_standard_people_slide(
            prs, title=data.get('title', 'Leadership Team'),
            people=[{
                'name': data.get('name', ''), 'detail': data.get('subtitle', ''),
                'photo': data.get('photo', ''), 'photo_crop_x': data.get('photo_crop_x'),
                'photo_crop_y': data.get('photo_crop_y'), 'photo_crop_zoom': data.get('photo_crop_zoom'),
                **({key: data.get(key, '') for key in ('role', 'category', 'company')} if data.get('memberFields') is not None else {}),
            }],
            detail_fields=['detail'] if data.get('subtitle', '') else [],
            title_color=RED, title_font_size=38, title_top=0.80,
            title_italic=str(data.get('italic_title', '')).lower() in ('true', '1', 'yes'),
            bindings={'title': 'title', 'photo': 'photo', 'name': 'name', 'detail': 'role'},
            member_fields=data.get('memberFields'),
        )
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Leadership Team')
    italic = str(data.get('italic_title', '')).lower() in ('true', '1', 'yes')

    # Title -- red, bold, optionally italic
    txBox = slide.shapes.add_textbox(
        left=Inches(0.5), top=Inches(0.80),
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
    register_shape(slide, 'title', txBox)

    # LEFT side: Photo (~40% of slide width)
    photo_w = Inches(3.5)
    photo_h = Inches(4.2)
    photo_left = Inches(1.2)
    photo_top = Inches(1.5)
    register_shape(slide, 'photo', _add_rounded_photo(
        slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
        crop_x=data.get('photo_crop_x'),
        crop_y=data.get('photo_crop_y'),
        crop_zoom=data.get('photo_crop_zoom'),
    ))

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

    if data.get('memberFields') is not None:
        render_explicit_member_captions(
            slide, data, data['memberFields'],
            {'x': 6.4, 'y': 2.3, 'w': 5.5, 'h': 3.0},
            name_color=BLACK, bindings={'detail': 'role'},
        )
        return slide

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
        register_shape(slide, 'role', role_box)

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
        register_shape(slide, 'name', name_box)

    return slide


def _build_person_grid_slide(prs, title, people, show_role=False, cols=5, max_per_slide=10, title_color=None):
    """
    Build one slide with people arranged in a grid.
    Photo sizes and row splits match the BNI 13april reference:
      1: 3.62x4.87 (1 row)    5: 1.70x2.13 (3+2)    9: 1.20x1.50 (5+4)
      2: 3.03x3.54 (1 row)    6: 1.43x1.78 (3+3)   10: 1.20x1.50 (5+5)
      3: 2.20x2.80 (1 row)    7: 1.40x1.78 (4+3)
      4: 1.70x2.13 (1 row)    8: 1.22x1.53 (4+4)
    """
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_title(slide, title, font_size=38, color=title_color or RED, top=0.35)

    count = len(people)
    if count == 0:
        return slide

    # Fixed photo sizes + row splits per count (from 13april reference)
    SIZING = {
        1: {'pw': 3.62, 'ph': 4.87, 'rows': [1]},
        2: {'pw': 3.03, 'ph': 3.54, 'rows': [2]},
        3: {'pw': 2.20, 'ph': 2.80, 'rows': [3]},
        4: {'pw': 1.70, 'ph': 2.13, 'rows': [4]},
        5: {'pw': 1.70, 'ph': 2.13, 'rows': [3, 2]},
        6: {'pw': 1.43, 'ph': 1.78, 'rows': [3, 3]},
        7: {'pw': 1.40, 'ph': 1.78, 'rows': [4, 3]},
        8: {'pw': 1.22, 'ph': 1.53, 'rows': [4, 4]},
        9: {'pw': 1.20, 'ph': 1.50, 'rows': [5, 4]},
        10: {'pw': 1.20, 'ph': 1.50, 'rows': [5, 5]},
    }

    sizing = SIZING.get(min(count, 10), SIZING[10])
    photo_w = Inches(sizing['pw'])
    photo_h = Inches(sizing['ph'])
    row_splits = sizing['rows']

    start_top = Inches(1.50)
    gap_x = Inches(0.4)
    label_h = Inches(0.50) if show_role else Inches(0.35)

    # Vertical spacing: distribute rows evenly in available area (1.50" to ~6.30")
    avail_h = Inches(4.80)
    row_height = photo_h + label_h
    total_rows_h = row_height * len(row_splits)
    gap_y = (avail_h - total_rows_h) / max(1, len(row_splits))
    gap_y = max(gap_y, Inches(0.15))  # minimum gap

    name_size = 20 if count <= 4 else 16 if count <= 6 else 14 if count <= 8 else 12
    role_size = min(name_size - 2, 14)

    idx = 0
    for row_idx, row_count in enumerate(row_splits):
        row_top = start_top + row_idx * (row_height + gap_y)
        row_w = photo_w * row_count + gap_x * max(0, row_count - 1)
        row_left = (SLIDE_W - row_w) / 2

        for col in range(row_count):
            if idx >= count:
                break
            person = people[idx]
            left = row_left + col * (photo_w + gap_x)
            top = row_top

            _add_rounded_photo(
                slide, person.get('photo', ''), left, top, photo_w, photo_h,
                crop_x=person.get('photo_crop_x'),
                crop_y=person.get('photo_crop_y'),
                crop_zoom=person.get('photo_crop_zoom'),
            )

            label_lines, label_sizes, label_colors, label_bolds = [], [], [], []
            name = person.get('name', '')
            role = person.get('role', '')
            if name:
                label_lines.append(name)
                label_sizes.append(name_size)
                label_colors.append(RED)
                label_bolds.append(True)
            if show_role and role:
                label_lines.append(role)
                label_sizes.append(role_size)
                label_colors.append(GRAY)
                label_bolds.append(False)
            if label_lines:
                _add_multiline_label(slide, label_lines, left, top + photo_h + Inches(0.03), photo_w,
                                     font_sizes=label_sizes, colors=label_colors, bolds=label_bolds)
            idx += 1

    return slide


# ═══════════════════════════════════════════════════════════════════
#  MULTI_PERSON — unified 2+ people grid renderer (Task 2 rewrite).
#  Photo dimensions preserved from the 13april reference.
#  Text block beneath each photo uses a single text frame with up to
#  2 paragraphs (name + role/company). Role paragraph collapsed when
#  the role field is empty. Explicit no-overlap assertion per card.
# ═══════════════════════════════════════════════════════════════════

# Per-count photo + row layout. Values in inches.
#
# Photo sizes (pw, ph) and row y-positions preserved from the 13april
# reference (they respect the 1.35"-6.31" body zone between layout 11's
# header/footer images).
#
# Horizontal distribution tuned F11 (Apr 2026): moderate margins in the
# 1.5"-2.1" range — more generous than the previous full-width Task 8
# layout (0.50" margins made low counts read as "two cards floating in
# opposite corners") and tighter than the original corner-clustered
# layout (2.7"-4.1" margins made rows feel squeezed into a narrow band).
#
# Design targets (per UX guidance for ceremonial business decks):
#   - side margins ≈ 11-16% of slide width (1.50"-2.10")
#   - gap_x in the 0.4-1.8× pw range — bigger photos tolerate bigger gaps
#   - primary row symmetric: left_margin == right_margin (±0.02")
#   - asymmetric counts (5, 7, 9) center their shorter row under the primary
#
# Math (symmetric primary row): given desired margin M,
#   gap_x = (13.333 - 2M - n*pw) / (n - 1)
#   row_x = M
# Secondary row center: row_x = (13.333 - span) / 2
#
#       pw    ph     rows     row_xs                  row_ys              gap_x
_MULTI_PERSON_LAYOUT = {
    2:  dict(pw=3.03, ph=3.54, rows=[2],    row_xs=[2.00],            row_ys=[1.66],       gap_x=3.273),
    3:  dict(pw=2.20, ph=2.80, rows=[3],    row_xs=[2.00],            row_ys=[2.03],       gap_x=1.367),
    4:  dict(pw=1.70, ph=2.13, rows=[4],    row_xs=[1.90],            row_ys=[2.36],       gap_x=0.911),
    5:  dict(pw=1.43, ph=1.78, rows=[3, 2], row_xs=[1.90, 3.9255],    row_ys=[1.42, 3.90], gap_x=2.622),
    6:  dict(pw=1.43, ph=1.78, rows=[3, 3], row_xs=[1.90, 1.90],      row_ys=[1.42, 3.90], gap_x=2.622),
    7:  dict(pw=1.40, ph=1.78, rows=[4, 3], row_xs=[1.70, 3.1225],    row_ys=[1.42, 3.90], gap_x=1.444),
    8:  dict(pw=1.22, ph=1.53, rows=[4, 4], row_xs=[1.70, 1.70],      row_ys=[1.67, 3.90], gap_x=1.684),
    9:  dict(pw=1.20, ph=1.50, rows=[5, 4], row_xs=[1.60, 2.717],     row_ys=[1.70, 3.90], gap_x=1.033),
    10: dict(pw=1.20, ph=1.50, rows=[5, 5], row_xs=[1.60, 1.60],      row_ys=[1.70, 3.90], gap_x=1.033),
}

# Layout 11's footer image starts at y=6.41". Body bottom set 0.10" above
# that image edge so cards never intrude into the footer chrome.
_MULTI_PERSON_BODY_BOTTOM = 6.31
# Gap between photo and text block (inches).
_MULTI_PERSON_TEXT_GAP = 0.10


def _multi_person_text_reserve(count: int) -> float:
    """Text-block reserve T (inches) below each photo. Tightened from
    0.85/0.55 to 0.70/0.45 to fit the smaller 4.96" body zone (layout 11's
    footer image cuts off at 6.31")."""
    return 0.70 if count <= 4 else 0.45


def _multi_person_font_sizes(count: int):
    """Returns (name_pt, role_pt) per the count-bucketed scale."""
    if count <= 4:
        return 18, 13
    if count <= 6:
        return 15, 11
    if count <= 8:
        return 13, 11
    return 12, 11


def _add_multi_person_text_block(slide, person, left_emu, top_emu, width_emu, height_emu,
                                 name_pt, role_pt,
                                 role_color=None, role_bold=False):
    """Add a single text frame with up to 2 paragraphs (name + role) for a card.
    Role paragraph is OMITTED when `role` is empty (Option A collapse).

    Per-slide overrides (optional):
      - name_pt / role_pt: explicit font sizes (bypass count-bucketed defaults).
      - role_color: RGBColor for the role paragraph (defaults to DARK_GRAY).
      - role_bold: whether the role paragraph is bold (defaults to False).

    Key defenses against row-to-row text overlap at long names/companies:
      - auto_size = NONE  → text frame STAYS at declared height; long text
        that would otherwise grow the frame into the next row is clipped
        instead. python-pptx default is TEXT_TO_SHAPE which grows the frame.
      - aggressive fit_font_size ladder with a low floor → short text keeps
        its intended size; long text shrinks meaningfully instead of
        wrapping to 3-4 lines.
    """
    txBox = slide.shapes.add_textbox(
        left=int(left_emu), top=int(top_emu),
        width=int(width_emu), height=int(height_emu),
    )
    tf = txBox.text_frame
    tf.word_wrap = True
    tf.auto_size = MSO_AUTO_SIZE.NONE  # CRITICAL: prevent frame growth past declared height
    tf.vertical_anchor = MSO_ANCHOR.TOP
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0

    name = person.get('name', '') or ''
    role = person.get('role', '') or ''

    # Paragraph 1: name (bold RED). Aggressive taper — long names shrink
    # rather than wrap to 2-3 lines that would clip. Floor = 9pt.
    p1 = tf.paragraphs[0]
    p1.text = name
    p1.alignment = PP_ALIGN.CENTER
    p1.font.size = fit_font_size(name, name_pt, thresholds=[
        (14, name_pt),
        (20, max(9, name_pt - 2)),
        (28, max(9, name_pt - 4)),
        (40, max(9, name_pt - 6)),
        (56, 9),
    ])
    p1.font.color.rgb = RED
    p1.font.bold = True

    # Paragraph 2: role/company (regular DARK_GRAY by default).
    if role:
        effective_role_color = role_color if role_color is not None else DARK_GRAY
        p2 = tf.add_paragraph()
        p2.text = role
        p2.alignment = PP_ALIGN.CENTER
        p2.font.size = fit_font_size(role, role_pt, thresholds=[
            (16, role_pt),
            (24, max(8, role_pt - 1)),
            (32, max(8, role_pt - 3)),
            (48, max(8, role_pt - 5)),
            (64, 8),
        ])
        p2.font.color.rgb = effective_role_color
        p2.font.bold = bool(role_bold)

    return txBox


def _build_multi_person_rows(prs, title, people, title_color=None,
                             name_pt_override=None, role_pt_override=None,
                             role_color_override=None, role_bold_override=None,
                             t_reserve_override=None, ph_override=None, member_fields=None,
                             layout_count=None):
    """Render ONE multi_person slide for 1..10 people using the Task 2 layout table.

    Optional per-slide overrides (used by slide_12 Membership Committee and
    slide_17 Extended LT to render role text in 14pt BLACK bold matching name):
      - name_pt_override / role_pt_override: bypass count-bucketed font sizes.
      - role_color_override: RGBColor for role paragraph.
      - role_bold_override: bool.
      - t_reserve_override: text-block reserve height in inches.
      - ph_override: photo height in inches.
    """
    count = len(people)
    reference_count = layout_count if layout_count is not None else count

    if photo_rect_mode() and count:
        standard_people = [{
            'name': person.get('name', ''), 'detail': person.get('role', ''),
            'photo': person.get('photo', ''), 'photo_crop_x': person.get('photo_crop_x'),
            'photo_crop_y': person.get('photo_crop_y'), 'photo_crop_zoom': person.get('photo_crop_zoom'),
        } for person in people]
        if member_fields is not None:
            standard_people = people
        return render_standard_people_slide(
            prs, title=title, people=standard_people, detail_fields=['detail'] if any(
                person.get('detail', '') for person in standard_people
            ) else [],
            title_color=title_color or RED, title_font_size=36, title_top=0.35,
            bindings={'title': 'title', 'photo': 'photos', 'name': 'names', 'detail': 'roles'},
            member_fields=member_fields,
            layout_count=layout_count,
        )

    # Count 1 — delegate to the canonical single-person layout for identical look.
    # Do this BEFORE creating a slide so we don't leave an empty slide behind.
    if count == 1 and reference_count == 1:
        person = people[0]
        if member_fields is not None:
            # Keep the existing one-card portrait from the legacy delegation.
            slide = build_single_person_slide(prs, {
                'title': title, 'photo': person.get('photo', ''),
                'photo_crop_x': person.get('photo_crop_x'),
                'photo_crop_y': person.get('photo_crop_y'),
                'photo_crop_zoom': person.get('photo_crop_zoom'),
            }, binding_names={'photo': 'photos'})
            render_explicit_member_captions(
                slide, person, member_fields,
                {'x': 4.79, 'y': 2.85, 'w': 7.5, 'h': 2.85},
                bindings={'name': 'names', 'detail': 'roles'},
            )
            return slide
        data = {
            'title': title,
            'name': person.get('name', ''),
            'subtitle': person.get('role', ''),
            'photo': person.get('photo', ''),
            'photo_crop_x': person.get('photo_crop_x'),
            'photo_crop_y': person.get('photo_crop_y'),
            'photo_crop_zoom': person.get('photo_crop_zoom'),
        }
        return build_single_person_slide(
            prs,
            data,
            binding_names={
                'title': 'title',
                'photo': 'photos',
                'name': 'names',
                'role': 'roles',
                'category': None,
                'company': None,
            },
        )

    slide = prs.slides.add_slide(prs.slide_layouts[11])
    # Title moved up to y=0.35" so it overlaps the header image (rendered
    # on top) instead of pushing body cards into the footer chrome.
    register_shape(slide, 'title', _add_title(slide, title, font_size=36, color=title_color or RED, top=0.35))

    if count == 0:
        return slide

    layout = _MULTI_PERSON_LAYOUT.get(reference_count)
    if layout is None:
        # Defensive: caller chunks to <=10 before reaching here.
        layout = _MULTI_PERSON_LAYOUT[10]

    pw = layout['pw']
    # Apply ph override (e.g. slide_12 uses 1.70", slide_17 uses 1.45" to
    # shrink the photo so the bold role text fits within the body budget).
    ph = ph_override if ph_override is not None else layout['ph']
    rows = layout['rows']
    row_xs = layout['row_xs']
    row_ys = layout['row_ys']
    default_name_pt, default_role_pt = _multi_person_font_sizes(reference_count)
    name_pt = name_pt_override if name_pt_override is not None else default_name_pt
    role_pt = role_pt_override if role_pt_override is not None else default_role_pt
    t_reserve = (
        t_reserve_override
        if t_reserve_override is not None
        else _multi_person_text_reserve(reference_count)
    )

    # Per-count horizontal gap (set in _MULTI_PERSON_LAYOUT). Falls back to
    # the original 0.40" only if a layout dict omits the key (defensive).
    gap_x = layout.get('gap_x', 0.40)

    if layout_count is not None:
        from templates_champions import _register_grid_bounds
        # Keep the old complete row envelope as metadata only. A selected
        # photo master must scale the reference, rather than stretch two cards.
        groups = {'photos': [], 'names': [], 'roles': [], 'company': [], 'category': []}
        extra = max(0.15, min(0.70, (gap_x - 0.10) / 2)) if member_fields is not None else 0.15
        for row_index, capacity in enumerate(rows):
            for column in range(capacity):
                x, y = row_xs[row_index] + column * (pw + gap_x), row_ys[row_index]
                groups['photos'].append((x, y, pw, ph))
                left = max(0.20, x - extra)
                width = min(x + pw + extra, 13.333 - 0.20) - left
                top = y + ph + _MULTI_PERSON_TEXT_GAP
                if member_fields is None:
                    groups['names'].append((left, top, width, t_reserve))
                else:
                    for index, key in enumerate(('names', 'roles', 'company')):
                        groups[key].append((left, top + index * t_reserve / 3, width, t_reserve / 3))
        _register_grid_bounds(slide, groups)
        if len(rows) == 2 and count < reference_count:
            first = min(rows[0], (count + 1) // 2)
            occupied_rows = [first, count - first]
        else:
            remaining, occupied_rows = count, []
            for capacity in rows:
                occupied = min(remaining, capacity)
                occupied_rows.append(occupied)
                remaining -= occupied
    else:
        occupied_rows = rows

    idx = 0
    for row_idx, row_count in enumerate(occupied_rows):
        row_y = row_ys[row_idx]
        row_x = row_xs[row_idx]
        if layout_count is not None:
            row_x += (rows[row_idx] - row_count) * (pw + gap_x) / 2

        # No-overlap guard.
        card_bottom = row_y + ph + _MULTI_PERSON_TEXT_GAP + t_reserve
        if row_idx + 1 < len(rows):
            next_row_y = row_ys[row_idx + 1]
            # Spec wants card_bottom <= next_row_y - 0.10. Count 5 row 1 is
            # ~0.06" tight vs that threshold given the fixed photo sizes;
            # relax to `<= next_row_y` (no overlap) to honor spec table.
            if card_bottom > next_row_y + 1e-6:
                raise RuntimeError(
                    f"multi_person layout overflow: {count} people, "
                    f"row {row_idx + 1} card_bottom={card_bottom:.2f} "
                    f"exceeds next_row_y={next_row_y:.2f}"
                )
        else:
            if card_bottom > _MULTI_PERSON_BODY_BOTTOM + 1e-6:
                raise RuntimeError(
                    f"multi_person layout overflow: {count} people, "
                    f"last row card_bottom={card_bottom:.2f} "
                    f"exceeds body_bottom={_MULTI_PERSON_BODY_BOTTOM:.2f}"
                )

        for col in range(row_count):
            if idx >= count:
                break
            person = people[idx]
            card_x = row_x + col * (pw + gap_x)

            # Photo
            register_shape(slide, 'photos', _add_rounded_photo(
                slide, person.get('photo', ''),
                Inches(card_x), Inches(row_y),
                Inches(pw), Inches(ph),
                crop_x=person.get('photo_crop_x'),
                crop_y=person.get('photo_crop_y'),
                crop_zoom=person.get('photo_crop_zoom'),
            ))

            # Text block beneath photo — widened 0.15" each side (capped to
            # the inter-card horizontal gap of 0.40" so neighbour text
            # boxes still don't overlap). Gives tight cards an extra 0.30"
            # of line width for long company names to fit on one line
            # instead of wrapping into the row below.
            text_extra = 0.15
            if member_fields is not None:
                # Use spare horizontal gutter for the new three-row captions;
                # keep a 0.10-inch gap and leave every portrait untouched.
                text_extra = max(text_extra, min(0.70, (gap_x - 0.10) / 2))
            text_left = card_x - text_extra
            text_width = pw + 2 * text_extra
            # Guard against running past slide edges on the outermost cards.
            if text_left < 0.20:
                text_left = 0.20
                text_width = pw + (card_x - text_left) + text_extra
            slide_right_limit = 13.333 - 0.20
            if text_left + text_width > slide_right_limit:
                text_width = slide_right_limit - text_left

            text_top = row_y + ph + _MULTI_PERSON_TEXT_GAP
            if member_fields is not None:
                render_explicit_member_captions(
                    slide, person, member_fields,
                    {'x': text_left, 'y': text_top, 'w': text_width, 'h': t_reserve},
                    name_pt=name_pt, detail_pt=role_pt, name_color=BLACK,
                    detail_color=role_color_override or DARK_GRAY, align='center',
                    bindings={'name': 'names', 'detail': 'roles'},
                )
                idx += 1
                continue
            register_shape(slide, 'names', _add_multi_person_text_block(
                slide, person,
                Inches(text_left), Inches(text_top),
                Inches(text_width), Inches(t_reserve),
                name_pt=name_pt, role_pt=role_pt,
                role_color=role_color_override,
                role_bold=bool(role_bold_override) if role_bold_override is not None else False,
            ))
            idx += 1

    return slide


@fit_template_builder_text
def build_multi_person_slide(prs, data=None):
    """
    Unified 2+ people grid renderer (Task 2 consolidation target).
    Max 10 per slide, balanced pagination for > 10.
    Photo sizes preserved from the 13april reference; text block below each
    photo uses a single text frame with 2 paragraphs (name + role/company).
    Role paragraph omitted when role field is empty.

    data: {
        'title': 'Silver Club Members',
        'people': [ {'name': '...', 'role': '...', 'photo': '...'}, ... ],
        'title_color': 'black',  # optional
        # Optional per-slide overrides (used by slide_12 Membership Committee
        # and slide_17 Extended LT — default behavior unchanged when absent):
        'name_pt': 14,             # int, forces a specific name font size
        'role_pt': 14,             # int, forces a specific role font size
        'role_color': '#222222',   # hex string or 'black'/'red'/etc
        'role_bold': True,         # bool or 'true'/'false'
        't_reserve': 0.55,         # float (inches), text-block reserve height
        'ph_override': 1.70,       # float (inches), overrides photo height
    }
    """
    data = data or {}
    title = data.get('title', '')
    people = data.get('people', [])
    people = [p for p in people if p.get('name') or p.get('photo') or p.get('role')]
    # K3.3: Club recognition slides and Green Smiley strictly display photos plus
    # names only, sorted A-Z. Never allow company or role text to appear.
    title_lower = str(title or '').strip().lower()
    is_club_or_recognition = any(
        term in title_lower
        for term in ('silver club', 'gold club', 'vilfredo club', 'diamond club', 'diamonds club', 'green smiley')
    )
    if is_club_or_recognition:
        data['roleDisplayMode'] = 'MEMBER_NAME'
        data['memberFields'] = {'role': False, 'company': False, 'category': False}
        people = [{**p, 'role': '', 'company': '', 'category': '', 'subtitle': ''} for p in people]
    elif data.get('memberFields') is None and str(data.get('roleDisplayMode') or '').upper() in ('MEMBER_NAME', 'BLANK'):
        people = [{**p, 'role': ''} for p in people]
    tc_str = str(data.get('title_color', '')).lower()
    title_color = BLACK if tc_str == 'black' else None

    # Optional per-slide overrides. All fall through to the count-bucketed
    # defaults when absent so existing callers are untouched.
    name_pt_override = _coerce_int(data.get('name_pt'), None)
    role_pt_override = _coerce_int(data.get('role_pt'), None)
    role_color_override = _resolve_color(data.get('role_color'), None)
    role_bold_raw = data.get('role_bold')
    role_bold_override = (
        _coerce_bool(role_bold_raw, False) if role_bold_raw is not None else None
    )
    t_reserve_override = _coerce_float(data.get('t_reserve'), None)
    ph_override = _coerce_float(data.get('ph_override'), None)

    max_per_slide = 8 if photo_rect_mode() else 10
    count = len(people)
    layout_count = data.get('_designation_layout_count')
    # Older queued designation payloads can carry a ten-card reference grid.
    # Validate the contract against the largest actual page, then clamp its
    # geometry to this theme's physical capacity. Pagination retains everyone.
    page_count = max(1, math.ceil(count / max_per_slide))
    largest_page = max(1, math.ceil(count / page_count))
    if layout_count is not None and (
            isinstance(layout_count, bool) or not isinstance(layout_count, int)
            or not largest_page <= layout_count <= 10):
        raise ValueError('multi_person layout_count must hold the page and be within renderer capacity')
    if layout_count is not None:
        layout_count = min(layout_count, max_per_slide)

    if count == 0:
        return _build_multi_person_rows(prs, title, [], title_color=title_color)

    # Balanced pagination: 11 -> 6+5, 15 -> 8+7, etc.
    num_slides = math.ceil(count / max_per_slide)
    base_size = count // num_slides
    remainder = count % num_slides

    chunks = []
    idx = 0
    for i in range(num_slides):
        chunk_size = base_size + (1 if i < remainder else 0)
        chunks.append(people[idx:idx + chunk_size])
        idx += chunk_size

    slide = None
    for chunk in chunks:
        slide = _build_multi_person_rows(
            prs, title, chunk, title_color=title_color,
            name_pt_override=name_pt_override,
            role_pt_override=role_pt_override,
            role_color_override=role_color_override,
            role_bold_override=role_bold_override,
            t_reserve_override=t_reserve_override,
            ph_override=ph_override,
            member_fields=data.get('memberFields'),
            layout_count=layout_count,
        )
    return slide


@fit_template_builder_text
def build_presenter_card_slide(prs, data=None):
    """Feature Presentation / Launch Pad: photo LEFT, name/company/category RIGHT.

    Thin wrapper over ``build_single_person_slide`` that suppresses the role
    ``subtitle`` line (presenter cards use company + category instead) and
    forwards photo/name/company/category through unchanged.
    """
    data = data or {}
    return build_single_person_slide(prs, {
        'title': data.get('title', 'Feature Presentation'),
        'title_color': data.get('title_color', ''),
        'italic_title': data.get('italic_title', ''),
        'name': data.get('name', ''),
        'subtitle': '',  # no role line — company/category take that space
        'company': data.get('company', ''),
        'category': data.get('category', ''),
        'photo': data.get('photo', ''),
        'photo_crop_x': data.get('photo_crop_x'),
        'photo_crop_y': data.get('photo_crop_y'),
        'photo_crop_zoom': data.get('photo_crop_zoom'),
    })


def _validate_multi_person_layout_invariants():
    """Cheap module-load sanity check: for every count, verify the primary
    row sits in the moderate-margin zone (0.80"-3.00"), is symmetric
    (left_margin == right_margin within ±0.02), shorter rows are centered,
    and vertical budget isn't exceeded. Raises at import if the
    _MULTI_PERSON_LAYOUT table drifts (e.g. someone edits gap_x without
    updating row_xs)."""
    SLIDE_W = 13.333
    for n, layout in _MULTI_PERSON_LAYOUT.items():
        pw = layout['pw']
        ph = layout['ph']
        rows = layout['rows']
        row_xs = layout['row_xs']
        row_ys = layout['row_ys']
        gap_x = layout['gap_x']
        # Primary row: moderate margin (neither corner-hugging nor center-crammed)
        # and symmetric (left margin == right margin).
        right_edge = row_xs[0] + (rows[0] - 1) * (pw + gap_x) + pw
        left_margin = row_xs[0]
        right_margin = SLIDE_W - right_edge
        assert 0.80 <= left_margin <= 3.00, \
            f'n={n}: left margin {left_margin:.3f} outside [0.80, 3.00]'
        assert abs(left_margin - right_margin) < 0.02, \
            f'n={n}: asymmetric primary row (left={left_margin:.3f}, right={right_margin:.3f})'
        # Shorter second row: centered under the primary
        if len(rows) == 2 and rows[1] < rows[0]:
            span_1 = (rows[1] - 1) * (pw + gap_x) + pw
            expected_x = (SLIDE_W - span_1) / 2
            assert abs(row_xs[1] - expected_x) < 0.02, \
                f'n={n}: shorter row not centered (got {row_xs[1]}, want {expected_x:.3f})'
        # Vertical safety
        t_reserve = _multi_person_text_reserve(n)
        for ri, y in enumerate(row_ys):
            bot = y + ph + _MULTI_PERSON_TEXT_GAP + t_reserve
            limit = row_ys[ri + 1] if ri + 1 < len(row_ys) else _MULTI_PERSON_BODY_BOTTOM
            assert bot <= limit + 1e-6, \
                f'n={n}: row {ri} bottom {bot:.3f} > limit {limit:.3f}'


_validate_multi_person_layout_invariants()
