"""Miscellaneous slide templates."""
import json
import logging
import os
import re
from datetime import datetime

from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from linked_bindings import register_shape, register_shapes, bind_new_shapes, bound_shapes
from templates_weekly import _fit_member_size, _member_width_in, _wrapped_line_count

from theme import (
    RED, DARK_RED, BLACK, WHITE, GRAY, DARK_GRAY,
    SLIDE_W, SLIDE_H, ICONS_DIR,
    SAFE_TOP, SAFE_BOTTOM, SAFE_LEFT, SAFE_RIGHT, SAFE_H, SAFE_W,
    _add_rounded_photo, _add_title, _add_label,
    _image_aspect, fit_font_size,
)


def _format_slot_date(date_str):
    """Normalize a slot date for slide rendering as dd-MMM-yyyy (e.g. 28-Apr-2026).

    Accepts three input shapes (matches src/lib/date-format.ts on the JS side):
      - dd-MMM-yyyy   — canonical storage format from C7 follow-up onward
      - yyyy-mm-dd    — emitted by the C7 v1 HTML5 date picker
      - dd-mm-yyyy    — legacy free-text Indian convention

    Always emits dd-MMM-yyyy with title-case month. Returns the input unchanged
    on parse error so unexpected formats (e.g. partial date strings) fail open
    rather than crashing the slide build.
    """
    if not date_str:
        return ''
    s = str(date_str).strip()
    # ISO yyyy-mm-dd (or yyyy-m-d).
    if re.match(r'^\d{4}-\d{1,2}-\d{1,2}$', s):
        try:
            return datetime.strptime(s, '%Y-%m-%d').strftime('%d-%b-%Y')
        except ValueError:
            pass
    # dd-MMM-yyyy (case-insensitive month) — title-case and pad day.
    if re.match(r'^\d{1,2}-[A-Za-z]{3}-\d{4}$', s):
        try:
            return datetime.strptime(s, '%d-%b-%Y').strftime('%d-%b-%Y')
        except ValueError:
            pass
    # Legacy dd-mm-yyyy (or d-m-yyyy).
    if re.match(r'^\d{1,2}-\d{1,2}-\d{4}$', s):
        try:
            return datetime.strptime(s, '%d-%m-%Y').strftime('%d-%b-%Y')
        except ValueError:
            pass
    return s


def _visitor_name_font_pt(name):
    """Fit-ladder for the visitor-name column (locked by R11 M37 plan).

    Column width ~5.0". Last-resort wrap relies on python-pptx auto row growth
    once the 14pt floor is hit and word_wrap is on.

      0-15 chars  → 22pt   (base size, matches data row default)
      16-22 chars → 18pt
      23-30 chars → 16pt
      30+  chars  → 14pt   (floor — table row will grow if it wraps to 2 lines)
    """
    n = len(name or '')
    if n <= 15:
        return Pt(22)
    if n <= 22:
        return Pt(18)
    if n <= 30:
        return Pt(16)
    return Pt(14)


# Tuesday 04D: four full visitor records per page, no serial-number column.
VISITORS_PER_SLIDE = 4

log = logging.getLogger(__name__)

# Real line pitch of a visitor cell in PowerPoint. Measured natively on
# 2026-10-13 (COM TextRange.BoundHeight, Arial, 120% line spacing, 5.6-20 pt):
# the first line takes 1.308 x pt and every further line 1.44 x pt, i.e. the
# paragraph's line_spacing times a 1.2 em natural Arial line. The font file's
# hhea metrics (1854 + 434 + 67 over 2048 = 1.1499 em) understate that by
# about 4 percent, and the bare 1.2 em used before understated it by 17 percent. Fit
# with the conservative uniform pitch (n lines x 1.44 x pt >= the native
# 1.308 + (n - 1) x 1.44) so a fitted cell never grows its fixed row.
_ARIAL_LINE_EM = 1.2
_VISITOR_LINE_SPACING = 1.2
_VISITOR_LINE_PITCH_EM = _ARIAL_LINE_EM * _VISITOR_LINE_SPACING
_VISITOR_BASE_FONT_PT = 20.0
# DrawingML rejects a run size below 1 pt (sz < 100); never ask python-pptx
# for less. Text that still cannot fit at the floor is not truncated: the
# builder raises, and the generator omits the slide with a logged warning.
_VISITOR_MIN_FONT_PT = 1.0


def _visitor_text_metrics(text_frame, point_size, width_in, bold):
    """Measure the text that DrawingML actually stores, without editing values.

    TextFrame turns LF into paragraphs and VT into a:br; paragraph.text exposes
    a:br as VT, including empty/trailing lines. Do not use str.split(): it also
    removes NBSP, narrow NBSP and figure space, which cannot break a word.
    Unicode space separators can wrap except those three glue characters.
    Joiners suppress adjacent break opportunities. Other punctuation/unknown
    discretionary breaks are conservatively kept together.
    """
    spaces = ' \t\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2008\u2009\u200a\u205f\u3000\u200b'
    joiners = '\u2060\ufeff'
    # Font-independent tab advance is bounded by DrawingML's default 1-inch
    # stop. A tab is a wrap opportunity, never a deleted character.
    space_em = {'\u1680': 1, '\u2000': .5, '\u2001': 1, '\u2002': .5,
                '\u2003': 1, '\u2004': 1/3, '\u2005': .25, '\u2006': 1/6,
                '\u2007': 1139/2048, '\u2008': 569/2048, '\u2009': .2,
                '\u200a': .1, '\u202f': .2, '\u205f': 2/9, '\u3000': 1}

    def measure(value):
        return sum(1.0 if char == '\t' else
                   space_em[char] * point_size / 72 if char in space_em else
                   _member_width_in(char, point_size, 'Arial', bold)
                   for char in value)

    lines, widest = 0, 0.0
    for paragraph in text_frame.paragraphs:
        # OOXML escapes XML-ineligible input controls. They are one encoded
        # character, not seven visible glyphs. Decode only the measurement copy.
        stored = re.sub(r'_x([0-9A-Fa-f]{4})_',
                        lambda match: chr(int(match[1], 16)), paragraph.text)
        for line in re.split('[\r\v\f\x1c-\x1e\u0085\u2028\u2029]', stored):
            # Split only at a legal opportunity, retaining the actual spaces.
            tokens, start = [], 0
            for index, char in enumerate(line):
                if (char in spaces and
                        (index == 0 or line[index - 1] not in joiners) and
                        (index + 1 == len(line) or line[index + 1] not in joiners)):
                    if start < index:
                        tokens.append(line[start:index])
                    tokens.append(char)
                    start = index + 1
            if start < len(line):
                tokens.append(line[start:])
            current, count = 0.0, 1
            for token in tokens:
                advance = measure(token)
                widest = max(widest, advance)
                if current and current + advance > width_in:
                    count += 1
                    current = advance
                else:
                    current += advance
            lines += count
    return lines, widest


