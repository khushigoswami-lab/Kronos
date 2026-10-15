"""Champions of the Month auto-switching slide template (R11 M35).

Replaces the legacy STATIC `champion` template (chevron banner + single
member) with a DESIGNATION-driven auto-switch:

  - 0 members → empty placeholder ("No champions assigned this month")
  - 1 member  → sponsor_card geometry (photo LEFT, role/company + name RIGHT)
  - 2 members → 2 cols x 1 row grid
  - 3 members → 3 cols x 1 row grid
  - 4 members → 4 cols x 1 row grid
  - 5-8 members → 3+2, 3+3, 4+3, 4+4 (partial row centred)

R5: the arrangement is the standard 1-8 member-card pattern (hero, 2, 3, 4,
3+2, 3+3, 4+3, 4+4). In BASE_LAYOUT rect mode (``photo_rect_mode()``) the
cards come from the shared P1.1 grid engine
(``reference_card_geometry(style="lt20")``) with measured-fit captions; every
other build keeps the circle style with the same arrangement.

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
        category (str): optional member category, shown on multi-card pages
        photo (str): absolute path to photo file (may be empty)
        photo_crop_x / photo_crop_y / photo_crop_zoom: optional
"""
import re

from pptx.util import Inches, Pt
from pptx.enum.text import PP_ALIGN, MSO_AUTO_SIZE, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, BLACK, GRAY,
    SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_TOP, SLIDE_W,
    _add_rounded_photo, _add_title,
    fit_font_size, photo_rect_mode, title_case,
)
from reference_member_cards import lt20_grid_shape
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

# Grid geometry must stay inside the theme's baked header/footer chrome.
# Keep it derived from the theme safe zone, rather than allowing a lower row
# to drift behind the footer when cards gain a caption field.
_EMU_PER_INCH = 914400.0
_GRID_ORIGIN_LEFT = float(SAFE_LEFT) / _EMU_PER_INCH
_GRID_ORIGIN_TOP = float(SAFE_TOP) / _EMU_PER_INCH
_GRID_W = float(SAFE_RIGHT - SAFE_LEFT) / _EMU_PER_INCH
_GRID_H = float(SAFE_BOTTOM - SAFE_TOP) / _EMU_PER_INCH
_GRID_CARD_GAP_X = 0.32
_GRID_ROW_GAP = 0.10
_GRID_TEXT_GAP = 0.04
_GRID_NAME_RESERVE = 0.34
_GRID_DETAIL_RESERVE = 0.54

# Largest circle diameter; the circle grid otherwise fills its card cell.
_CIRCLE_MAX_PHOTO = 3.0
_CIRCLE_ROW_GAP = 0.10

# Body of the LT20 member-card master (data-driven slot, see PACKET-P11 P5): the
# rect-mode cards use the same area so a champions page matches a member page.
_RECT_BODY = {"x": 0.66665, "y": 2.15, "w": 10.9, "h": 4.15}

CHAMPIONS_MAX_PER_PAGE = 8


def champion_page_layout_counts(slides_config):
    """Share a grid only across one origin's same category/month heading.

    The page planner already supplies balanced pages and an identical title
    for every page of a category. Overflow origins retain their base identity;
    another category, month, or champion slide keeps its own layout count.
    """
    groups = {}
    group_pages = {}
    page_groups = {}
    for index, config in enumerate(slides_config):
        if not isinstance(config, dict) or config.get('template') != 'champions_auto':
            continue
        data = config.get('data')
        if not isinstance(data, dict):
            continue
        members = data.get('members') or []
        title = data.get('title') or ''
        # Leave invalid pages to the dispatcher's existing omission boundary;
        # they must not enlarge or prevent another valid page's grid.
        if (not isinstance(members, (list, tuple))
                or len(members) > CHAMPIONS_MAX_PER_PAGE or not isinstance(title, str)):
            continue
        origin = config.get('_origin_id')
        base_origin = re.sub(r'__\d+$', '', origin) if isinstance(origin, str) else None
        key = (base_origin, title.strip())
        page_groups[index] = key
        contract = data.get('_designation_layout_count')
        layout_count = (contract if isinstance(contract, int) and not isinstance(contract, bool)
                        and len(members) <= contract <= CHAMPIONS_MAX_PER_PAGE else len(members))
        groups[key] = max(groups.get(key, 0), layout_count)
        group_pages[key] = group_pages.get(key, 0) + 1
    return {index: groups[key] for index, key in page_groups.items() if group_pages[key] > 1}


