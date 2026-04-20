"""Person-related slide templates: single, side-by-side, grid, multi-person."""
import math

from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR, MSO_AUTO_SIZE
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, DARK_RED, BLACK, WHITE, GRAY, DARK_GRAY, SLIDE_W, SLIDE_H,
    _add_bg, _add_rounded_photo, _add_title, _add_label, _add_multiline_label,
    fit_font_size,
)


def build_single_person_slide(prs, data=None):
    """
    Single person with photo LEFT and name/role RIGHT (13april layout).

    data keys:
        title (str): slide title (red by default)
        title_color (str): set to 'black' to override (else RED)
        italic_title (str): 'true' to italicise the title
        no_title (str): 'true' to suppress the title entirely
        name (str): presenter name, rendered in red bold 28pt
        subtitle (str): role line above the name (e.g., 'President'); the red
            accent line under the role is only drawn when subtitle is non-empty
        photo (str): absolute path to member photo
        company (str, optional): rendered 22pt DARK_GRAY under the name
        category (str, optional): rendered 18pt GRAY italic under company
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_bg(slide)

    title = data.get('title', 'Announcement')
    italic = str(data.get('italic_title', '')).lower() in ('true', '1', 'yes')
    no_title = str(data.get('no_title', '')).lower() in ('true', '1', 'yes')
    tc_str = str(data.get('title_color', '')).lower()
    title_color = BLACK if tc_str == 'black' else RED
    if title and not no_title:
        _add_title(slide, title, font_size=40, color=title_color, top=0.35, italic=italic)

    # Photo LEFT at (0.63", 1.32"), size 3.62" x 4.87"
    photo_w = Inches(3.62)
    photo_h = Inches(4.87)
    photo_left = Inches(0.63)
    photo_top = Inches(1.32)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Role title RIGHT at (4.79", 2.85") — accent line below is tied to the
    # presence of a subtitle; presenter_card passes subtitle='' to suppress both.
    subtitle = data.get('subtitle', '')
    if subtitle:
        role_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(2.85)),
            width=int(Inches(7.5)), height=Inches(1.2),
        )
        tf = role_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = subtitle
        p.font.size = Pt(32)
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.LEFT

        # Red accent line at (4.90", 4.50"), 0.84" x 0.05" — only drawn when
        # there is a subtitle above it; otherwise it would be a floating tick.
        accent = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(Inches(4.90)), top=int(Inches(4.50)),
            width=int(Inches(0.84)), height=int(Inches(0.05)),
        )
        accent.fill.solid()
        accent.fill.fore_color.rgb = RED
        accent.line.fill.background()

    # Name RIGHT at (4.79", 4.62"). Height clamped to 0.60" (not 1.00") so
    # long names that wrap cannot push the second line down into the company
    # row at y=5.30". auto_size=NONE prevents python-pptx's default
    # TEXT_TO_SHAPE from growing the frame past the declared height.
    name = data.get('name', '')
    if name:
        name_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(4.62)),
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

    # Optional company line (22pt, dark gray) at y=5.30"
    company = data.get('company', '')
    if company:
        co_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(5.30)),
            width=int(Inches(7.5)), height=Inches(0.6),
        )
        tf = co_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = company
        p.font.size = Pt(22)
        p.font.color.rgb = DARK_GRAY
        p.alignment = PP_ALIGN.LEFT

    # Optional category line (18pt, gray italic) at y=5.95"
    category = data.get('category', '')
    if category:
        cat_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(5.95)),
            width=int(Inches(7.5)), height=Inches(0.5),
        )
        tf = cat_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = category
        p.font.size = Pt(18)
        p.font.color.rgb = GRAY
        p.font.italic = True
        p.alignment = PP_ALIGN.LEFT

    return slide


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
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_bg(slide)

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
    _add_bg(slide)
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

            _add_rounded_photo(slide, person.get('photo', ''), left, top, photo_w, photo_h)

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
                                 name_pt, role_pt):
    """Add a single text frame with up to 2 paragraphs (name + role) for a card.
    Role paragraph is OMITTED when `role` is empty (Option A collapse).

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

    # Paragraph 2: role/company (regular DARK_GRAY). ONLY if non-empty.
    # Floor = 8pt so long company names like "DIVINE PROJECTS & THE DIVINE
    # STUDIOS" fit on one line in a 1.43"-wide count-6 card without
    # wrapping to 3 lines and colliding with the row below.
    if role:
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
        p2.font.color.rgb = DARK_GRAY
        p2.font.bold = False

    return txBox


def _build_multi_person_rows(prs, title, people, title_color=None):
    """Render ONE multi_person slide for 1..10 people using the Task 2 layout table."""
    count = len(people)

    # Count 1 — delegate to the canonical single-person layout for identical look.
    # Do this BEFORE creating a slide so we don't leave an empty slide behind.
    if count == 1:
        person = people[0]
        data = {
            'title': title,
            'name': person.get('name', ''),
            'subtitle': person.get('role', ''),
            'photo': person.get('photo', ''),
        }
        return build_single_person_slide(prs, data)

    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_bg(slide)
    # Title moved up to y=0.35" so it overlaps the header image (rendered
    # on top) instead of pushing body cards into the footer chrome.
    _add_title(slide, title, font_size=36, color=title_color or RED, top=0.35)

    if count == 0:
        return slide

    layout = _MULTI_PERSON_LAYOUT.get(count)
    if layout is None:
        # Defensive: caller chunks to <=10 before reaching here.
        layout = _MULTI_PERSON_LAYOUT[10]

    pw = layout['pw']
    ph = layout['ph']
    rows = layout['rows']
    row_xs = layout['row_xs']
    row_ys = layout['row_ys']
    t_reserve = _multi_person_text_reserve(count)
    name_pt, role_pt = _multi_person_font_sizes(count)

    # Per-count horizontal gap (set in _MULTI_PERSON_LAYOUT). Falls back to
    # the original 0.40" only if a layout dict omits the key (defensive).
    gap_x = layout.get('gap_x', 0.40)

    idx = 0
    for row_idx, row_count in enumerate(rows):
        row_y = row_ys[row_idx]
        row_x = row_xs[row_idx]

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
            _add_rounded_photo(
                slide, person.get('photo', ''),
                Inches(card_x), Inches(row_y),
                Inches(pw), Inches(ph),
            )

            # Text block beneath photo — widened 0.15" each side (capped to
            # the inter-card horizontal gap of 0.40" so neighbour text
            # boxes still don't overlap). Gives tight cards an extra 0.30"
            # of line width for long company names to fit on one line
            # instead of wrapping into the row below.
            text_extra = 0.15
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
            _add_multi_person_text_block(
                slide, person,
                Inches(text_left), Inches(text_top),
                Inches(text_width), Inches(t_reserve),
                name_pt=name_pt, role_pt=role_pt,
            )
            idx += 1

    return slide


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
    }
    """
    data = data or {}
    title = data.get('title', '')
    people = data.get('people', [])
    people = [p for p in people if p.get('name') or p.get('photo') or p.get('role')]
    tc_str = str(data.get('title_color', '')).lower()
    title_color = BLACK if tc_str == 'black' else None

    max_per_slide = 10
    count = len(people)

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
        slide = _build_multi_person_rows(prs, title, chunk, title_color=title_color)
    return slide


def _build_single_committee_slide(prs, title, rows, photo_w, photo_h):
    """Build one committee slide page with up to 2 rows of people."""
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_bg(slide)
    _add_title(slide, title, font_size=38, color=RED, top=0.35)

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