def _build_single_visitor_slide(prs, title, chunk, chunk_offset):
    """Render four columns with fixed geometry and fit every value without truncation.

    chunk_offset remains in the internal signature for existing callers; rows
    retain input order but no longer display serial numbers.
    """
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    register_shape(slide, "title", _add_title(slide, title, font_size=48, color=RED, top=0.15))
    if not chunk:
        return slide

    widths = (2.65, 2.8, 2.25, 2.633)
    header_h, data_h = 0.65, 1.0
    table_shape = slide.shapes.add_table(
        len(chunk) + 1, 4, int(Inches(1.5)), int(Inches(1.5)),
        int(Inches(sum(widths))), int(Inches(header_h + data_h * len(chunk))),
    )
    register_shape(slide, "visitors", table_shape)
    table = table_shape.table
    table.rows[0].height = Inches(header_h)
    for col, width in enumerate(widths):
        table.columns[col].width = Inches(width)
    for row in list(table.rows)[1:]:
        row.height = Inches(data_h)

    keys = ('visitor_name', 'company_name', 'category', 'invited_by')
    headers = ('Name', 'Company Name', 'Category', 'Invited By')
    for row_idx in range(len(chunk) + 1):
        for col_idx, key in enumerate(keys):
            cell = table.cell(row_idx, col_idx)
            text = headers[col_idx] if row_idx == 0 else str(chunk[row_idx - 1].get(key) or '')
            cell.text = text
            cell.margin_left = cell.margin_right = Inches(0.1)
            cell.margin_top = cell.margin_bottom = Inches(0.06)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.text_frame.word_wrap = True
            # Start at the readable 20pt base and shrink only when measured
            # text cannot fit. The old name ladder assumed a 5-inch column;
            # fit every new column against its actual width and fixed height,
            # using the real line pitch (line_spacing x Arial natural height).
            font_pt = _VISITOR_BASE_FONT_PT
            width_in = (table.columns[col_idx].width - cell.margin_left - cell.margin_right) / 914400
            height_in = (table.rows[row_idx].height - cell.margin_top - cell.margin_bottom) / 914400
            while text:
                lines, widest_word = _visitor_text_metrics(
                    cell.text_frame, font_pt, width_in, row_idx == 0)
                if (widest_word <= width_in and
                        lines * font_pt * _VISITOR_LINE_PITCH_EM / 72 <= height_in):
                    break
                if font_pt <= _VISITOR_MIN_FONT_PT:
                    log.warning(
                        'visitor_text_cannot_fit row=%d column=%d characters=%d '
                        'lines=%d min_font_pt=%.1f',
                        row_idx, col_idx, len(text), lines, _VISITOR_MIN_FONT_PT)
                    raise ValueError('visitor text cannot fit its cell at the minimum font size')
                font_pt = max(_VISITOR_MIN_FONT_PT, font_pt * 0.9)
            for paragraph in cell.text_frame.paragraphs:
                paragraph.font.name = 'Arial'
                paragraph.font.size = Pt(font_pt)
                paragraph.font.bold = row_idx == 0
                paragraph.font.color.rgb = WHITE if row_idx == 0 else BLACK
                paragraph.alignment = PP_ALIGN.CENTER
                paragraph.line_spacing = _VISITOR_LINE_SPACING
                paragraph.space_before = paragraph.space_after = Pt(0)
            if row_idx == 0 or row_idx % 2 == 0:
                cell.fill.solid()
                cell.fill.fore_color.rgb = RED if row_idx == 0 else RGBColor(0xF5, 0xF5, 0xF5)
    return slide


def build_visitor_welcome_slide(prs, data=None):
    """Build ordered pages of four manually entered visitors.

    Each record contains visitor_name, optional company_name/category and
    invited_by. Legacy two-field rows render with blank company/category cells.
    Empty input still emits one title slide for the numbering contract.
    """
    data = data or {}
    title = data.get('title', 'Welcome Visitors')
    visitors = data.get('visitors', [])
    # PPT Builder stores list fields as JSON strings inside _cards. Slide
    # Manager stores native arrays; both forms must reach the same renderer.
    # An empty/whitespace/"null"/invalid string or None means no visitors.
    if isinstance(visitors, str):
        try:
            visitors = json.loads(visitors)
        except (json.JSONDecodeError, TypeError):
            visitors = []
    if not isinstance(visitors, list):
        visitors = []
    visitors = [v for v in visitors if isinstance(v, dict) and v.get('visitor_name')]
    if not visitors:
        return _build_single_visitor_slide(prs, title, [], 0)
    last_slide = None
    for chunk_start in range(0, len(visitors), VISITORS_PER_SLIDE):
        chunk = visitors[chunk_start:chunk_start + VISITORS_PER_SLIDE]
        last_slide = _build_single_visitor_slide(prs, title, chunk, chunk_start)
    return last_slide