def _register_grid_bounds(slide, groups):
    """Keep the full grid envelope when a selected master transforms a prefix.

    Bounds are binding metadata only: no empty pictures or extra PPTX shapes.
    """
    for name, boxes in groups.items():
        emu = [tuple(Inches(value) for value in box) for box in boxes]
        if not emu:
            continue
        left, top = min(b[0] for b in emu), min(b[1] for b in emu)
        width = max(b[0] + b[2] for b in emu) - left
        height = max(b[1] + b[3] for b in emu) - top
        register_shapes(slide, name, (), source_bounds=(left, top, width, height))


def _compose_subtitle(member):
    """Combine role and company for the one-member sponsor-card layout."""
    role = (member.get('role') or '').strip()
    company = title_case((member.get('company') or '').strip())
    if role and company:
        return f"{role} · {company}"
    return role or company


def _compose_grid_details(member):
    """Keep company/category facts visible while preserving legacy role data."""
    company = title_case((member.get('company') or '').strip())
    category = (member.get('category') or '').strip()
    role = (member.get('role') or '').strip()
    if not category:
        return _compose_subtitle(member)
    if role and category.casefold() != role.casefold():
        category = f"{category} · {role}"
    if company and category:
        return f"{company}\n{category}"
    return company or category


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


def _circle_geometry(count):
    """Card rectangles for 2-8 members in the standard row pattern (circle style).

    Returns ``([(card_left, photo_left, photo_top, photo_size), ...], card_w)``.
    Rows follow ``lt20_grid_shape`` (3+2, 3+3, 4+3, 4+4 with a centred partial
    row); the block is centred vertically in the theme safe zone.
    """
    columns, row_counts = lt20_grid_shape(count)
    rows = len(row_counts)
    card_w = (_GRID_W - _GRID_CARD_GAP_X * (columns + 1)) / columns
    caption_h = _GRID_TEXT_GAP + _GRID_NAME_RESERVE + _GRID_DETAIL_RESERVE
    row_gap = _CIRCLE_ROW_GAP if rows > 1 else 0.0
    row_avail = (_GRID_H - row_gap * (rows - 1)) / rows
    photo = min(card_w, row_avail - caption_h, _CIRCLE_MAX_PHOTO)
    if photo <= 0:
        raise ValueError("champions_auto card geometry exceeds the theme safe zone")
    row_h = photo + caption_h
    block_h = rows * row_h + row_gap * (rows - 1)
    top = _GRID_ORIGIN_TOP + (_GRID_H - block_h) / 2.0
    cards = []
    for row_idx, row_count in enumerate(row_counts):
        row_w = row_count * card_w + (row_count - 1) * _GRID_CARD_GAP_X
        row_left = _GRID_ORIGIN_LEFT + (_GRID_W - row_w) / 2.0
        row_top = top + row_idx * (row_h + row_gap)
        for col in range(row_count):
            card_left = row_left + col * (card_w + _GRID_CARD_GAP_X)
            cards.append((card_left, card_left + (card_w - photo) / 2.0, row_top, photo))
    return cards, card_w


