"""Person-related slide templates: single, side-by-side, grid, multi-person."""
import math

from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, DARK_RED, BLACK, WHITE, GRAY, DARK_GRAY, SLIDE_W, SLIDE_H,
    _add_bg, _add_rounded_photo, _add_title, _add_label, _add_multiline_label,
    fit_font_size,
)


def build_single_person_slide(prs, data=None):
    """
    Single person with photo LEFT and name/role RIGHT (13april layout).
    data: { 'title': 'President Announcement', 'name': 'Mit Patel', 'subtitle': 'President', 'photo': '...' }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_bg(slide)

    title = data.get('title', 'Announcement')
    italic = str(data.get('italic_title', '')).lower() in ('true', '1', 'yes')
    no_title = str(data.get('no_title', '')).lower() in ('true', '1', 'yes')
    if title and not no_title:
        _add_title(slide, title, font_size=40, color=RED, top=0.80, italic=italic)

    # Photo LEFT at (0.63", 1.32"), size 3.62" x 4.87"
    photo_w = Inches(3.62)
    photo_h = Inches(4.87)
    photo_left = Inches(0.63)
    photo_top = Inches(1.32)
    _add_rounded_photo(slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h)

    # Role title RIGHT at (4.79", 2.85")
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

    # Red accent line at (4.90", 4.50"), 0.84" x 0.05"
    from pptx.dml.color import RGBColor
    accent = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        left=int(Inches(4.90)), top=int(Inches(4.50)),
        width=int(Inches(0.84)), height=int(Inches(0.05)),
    )
    accent.fill.solid()
    accent.fill.fore_color.rgb = RED
    accent.line.fill.background()

    # Name RIGHT at (4.79", 4.62")
    name = data.get('name', '')
    if name:
        name_box = slide.shapes.add_textbox(
            left=int(Inches(4.79)), top=int(Inches(4.62)),
            width=int(Inches(7.5)), height=Inches(1.0),
        )
        tf = name_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = name
        p.font.size = Pt(28)
        p.font.color.rgb = RED
        p.font.bold = True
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
    Photos and text auto-scale based on count.
    """
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_bg(slide)
    _add_title(slide, title, font_size=38, color=title_color or RED, top=0.80)

    count = len(people)
    if count == 0:
        return slide

    num_rows = max(1, -(-count // cols))  # ceil division

    # Available area: below title to before footer
    avail_h = Inches(4.8)   # vertical space for content
    avail_w = SLIDE_W - Inches(0.8)  # horizontal space
    start_top = Inches(1.40)  # gap below title
    label_h = Inches(0.45) if show_role else Inches(0.3)

    # Calculate photo size
    gap_x = Inches(0.4)   # horizontal gap
    gap_y = Inches(0.4)   # vertical gap
    max_photo_w = (avail_w - gap_x * (cols - 1)) / cols
    max_photo_h = (avail_h - (label_h + gap_y) * num_rows) / num_rows
    # Cap to ~2.5 x 3
    photo_w = min(max_photo_w, Inches(2.5))
    photo_h = min(max_photo_h, Inches(3.0))
    # Ensure minimum readable size
    photo_w = max(photo_w, Inches(1.2))
    photo_h = max(photo_h, Inches(1.4))

    # Name: Red, bold, scale down for large grids
    name_size = 20 if count <= 5 else 16 if count <= 8 else 14
    role_size = min(name_size - 2, 16)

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
    Max 10 per slide, dynamic cols. Auto-splits into multiple slides if > 10.
    Balanced distribution: 11 -> 6+5, 15 -> 8+7, etc.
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
    show_role = any(p.get('role') for p in people)
    tc_str = data.get('title_color', '')
    title_color = BLACK if tc_str == 'black' else None

    max_per_slide = 10
    count = len(people)

    if count == 0:
        return _build_person_grid_slide(prs, title, [], show_role=False, cols=4, max_per_slide=10, title_color=title_color)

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
        # Dynamic cols: 5 if chunk > 8 else 4
        cols = 5 if len(chunk) > 8 else 4
        slide = _build_person_grid_slide(prs, title, chunk, show_role=show_role, cols=cols, max_per_slide=10, title_color=title_color)
    return slide


def build_three_person_slide(prs, data=None):
    """People grid -- originally 3-person, now supports up to 10 per slide."""
    data = data or {}
    title = data.get('title', 'Chapter Partners')
    people = data.get('people', [])
    show_role = any(p.get('role') for p in people)
    return _build_person_slides(prs, title, people, show_role=show_role)


def build_four_person_slide(prs, data=None):
    """People grid -- originally 4-person, now supports up to 10 per slide."""
    data = data or {}
    title = data.get('title', 'Visitor Gifting Partners')
    people = data.get('people', [])
    show_role = any(p.get('role') for p in people)
    return _build_person_slides(prs, title, people, show_role=show_role)


def _build_single_committee_slide(prs, title, rows, photo_w, photo_h):
    """Build one committee slide page with up to 2 rows of people."""
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    _add_bg(slide)
    _add_title(slide, title, font_size=38, color=RED, top=0.80)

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
    Membership Committee -- max 6 per slide (3 per row, 2 rows), with roles.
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

    # Max 6 per slide, 3 per row
    return _build_person_slides(prs, title, all_people, show_role=True, cols=3, max_per_slide=6)


def build_grid_slide(prs, data=None):
    """
    Grid of people -- uses generic person grid.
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
    tc_str = data.get('title_color', '')
    title_color = BLACK if tc_str == 'black' else None
    return _build_person_slides(prs, title, people, show_role=show_role, cols=4, max_per_slide=8, title_color=title_color)