def build_title_only_slide(prs, data=None):
    """
    Simple slide with a large centered title + optional subtitle.
    Supports title_color override and subtitle with different color.
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', '')
    tc_str = str(data.get('title_color', '')).lower()
    title_color = BLACK if tc_str == 'black' else RED
    subtitle = data.get('subtitle', '')

    if title:
        top_pos = Inches(1.5) if not subtitle else Inches(0.8)
        txBox = slide.shapes.add_textbox(
            left=Inches(1.0), top=top_pos,
            width=Inches(11.0), height=Inches(1.5),
        )
        register_shape(slide, "title", txBox)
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
        register_shape(slide, "subtitle", sub_box)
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


def build_i_have_slide(prs, data=None):
    """
    Static 'I have' slide with blanks for members to fill during meeting.
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    # Title: "Referrals & Testimonials" (black, bold)
    _add_title(slide, "Referrals & Testimonials", font_size=38, color=BLACK, top=0.15, bold=True)

    # Subtitle: "I have:" (red, bold)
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
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    # Title
    title_box = slide.shapes.add_textbox(
        left=Inches(0.5), top=Inches(0.2),
        width=Inches(10.0), height=Inches(0.8),
    )
    register_shape(slide, "title", title_box)
    tf = title_box.text_frame
    p = tf.paragraphs[0]
    p.text = data.get('title', 'Speaker Rotation')
    p.font.size = Pt(36)
    p.font.color.rgb = RED
    p.font.bold = True
    p.alignment = PP_ALIGN.CENTER

    # Prefer structured slot_list; fall back to the legacy textarea `slots` field.
    slots_raw = data.get('slot_list') or data.get('slots') or ''
    slots = []
    import sys
    # K2.1: no slot is ever dropped. Up to 4 slots keep the original 2x2 grid;
    # more than 4 shrink into a denser grid on the same slide.
    if isinstance(slots_raw, list):
        for s in slots_raw:
            # team_label is no longer rendered (C7); legacy keys in stored data are ignored.
            slots.append({
                'date': str(s.get('date', '')).strip(),
                'names': str(s.get('names', '')).strip(),
            })
    else:
        # Legacy textarea format. Two accepted per-line shapes:
        #   "DD-MM-YYYY: names"          (colon-separated — original)
        #   "DD-MM-YYYY  names"          (whitespace-separated — current UI)
        # A line with JUST the date is also valid (empty names).
        # Parenthetical team labels in legacy lines are stripped silently (no longer rendered).
        _DATE_PREFIX = re.compile(r'^\s*(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})\b(.*)$')
        for line in str(slots_raw).strip().split('\n'):
            line = line.strip()
            if not line:
                continue
            if ':' in line:
                date_part, names_part = line.split(':', 1)
                slots.append({'date': date_part.strip(), 'names': names_part.strip()})
                continue
            m = _DATE_PREFIX.match(line)
            if m:
                date_part, rest = m.group(1), m.group(2).strip()
                # Strip any trailing parenthetical (legacy team_label) — drop it.
                rest = re.sub(r'\s*\([^)]+\)\s*$', '', rest).strip()
                slots.append({'date': date_part, 'names': rest})
            else:
                slots.append({'date': '', 'names': line})

    # Layout: 2x2 grid for <=4 slots. Slide is 13.333" wide; columns are 6.0" wide so
    # long names ("Dr. Vishwanath Krishnamurthy & ...") never overlap.
    # Left column at 0.333", right column at 7.0" → gap of 0.667" between
    # the right edge of the left box (6.333") and the left edge of right box.
    compact = len(slots) > 4
    if not compact:
        positions = [
            (Inches(0.333), Inches(1.5)),   # top-left
            (Inches(7.0), Inches(1.5)),     # top-right
            (Inches(0.333), Inches(4.0)),   # bottom-left
            (Inches(7.0), Inches(4.0)),     # bottom-right
        ]
        box_w = Inches(6.0)
        badge_w_in, badge_h_in, names_off_in, names_h_in = 3.5, 0.6, 0.8, 1.5
        names_max_pt = 28
    else:
        # K2.1: every slot is kept. 2 columns up to 8 slots, 3 beyond.
        cols = 2 if len(slots) <= 8 else 3
        rows = -(-len(slots) // cols)
        region_top, region_bottom = 1.2, 6.85
        pitch = (region_bottom - region_top) / rows
        col_w = 6.0 if cols == 2 else 4.1
        col_lefts = [0.333, 7.0] if cols == 2 else [0.333, 4.62, 8.9]
        badge_h_in = min(0.6, pitch * 0.3)
        badge_w_in = min(3.5, col_w - 0.5)
        names_off_in = badge_h_in + 0.05
        names_h_in = max(0.3, pitch - names_off_in - 0.05)
        box_w = Inches(col_w)
        names_max_pt = 24
        positions = [
            (Inches(col_lefts[i % cols]), Inches(region_top + (i // cols) * pitch))
            for i in range(len(slots))
        ]

    slot_shapes = []
    for i, slot in enumerate(slots):
        left, top = positions[i]

        # Date badge — sized to fit the larger 24pt font.
        if slot['date']:
            date_box = slide.shapes.add_shape(
                MSO_SHAPE.ROUNDED_RECTANGLE,
                left=int(left + (box_w - Inches(badge_w_in)) // 2), top=int(top),
                width=int(Inches(badge_w_in)), height=int(Inches(badge_h_in)),
            )
            slot_shapes.append(date_box)
            date_box.fill.solid()
            date_box.fill.fore_color.rgb = RED
            date_box.line.fill.background()
            tf = date_box.text_frame
            p = tf.paragraphs[0]
            date_text = _format_slot_date(slot['date'])
            p.text = date_text
            # Measured fit: a long free-typed date shrinks, it is never clipped.
            p.font.size = Pt(_fit_member_size(
                date_text, 24, badge_w_in, 'date', 'speaker_rotation',
                font_family='Arial', bold=True,
                text_frame={'unit': 'in', 'marginLeft': 0.1, 'marginRight': 0.1},
                slot_height_in=badge_h_in if compact else None,
            ))
            p.font.color.rgb = WHITE
            p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        # Names — 28pt (was 20pt), 6.0" wide (was 5.0") so longer names fit.
        names_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(names_off_in)),
            width=int(box_w), height=int(Inches(names_h_in)),
        )
        slot_shapes.append(names_box)
        tf = names_box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = slot['names']
        if compact:
            # Shrink, never cut: measured fit within this row's box.
            p.font.size = Pt(_fit_member_size(
                slot['names'], names_max_pt, col_w, 'names', 'speaker_rotation',
                font_family='Arial', bold=False, slot_height_in=names_h_in,
            ))
        else:
            p.font.size = Pt(names_max_pt)
        p.font.color.rgb = BLACK
        p.font.bold = False
        p.alignment = PP_ALIGN.CENTER

        # team_label rendering removed (C7 — schema simplified, kept only date + names).

    register_shapes(slide, "slots", slot_shapes)

    # Launchpad
    launchpad = data.get('launchpad', '')
    if launchpad:
        lp_box = slide.shapes.add_textbox(
            left=Inches(3.667) if compact else Inches(5.5),
            top=Inches(6.9) if compact else Inches(3.5),
            width=Inches(6.0), height=Inches(0.5),
        )
        register_shape(slide, "launchpad", lp_box)
        tf = lp_box.text_frame
        p = tf.paragraphs[0]
        p.text = f"Launchpad: {launchpad}"
        p.font.size = Pt(20)
        p.font.color.rgb = RED
        p.font.bold = True
        p.font.italic = True
        p.alignment = PP_ALIGN.CENTER

    return slide


def build_big_value_slide(prs, data=None):
    """
    Large centered value with label below.
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', '')
    if title:
        register_shape(slide, "title", _add_title(slide, title, font_size=38, color=RED, top=0.15, bold=True, italic=True))

    # Accept either top-level {value, label} or {stats: [{value, label}, …]} shape.
    # The latter lets upstream Node code that emits stats arrays reuse this template
    # without reshaping their payload.
    value = data.get('value', '')
    label = data.get('label', '')
    if not value and isinstance(data.get('stats'), list) and data['stats']:
        value = str(data['stats'][0].get('value', ''))
        label = str(data['stats'][0].get('label', ''))

    if value:
        val_str = str(value)
        # Auto-scale to match April reference: 200pt for short ("116"), 140pt
        # for medium (~"1,23,456"), 100pt for long TYFCB-style ("1,14,48,808").
        # C4 (2026-05-03): added 80pt and 60pt tiers so Indian-style
        # "5,17,51,08,294" / "Rs. 5,17,51,08,294/-" don't wrap onto a 2nd line.
        if len(val_str) <= 6:
            val_size = Pt(200)
        elif len(val_str) <= 10:
            val_size = Pt(140)
        elif len(val_str) <= 14:
            val_size = Pt(100)
        elif len(val_str) <= 18:
            val_size = Pt(80)
        else:
            val_size = Pt(60)
        val_box = slide.shapes.add_textbox(
            left=Inches(0.5), top=Inches(1.8),
            width=SLIDE_W - Inches(1.0), height=Inches(3.3),
        )
        register_shape(slide, "value", val_box)
        tf = val_box.text_frame
        # C4: word_wrap=False is the structural guarantee that long Indian-style
        # numbers stay on one line — even if the auto-shrunk font is borderline.
        tf.word_wrap = False
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = val_str
        p.font.size = val_size
        p.font.color.rgb = BLACK
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    if label:
        lbl_box = slide.shapes.add_textbox(
            left=Inches(1.0), top=Inches(5.2),
            width=SLIDE_W - Inches(2.0), height=Inches(0.9),
        )
        register_shape(slide, "label", lbl_box)
        tf = lbl_box.text_frame
        p = tf.paragraphs[0]
        p.text = label
        p.font.size = Pt(36)
        p.font.color.rgb = RED
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

    return slide


def build_core_values_slide(prs, data=None):
    """
    Core values in 2-column grid + centered 7th. Layout matches source deck
    (BNI Kronos 15-Apr-2026, slide 040). Each value can supply an absolute
    `icon_path` (extracted from source pptx); falls back to ICONS_DIR by name.

    data: {
        'title': 'Our Core Values',
        'values': [
            {'label': 'Givers Gain®', 'icon_path': '/abs/path/to/icon.png'},
            {'label': 'Traditions', 'icon': 'gears'},  # legacy: name lookup
            ...
        ]
    }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'Our Core Values')
    register_shape(slide, "title", _add_title(slide, title, font_size=38, color=RED, top=0.15, bold=True, italic=True))

    values = data.get('values', [])
    if not values:
        # No payload → empty chrome only. Never paint reference BNI copy.
        return slide

    values_start = len(slide.shapes)

    # Source coordinates (in inches) — measured from the BNI Kronos 15-Apr deck.
    icon_size = Inches(1.0)
    label_gap = Inches(0.3)        # icon -> label horizontal gap
    label_width = Inches(4.6)
    label_v_offset = Inches(0.20)  # vertical center adjustment for label text
    col_left = [Inches(0.95), Inches(7.03)]
    row_tops = [Inches(1.20), Inches(2.42), Inches(3.79)]
    row4_centered_top = Inches(5.33)

    def render_one(val, icon_left, label_left, top):
        icon_path = val.get('icon_path', '')
        rendered = False
        if icon_path and os.path.exists(icon_path):
            try:
                # Preserve source aspect inside the 1×1" cell so non-square
                # icons aren't squashed.
                src_aspect = _image_aspect(icon_path) or 1.0
                if src_aspect >= 1.0:
                    w_emu = icon_size
                    h_emu = int(icon_size / src_aspect)
                else:
                    h_emu = icon_size
                    w_emu = int(icon_size * src_aspect)
                # Centre within the original 1×1 cell
                offset_x = (icon_size - w_emu) / 2
                offset_y = (icon_size - h_emu) / 2
                slide.shapes.add_picture(
                    icon_path,
                    left=int(icon_left + offset_x), top=int(top + offset_y),
                    width=int(w_emu), height=int(h_emu),
                )
                rendered = True
            except Exception:
                pass
        if not rendered:
            named = os.path.join(ICONS_DIR, f"{val.get('icon', '')}_icon.png") if val.get('icon') else ''
            if named and os.path.exists(named):
                try:
                    slide.shapes.add_picture(
                        named, left=int(icon_left), top=int(top),
                        width=int(icon_size), height=int(icon_size),
                    )
                    rendered = True
                except Exception:
                    pass
        if not rendered:
            circle = slide.shapes.add_shape(
                MSO_SHAPE.OVAL, left=int(icon_left), top=int(top),
                width=int(icon_size), height=int(icon_size),
            )
            circle.fill.solid()
            circle.fill.fore_color.rgb = RGBColor(0xF0, 0xF0, 0xF0)
            circle.line.color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
            circle.line.width = Pt(1)
            tf = circle.text_frame
            tf.vertical_anchor = MSO_ANCHOR.MIDDLE
            p = tf.paragraphs[0]
            lt = val.get('label', '')
            p.text = lt[0].upper() if lt else '?'
            p.font.size = Pt(22); p.font.color.rgb = GRAY; p.font.bold = True
            p.alignment = PP_ALIGN.CENTER

        label_text = val.get('label', '')
        if label_text:
            lbl = slide.shapes.add_textbox(
                left=int(label_left), top=int(top + label_v_offset),
                width=int(label_width), height=Inches(0.6),
            )
            tf = lbl.text_frame
            p = tf.paragraphs[0]
            p.text = label_text
            p.font.size = Pt(28)
            p.font.color.rgb = RED
            p.font.bold = True
            p.alignment = PP_ALIGN.LEFT

    # Pairs: items 0..5 across 3 rows, 2 columns
    for row in range(min(3, (len(values) + 1) // 2)):
        for col in range(2):
            idx = row * 2 + col
            if idx >= len(values) or idx >= 6:
                continue
            icon_left = col_left[col]
            label_left = icon_left + icon_size + label_gap
            render_one(values[idx], icon_left, label_left, row_tops[row])

    # 7th item: centered in row 4 (matches source slide 040)
    if len(values) >= 7:
        v = values[6]
        total_w = icon_size + label_gap + label_width
        icon_left = (SLIDE_W - total_w) // 2
        label_left = icon_left + icon_size + label_gap
        render_one(v, icon_left, label_left, row4_centered_top)

    bind_new_shapes(slide, "values", values_start)
    return slide


def build_image_slide(prs, data=None):
    """
    Title + centered image slide.
    data: { 'title': 'Purpose & Overview', 'image': '...' }
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    full_slide = str(data.get('full_slide', '')).lower() in ('true', '1', 'yes')
    if full_slide:
        image_path = data.get('image', '') or data.get('photo', '')
        if image_path and os.path.exists(image_path):
            # Clamp to the safe zone so the image never intrudes into the
            # baked top header or bottom footer chrome of layout 11. Old
            # version used a 7×7 box anchored at y=0.25 — at aspect 1.0 that
            # extended to y=7.25, overlapping the footer (starts at y=6.41).
            max_w = SAFE_W
            max_h = SAFE_H
            src_aspect = _image_aspect(image_path) or 1.0
            box_aspect = max_w / max_h
            if src_aspect >= box_aspect:
                img_w = max_w
                img_h = int(max_w / src_aspect)
            else:
                img_h = max_h
                img_w = int(max_h * src_aspect)
            img_left = (SLIDE_W - img_w) / 2
            img_top = SAFE_TOP + (max_h - img_h) // 2
            try:
                register_shape(slide, "image", slide.shapes.add_picture(
                    image_path,
                    left=int(img_left), top=int(img_top),
                    width=int(img_w), height=int(img_h),
                ))
            except Exception:
                pass
        return slide

    title = data.get('title', '')
    tc_str = str(data.get('title_color', '')).lower()
    title_color = BLACK if tc_str == 'black' else RED
    italic = str(data.get('italic_title', '')).lower() in ('true', '1', 'yes')
    if title:
        register_shape(slide, "title", _add_title(slide, title, font_size=38, color=title_color, top=0.15, bold=True, italic=italic))

    image_path = data.get('image', '') or data.get('photo', '')
    if image_path and os.path.exists(image_path):
        # Fit-without-distort inside a max box that clears the title above
        # and the footer banner below (T 6.40").
        max_w = Inches(9.0)
        max_h = Inches(5.0)
        max_top = Inches(1.30)
        src_aspect = _image_aspect(image_path) or (max_w / max_h)
        if src_aspect >= max_w / max_h:
            img_w = max_w
            img_h = int(max_w / src_aspect)
        else:
            img_h = max_h
            img_w = int(max_h * src_aspect)
        img_left = (SLIDE_W - img_w) / 2
        # Centre vertically within the body zone too
        img_top = max_top + (max_h - img_h) / 2
        try:
            register_shape(slide, "image", slide.shapes.add_picture(
                image_path,
                left=int(img_left), top=int(img_top),
                width=int(img_w), height=int(img_h),
            ))
        except Exception:
            pass
    else:
        # Placeholder
        ph = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int((SLIDE_W - Inches(8.0)) / 2), top=int(Inches(1.5)),
            width=int(Inches(8.0)), height=int(Inches(4.5)),
        )
        register_shape(slide, "image", ph)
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


def build_member_stats_slide(prs, data=None):
    """
    Per-member stats slide: name + company on top, 3 stat boxes below.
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
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    name = data.get('name', '')
    company = data.get('company', '')

    # Name -- Red, bold, 22pt
    name_box = slide.shapes.add_textbox(
        left=Inches(0.5), top=Inches(0.80),
        width=Inches(10.0), height=Inches(0.7),
    )
    register_shape(slide, "name", name_box)
    tf = name_box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.TOP
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    p = tf.paragraphs[0]
    p.text = name
    p.font.size = Pt(22)
    p.font.color.rgb = RED
    p.font.bold = True
    p.alignment = PP_ALIGN.LEFT

    # Company -- Gray subtitle (positioned 0.05" below name's 0.70" height)
    if company:
        comp_box = slide.shapes.add_textbox(
            left=Inches(0.5), top=Inches(1.55),
            width=Inches(10.0), height=Inches(0.5),
        )
        register_shape(slide, "company", comp_box)
        tf = comp_box.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = MSO_ANCHOR.TOP
        tf.margin_left = 0
        tf.margin_right = 0
        tf.margin_top = 0
        tf.margin_bottom = 0
        p = tf.paragraphs[0]
        p.text = company
        p.font.size = Pt(16)
        p.font.color.rgb = GRAY
        p.alignment = PP_ALIGN.LEFT

    # Stat boxes -- 1 row of 3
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
    # 1.55" comp top + 0.50" comp height + 0.10" safety + extra = 2.20"
    start_top = Inches(2.20)

    stats_start = len(slide.shapes)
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

    bind_new_shapes(slide, "stats", stats_start)
    return slide


def _renewal_chunk_size(names, width_in, height_in, *, max_pt=16, family="Arial", space_after=4):
    """Return the largest common size whose complete names chunk fits its frame."""
    available_width = max(0, width_in * 0.99)
    available_height_pt = max(0, height_in * 72)
    from templates_weekly import _measure_family
    family = _measure_family(family)
    for point_size in range(max_pt, 0, -1):
        if not all(
            _member_width_in(word, point_size, family, True) <= available_width
            for name in names for line in str(name).splitlines() for word in line.split(" ")
        ):
            continue
        rendered_height_pt = sum(
            sum(_wrapped_line_count(line, point_size, available_width, family, True)
                for line in str(name).splitlines()) * point_size * 1.2 + space_after
            for name in names
        )
        if rendered_height_pt <= available_height_pt:
            return point_size
    return 1


def native_renewal_columns_top(slide, selected_layout=None):
    """Preflight native body room using the heading positions that will apply."""
    slots = {slot["name"]: slot for slot in (selected_layout or {}).get("slots", [])}
    bottoms = []
    for name in ("title", "subtitle"):
        shapes = bound_shapes(slide, name)
        slot = slots.get(name)
        # Matching seeds preserve the builder's geometry in apply_bound_layout.
        if shapes and slot and not all(
            slot["bbox"][key] == (slot.get("nativeGeometrySeed") or {}).get(key)
            for key in ("x", "y", "w", "h")
        ):
            bottoms.append(Inches(slot["bbox"]["y"]) + Inches(slot["bbox"]["h"]))
        else:
            bottoms.extend(shape.top + shape.height for shape in shapes)
    top = max(Inches(2.15), max(bottoms) + Inches(0.15))
    # The native names frame reserves 0.80in above and 0.30in below it.
    # Reject even header-only panels: their empty names textbox still needs
    # positive geometry. The caller can retain the untouched builder slide.
    if Inches(6.40) - top <= Inches(1.10):
        from linked_chrome import BoundPlacementUnavailable
        raise BoundPlacementUnavailable("selected renewal headings leave no room for native columns")
    return top


def reflow_native_renewal_columns(slide):
    """Keep populated BASE_LAYOUT panels coherent after saved slot placement.

    Title/subtitle retain their selected positions. Native frames and their
    public column bindings share one geometry, independent of stale LT20 slots.
    """
    if not getattr(slide, "_r6b_native_renewal_frames", False):
        return
    top = native_renewal_columns_top(slide)
    columns = [number for number in (1, 2, 3) if bound_shapes(slide, f"col{number}_header")]
    for number, frame in zip(columns, bound_shapes(slide, "renewal_native_frame")):
        frame.top = top
        frame.height = Inches(6.40) - top
        (header,) = bound_shapes(slide, f"col{number}_header")
        header.left = frame.left + Inches(0.20)
        header.top = top + Inches(0.15)
        header.width = frame.width - Inches(0.40)
        header.height = Inches(0.55)
        names = bound_shapes(slide, f"col{number}_names")
        gap = Inches(0.10) + 1 if len(names) == 2 else 0
        width = int((frame.width - Inches(0.60) - gap) / len(names))
        for index, shape in enumerate(names):
            shape.left = frame.left + Inches(0.30) + index * (width + gap)
            shape.top = top + Inches(0.80)
            shape.width = width
            shape.height = frame.height - Inches(1.10)
        for shape, max_pt, spacing in [(header, 18, 0), *[(shape, 16, 4) for shape in names]]:
            tf = shape.text_frame
            tf.word_wrap = True
            family = tf.paragraphs[0].font.name or "Arial"
            size = _renewal_chunk_size(
                [paragraph.text for paragraph in tf.paragraphs],
                (shape.width - tf.margin_left - tf.margin_right) / Inches(1),
                (shape.height - tf.margin_top - tf.margin_bottom) / Inches(1),
                max_pt=max_pt, family=family, space_after=spacing,
            )
            for paragraph in tf.paragraphs:
                paragraph.font.name = family
                paragraph.font.size = Pt(size)
                # Percentage leading also scales the font's own line metrics in
                # Impress/PowerPoint. Use the exact leading measured by fitting.
                paragraph.line_spacing = Pt(size * 1.2)
                paragraph.space_before = Pt(0)
                paragraph.space_after = Pt(spacing)
                for run in paragraph.runs:
                    run.font.size = Pt(size)


def _base_renewal_columns(slide, raw_columns):
    """Render populated renewal groups as native, centred frames for BASE_LAYOUT.

    The stored LT20 source slots overlap, so this deliberately owns the populated
    content geometry instead of following those slots.  The legacy builder below
    remains untouched: it must keep its historic XML exactly.
    """
    # `slide_templates` applies the selected layout chrome after this builder.
    # Mark only the populated BASE_LAYOUT path so that chrome can leave its
    # saved accent frame out instead of layering it over these native frames.
    slide._r6b_native_renewal_frames = True
    columns = [(number, header, names, colour) for number, (header, names, colour)
               in enumerate(raw_columns, start=1)
               if (header or '').strip() or (names or '').strip()]
    count = len(columns)
    # Add one EMU so integer placement remains at least 0.30 in apart after
    # rounding rather than microscopically below the stated minimum.
    gap = Inches(0.30) + 1
    margin = Inches(0.50)
    frame_width = int((SLIDE_W - 2 * margin - (count - 1) * gap) / count)
    frame_top, frame_height = Inches(2.15), Inches(4.25)
    frame_left = int((SLIDE_W - (count * frame_width + (count - 1) * gap)) / 2)

    for visual_index, (number, header, names_str, name_colour) in enumerate(columns):
        left = int(frame_left + visual_index * (frame_width + gap))
        frame = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, left=left, top=int(frame_top),
            width=frame_width, height=int(frame_height),
        )
        frame.fill.background()
        frame.line.color.rgb = RED
        frame.line.width = Pt(2)
        # Selected layout replacement removes only unbound source shapes.  This
        # private binding keeps the builder-owned frame. Reflow below and after
        # selected binding keeps the public colN_* content in the same frame.
        register_shape(slide, "renewal_native_frame", frame)

        header_box = slide.shapes.add_textbox(
            left=left + Inches(0.20), top=int(frame_top + Inches(0.15)),
            width=frame_width - Inches(0.40), height=Inches(0.55),
        )
        register_shape(slide, f"col{number}_header", header_box)
        header = str(header or '')
        header_pt = _fit_member_size(header, 18, (frame_width - Inches(0.40)) / Inches(1),
                                     'header', 'renewal_columns', font_family='Arial', bold=True)
        header_tf = header_box.text_frame
        header_tf.word_wrap = True
        header_p = header_tf.paragraphs[0]
        header_p.text = header
        header_p.font.size = Pt(header_pt)
        header_p.font.color.rgb = RED
        header_p.font.bold = True
        header_p.alignment = PP_ALIGN.CENTER

        if isinstance(names_str, str):
            names = [name.strip() for name in names_str.split('\n') if name.strip()]
        else:
            names = list(names_str or [])
        # At 16 pt and 4 pt paragraph spacing, twelve rows leave generous
        # vertical room.  Longer lists use two *inside-frame* text columns.
        chunks = [names] if len(names) <= 12 else [names[:(len(names) + 1) // 2], names[(len(names) + 1) // 2:]]
        names_left = left + Inches(0.30)
        names_top = int(frame_top + Inches(0.80))
        names_height = int(frame_height - Inches(1.10))
        names_gap = Inches(0.10) if len(chunks) == 2 else 0
        names_width = int((frame_width - Inches(0.60) - names_gap) / len(chunks))
        for index, chunk in enumerate(chunks):
            box = slide.shapes.add_textbox(
                left=int(names_left + index * (names_width + names_gap)), top=names_top,
                width=names_width, height=names_height,
            )
            register_shape(slide, f"col{number}_names", box)
            tf = box.text_frame
            tf.word_wrap = True
            fit_pt = _renewal_chunk_size(chunk, names_width / Inches(1), names_height / Inches(1))
            for item_index, name in enumerate(chunk):
                paragraph = tf.paragraphs[0] if item_index == 0 else tf.add_paragraph()
                paragraph.text = str(name)
                paragraph.font.size = Pt(fit_pt)
                paragraph.font.color.rgb = name_colour
                paragraph.font.bold = True
                paragraph.space_after = Pt(4)

    reflow_native_renewal_columns(slide)


def build_renewal_columns_slide(prs, data=None):
    """
    3-column layout for Secretary Treasurer Upcoming Renewals.
    data: {
        'title': 'Secretary Treasurer’s Report',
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
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', "Secretary Treasurer’s Report")
    register_shape(slide, "title", _add_title(slide, title, font_size=36, color=RED, top=0.15, bold=True))

    # Subtitle
    subtitle = data.get('subtitle', 'Upcoming Renewals:')
    sub_box = slide.shapes.add_textbox(
        left=Inches(0.8), top=Inches(1.1),
        width=SLIDE_W - Inches(1.6), height=Inches(0.5),
    )
    register_shape(slide, "subtitle", sub_box)
    tf = sub_box.text_frame
    p = tf.paragraphs[0]
    p.text = subtitle
    p.font.size = Pt(24)
    p.font.color.rgb = BLACK
    p.font.bold = True

    # Up to 3 columns — width and start_left recomputed below from the
    # actual non-empty column count.
    col_w = Inches(3.6)
    col_gap = Inches(0.5)
    col_top = Inches(1.9)
    col_height = Inches(4.5)

    raw_columns = [
        (data.get('col1_header', ''), data.get('col1_names', ''), RGBColor(0x22, 0x8B, 0x22)),
        (data.get('col2_header', ''), data.get('col2_names', ''), BLACK),
        (data.get('col3_header', ''), data.get('col3_names', ''), BLACK),
    ]
    # Only BASE_LAYOUT owns this geometry.  An empty input deliberately falls
    # through to the historic output below, including its three blank frames.
    from theme_runtime import current_chapter_theme
    if current_chapter_theme() is not None and any((header or '').strip() or (names or '').strip()
                                                   for header, names, _ in raw_columns):
        _base_renewal_columns(slide, raw_columns)
        return slide
    # Skip columns with no header AND no names — keeps the layout from
    # rendering empty bordered boxes when the chapter only has 1-2 categories.
    columns = [c for c in raw_columns if (c[0] or '').strip() or (c[1] or '').strip()]
    if not columns:
        columns = raw_columns  # fall back to defaults so something renders
    n = len(columns)
    total_w = n * col_w + (n - 1) * col_gap
    start_left = int((SLIDE_W - total_w) / 2)

    for i, (header, names_str, name_color) in enumerate(columns):
        # Filtering may move column 2 to the first visual position. Binding
        # identity follows the original exact source field, never that position.
        column_number = next(index + 1 for index, column in enumerate(raw_columns)
                             if column is columns[i])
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
        register_shape(slide, f"col{column_number}_header", hdr_box)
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
        register_shape(slide, f"col{column_number}_names", names_box)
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


def build_investment_card_slide(prs, data=None):
    """
    2-card side-by-side layout for Total Annual Investment.
    data: {
        'title': 'TOTAL ANNUAL INVESTMENT',
        'left_header': 'For New Members',
        'left_items': 'Annual Membership Fees: INR 25,000\\n...',
        'right_header': 'For Renewing Members',
        'right_items': 'Annual Membership Fees: INR 20,000\\n...',
    }

    Layout (C11): cards widened from 5.5" → 6.0" so headers have more
    horizontal room; header font swapped from fixed 20pt → fit_font_size
    ladder (28pt → 16pt) so long custom headers shrink instead of clipping;
    title bumped 38pt → 44pt; items bumped 18pt → up to 24pt with dynamic
    shrink. Card row spans 12.6" (margin 0.367" each side); title still
    sits within the 1.35" SAFE_TOP boundary (top=0.15", height=0.9").
    """
    data = data or {}
    slide = prs.slides.add_slide(prs.slide_layouts[11])

    title = data.get('title', 'TOTAL ANNUAL INVESTMENT')
    register_shape(slide, "title", _add_title(slide, title, font_size=44, color=RED, top=0.15, bold=True))

    # Two cards side by side. card_w bumped from 5.5" → 6.0" to use more
    # of the slide; row total = 12.6" leaves 0.367" margin each side.
    card_w = Inches(6.0)
    card_gap = Inches(0.6)
    total_w = 2 * card_w + card_gap
    start_left = int((SLIDE_W - total_w) / 2)
    card_top = Inches(1.6)
    card_height = Inches(4.5)

    # Header pill: content width = card_w - 0.6" (0.3" inset each side) =
    # 5.4" (was 4.9"). Height bumped 0.6" → 0.8" to allow font growth.
    header_pill_h = Inches(0.8)
    # Header font ladder: 28pt for short text → 16pt floor for very long.
    # Stays within the 0.8" pill comfortably (28pt ≈ 0.39" cap height).
    header_thresholds = [(18, 28), (24, 24), (32, 20), (40, 18), (60, 16)]
    # Items font ladder: max 24pt; shrinks if a single line is unusually long.
    item_thresholds = [(24, 24), (32, 22), (40, 20), (60, 18)]

    cards = [
        (data.get('left_header', 'For New Members'), data.get('left_items', '')),
        (data.get('right_header', 'For Renewing Members'), data.get('right_items', '')),
    ]

    for i, (header, items_str) in enumerate(cards):
        side = "left" if i == 0 else "right"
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

        # Card header with red background (taller pill for larger fonts)
        hdr_box = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=left + Inches(0.3), top=int(card_top + Inches(0.25)),
            width=int(card_w - Inches(0.6)), height=header_pill_h,
        )
        hdr_box.fill.solid()
        hdr_box.fill.fore_color.rgb = RED
        hdr_box.line.fill.background()

        hdr_txt = slide.shapes.add_textbox(
            left=left + Inches(0.3), top=int(card_top + Inches(0.3)),
            width=int(card_w - Inches(0.6)), height=Inches(0.7),
        )
        register_shapes(slide, f"{side}_header", (hdr_box, hdr_txt))
        tf = hdr_txt.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = header
        # Dynamic font: never truncate — shrink instead.
        p.font.size = fit_font_size(header, 28, thresholds=header_thresholds)
        p.font.color.rgb = WHITE
        p.font.bold = True
        p.alignment = PP_ALIGN.CENTER

        # Items list — shift down to clear the taller header pill.
        if isinstance(items_str, str):
            items = [ln.strip() for ln in items_str.split('\n') if ln.strip()]
        else:
            items = items_str or []

        # items_top = card_top + 1.4" → 0.35" gap below the 0.8" header pill.
        # (card_top=1.6", pill bottom=2.65", items_top=3.0".)
        items_box = slide.shapes.add_textbox(
            left=left + Inches(0.5), top=int(card_top + Inches(1.4)),
            width=int(card_w - Inches(1.0)), height=int(card_height - Inches(1.8)),
        )
        register_shape(slide, f"{side}_items", items_box)
        tf = items_box.text_frame
        tf.word_wrap = True
        for j, item in enumerate(items):
            p = tf.paragraphs[0] if j == 0 else tf.add_paragraph()
            p.text = item
            p.font.size = fit_font_size(item, 24, thresholds=item_thresholds)
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.space_after = Pt(8)

    return slide