def _centred_grid_slots(layout_count, member_count, slot_step):
    """Map page members to a shared grid while centring each occupied row.

    ``layout_count`` fixes photo dimensions, row Y positions, and the full-grid
    envelope used by linked master transforms. A shorter two-row page uses
    both of its existing rows as evenly as their capacities permit; each
    occupied row is offset within its existing cells instead of inheriting the
    left-most empty-grid prefix. Thus a four-person continuation of a 3+2
    grid is 2+2, rather than 3+1.
    """
    _, row_capacities = lt20_grid_shape(layout_count)
    total_capacity = sum(row_capacities)
    if member_count > total_capacity:
        raise ValueError("champions_auto layout grid cannot hold the page")

    # A category continuation must retain the reference grid's two Y anchors.
    # Spread incomplete pages across those anchors before positioning cards so
    # a four-person page in a 3+2 grid has the approved 2+2 occupancy.
    if len(row_capacities) == 2 and member_count < total_capacity:
        first_row = min(row_capacities[0], (member_count + 1) // 2)
        row_occupancies = [first_row, member_count - first_row]
    else:
        remaining = member_count
        row_occupancies = []
        for capacity in row_capacities:
            occupied = min(remaining, capacity)
            row_occupancies.append(occupied)
            remaining -= occupied

    first_slot = 0
    slots = []
    for capacity, occupied in zip(row_capacities, row_occupancies):
        if occupied:
            offset = (capacity - occupied) * slot_step / 2.0
            slots.extend((first_slot + column, offset) for column in range(occupied))
        first_slot += capacity
    return slots


def _build_grid(slide, members, *, layout_count=None):
    """Render 2-8 members (circle style) in the standard row pattern."""
    grid_count = layout_count if layout_count is not None else len(members)
    cards, card_w = _circle_geometry(grid_count)
    if layout_count is not None:
        _register_grid_bounds(slide, {
            'photos': [(photo_left, photo_top, size, size) for _, photo_left, photo_top, size in cards],
            'names': [(left, top + size + _GRID_TEXT_GAP, card_w, _GRID_NAME_RESERVE)
                      for left, _, top, size in cards],
            'subtitles': [(left, top + size + _GRID_TEXT_GAP + _GRID_NAME_RESERVE,
                           card_w, _GRID_DETAIL_RESERVE) for left, _, top, size in cards],
        })

    slots = _centred_grid_slots(grid_count, len(members), card_w + _GRID_CARD_GAP_X)
    for (card_index, x_offset), member in zip(slots, members):
        card_left, photo_left, photo_top, photo_size = cards[card_index]
        card_left += x_offset
        photo_left += x_offset
        register_shape(slide, "photos", _add_rounded_photo(
            slide, member.get('photo', '') or '',
            Inches(photo_left), Inches(photo_top),
            Inches(photo_size), Inches(photo_size),
            crop_x=member.get('photo_crop_x'),
            crop_y=member.get('photo_crop_y'),
            crop_zoom=member.get('photo_crop_zoom'),
        ))

        # Each card has a name and a bounded two-line detail field. On PALMS
        # pages that field contains company and category; designation pages
        # keep their legacy role/company content in the same source binding.
        name = (member.get('name') or '').strip()
        if name:
            register_shape(slide, "names", _add_text(
                slide, name,
                left=card_left,
                top=photo_top + photo_size + _GRID_TEXT_GAP,
                width=card_w,
                height=_GRID_NAME_RESERVE,
                size=18, color=RED, bold=True,
                align=PP_ALIGN.CENTER,
                floor_thresholds=[(18, 18), (30, 16), (44, 14), (64, 12)],
            ))

        details = _compose_grid_details(member)
        if details:
            register_shape(slide, "subtitles", _add_text(
                slide, details,
                left=card_left,
                top=photo_top + photo_size + _GRID_TEXT_GAP + _GRID_NAME_RESERVE,
                width=card_w,
                height=_GRID_DETAIL_RESERVE,
                size=12, color=BLACK, bold=False,
                align=PP_ALIGN.CENTER,
                floor_thresholds=[(34, 12), (52, 11), (70, 10), (96, 9)],
            ))


def _rect_people(members):
    """Normalise members for the shared card engine: company / category details."""
    people = []
    for member in members:
        company = title_case((member.get('company') or '').strip())
        category = (member.get('category') or '').strip()
        role = (member.get('role') or '').strip()
        if category and role and category.casefold() != role.casefold():
            category = f"{category} · {role}"
        elif role and not category:
            # Designation fallback: keep the role beside the company.
            company = f"{role} · {company}" if company else role
        people.append({**member, 'name': (member.get('name') or '').strip(),
                       'company': company, 'category': category})
    return people


def _build_rect_cards(slide, members, *, layout_count=None):
    """BASE_LAYOUT rect mode: hero for 1, otherwise the P1.1 grid engine (2-8 cards)."""
    from linked_layout import (
        _LT20_DETAIL_PT, _LT20_HERO_NAME_COLOR, _LT20_NAME_PT, _card_textbox,
        _caption_measure_family, _lt20_caption_plan, _lt20_caption_size, _lt20_caption_sizes, _lt20_caption_style,
    )
    from reference_member_cards import LT20_COLUMN_GAP, lt20_card_width, reference_card_geometry
    from pptx.dml.color import RGBColor

    people = _rect_people(members)
    count = layout_count if layout_count is not None else len(people)
    # The one-member hero is unchanged. Multi-card Option-A grids reserve
    # category/role then company even when either value is empty.
    fields = ([f for f in ('company', 'category') if any(p[f] for p in people)]
              if count == 1 else ['category', 'company'])
    kwargs = {}
    caption_sizes = None
    if count > 1:
        card_width = lt20_card_width(count, _RECT_BODY)
        caption_lines = _lt20_caption_plan(people, fields, {}, {}, card_width)
        caption_sizes = _lt20_caption_sizes(people, fields, {}, {}, card_width, caption_lines)
        kwargs = {
            'name_pt': _LT20_NAME_PT,
            'detail_pt': _LT20_DETAIL_PT,
            'caption_lines': caption_lines,
            'caption_sizes': [caption_sizes[field] for field in ['name', *fields]],
        }
    geometry = reference_card_geometry(count, fields, _RECT_BODY, style="lt20", **kwargs)
    if layout_count is not None and count > 1:
        groups = {'photos': [], 'names': [], 'subtitles': []}
        for card in geometry['cards']:
            groups['photos'].append(tuple(card['portrait']['bbox'][k] for k in ('x', 'y', 'w', 'h')))
            for caption in card['text']:
                key = 'names' if caption['field'] == 'name' else 'subtitles'
                groups[key].append(tuple(caption['bbox'][k] for k in ('x', 'y', 'w', 'h')))
        _register_grid_bounds(slide, groups)

    slots = (_centred_grid_slots(count, len(people), card_width + LT20_COLUMN_GAP)
             if count > 1 else [(0, 0.0)])
    for (card_index, x_offset), person in zip(slots, people):
        card = geometry["cards"][card_index]
        if x_offset:
            card["bbox"]["x"] += x_offset
            card["portrait"]["bbox"]["x"] += x_offset
            for caption in card["text"]:
                caption["bbox"]["x"] += x_offset
        bbox = card["portrait"]["bbox"]
        register_shape(slide, "photos", _add_rounded_photo(
            slide, person.get('photo', '') or '',
            Inches(bbox["x"]), Inches(bbox["y"]), Inches(bbox["w"]), Inches(bbox["h"]),
            crop_x=person.get('photo_crop_x'),
            crop_y=person.get('photo_crop_y'),
            crop_zoom=person.get('photo_crop_zoom'),
        ))
        for caption in card["text"]:
            field = caption["field"]
            text = person.get(field) or ''
            if not text:
                continue
            is_name, font, bold = _lt20_caption_style({}, field)
            family = font.get("family", "Arial")
            size = caption_sizes[field] if caption_sizes is not None else _lt20_caption_size(
                text, caption, _caption_measure_family(family), bold,
            )
            hero = caption.get("hero")
            if hero and is_name:
                color = RGBColor.from_string(_LT20_HERO_NAME_COLOR.lstrip('#').upper())
            elif is_name or (hero and field == 'company'):
                color = RED
            else:
                color = BLACK
            shape = _card_textbox(
                slide, text, caption["bbox"], font_size=size, color=color, bold=bold,
                family=family, align="left" if hero else "center",
                vertical_align="middle" if hero else "top",
            )
            shape.text_frame.auto_size = MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
            register_shape(slide, "names" if is_name else "subtitles", shape)


from template_text import fit_template_builder_text


@fit_template_builder_text
def build_champions_auto_slide(prs, data=None, *, layout_count=None):
    """Champions of the Month — auto-switch by member count.

    data: {
        'title': str,                    # optional override
        'members': list[dict],           # one planned page: 0..8 members
    }
    ``layout_count`` selects the largest page's existing grid for a category.
    Omitted, it preserves the standalone page's existing geometry. A smaller
    page retains that grid's dimensions and row positions while centring its
    incomplete occupied row.
    """
    data = data or {}
    members = data.get('members') or []
    members = list(members)
    if len(members) > CHAMPIONS_MAX_PER_PAGE:
        raise ValueError(
            f"champions_auto accepts at most {CHAMPIONS_MAX_PER_PAGE} members per page")
    count = len(members)
    contract = data.get('_designation_layout_count')
    if contract is not None:
        if (isinstance(contract, bool) or not isinstance(contract, int)
                or not count <= contract <= CHAMPIONS_MAX_PER_PAGE):
            raise ValueError("champions_auto designation layout_count must hold the page and be at most 8")
        layout_count = max(contract, layout_count or 0)
    grid_count = count if layout_count is None else layout_count
    if (isinstance(grid_count, bool) or not isinstance(grid_count, int)
            or not count <= grid_count <= CHAMPIONS_MAX_PER_PAGE):
        raise ValueError("champions_auto layout_count must be between member count and 8")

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
    elif photo_rect_mode():
        _build_rect_cards(slide, members, layout_count=layout_count)
    elif grid_count == 1:
        _build_single_member(slide, members[0])
    else:
        _build_grid(slide, members, layout_count=layout_count)

    return slide
