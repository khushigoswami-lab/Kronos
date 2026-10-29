"""Weekly presentation and referral/testimonial slide templates."""
import copy
import io
import logging
import os
import unicodedata

from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

from theme import (
    RED, DARK_RED, BLACK, WHITE, GRAY, DARK_GRAY, NEXT_GRAY,
    SLIDE_W, SLIDE_H, BNI_LOGO, ASSETS_DIR,
    _add_rounded_photo,
    _set_video_autoplay,
    _video_contain_rect, _video_display_size,
    generate_countdown_video, _generate_countdown_poster, photo_rect_mode,
    fit_font_size,
)
from member_intro_media import prepare_intro_media, prepare_intro_poster
from master_layout import _hex_to_rgb, _render_text, apply_photo_shape, render_chrome
from linked_bindings import bind_new_shapes, register_shape
from theme_runtime import (
    apply_timer_shape, countdown_style, current_chapter_theme, timer_shape,
)

log = logging.getLogger(__name__)

_INTRO_CACHE_DIR = os.path.join(ASSETS_DIR, 'intro-media')


def _status_ring_pt():
    """Weekly/R&T status outlines are 6pt in every rendering path."""
    return 6


def _has_lt20_status_ring(data):
    """A zero-width LT20 master border is neutral-only, never a status override."""
    return photo_rect_mode() and bool(data.get("photo_ring_color"))


def _member_ring_document(document, data):
    """Adapt the captured LT20 accents in a private render-only copy.

    PowerPoint draws picture outlines outward despite ``algn=in``. The
    supplied production frame cannot move. Only its two captured orange
    accent images may move; the timer stays fixed; other master geometry is kept.
    The existing 0.06in artwork gap leaves room for pixel rounding.
    No stored document or asset is written by this function.
    """
    if not _has_lt20_status_ring(data):
        return document
    colour = data["photo_ring_color"].lstrip("#")
    try:
        if len(colour) != 6:
            return document
        int(colour, 16)
    except ValueError:
        return document

    def matches(box, frame):
        if not isinstance(box, dict):
            return False
        try:
            return all(
                type(box[key]) in (int, float)
                and abs(int(Inches(box[key])) - value) <= 1
                for key, value in zip(("x", "y", "w", "h"), frame)
            )
        except (KeyError, TypeError, ValueError, OverflowError):
            # Optional unavailable images may have incomplete/non-finite boxes.
            return False

    photo = _weekly_slot(document, "photo", "photo_grid")
    if photo is None or not matches(photo.get("bbox"), (1004925, 2009851, 2971800, 3638397)):
        return document
    rendered = copy.deepcopy(document)
    box = photo["bbox"]
    clear_right = (int(Inches(box["x"])) + int(Inches(box["w"]))
                   + int(Pt(_status_ring_pt())) + int(Inches(.06)) + 1)
    # Move both parts together, preserving their relative positions and sizes.
    accents = [element for element in rendered.get("elements", [])
               if element.get("type") == "image" and any(
                   matches(element.get("bbox"), frame) for frame in (
                       (3857853, 2252167, 435254, 572414),
                       (4095597, 1909267, 197510, 259689),
                   ))]
    if accents:
        shift = max(0, clear_right - min(int(Inches(e["bbox"]["x"])) for e in accents))
        for element in accents:
            element["bbox"]["x"] += shift / 914400
    return rendered


def _media_node_target(media):
    """Shape id a ``p:video`` / ``p:audio`` media node plays, or ``None``."""
    from pptx.oxml.ns import qn

    node = media.find(qn("p:cMediaNode"))
    target = node.find(qn("p:tgtEl")) if node is not None else None
    sp_tgt = target.find(qn("p:spTgt")) if target is not None else None
    return sp_tgt.get("spid") if sp_tgt is not None else None


def _dedupe_media_nodes(timing):
    """Leave exactly one ``p:video`` / ``p:audio`` media node per media shape.

    python-pptx writes a default ``<p:cMediaNode vol="80000">`` for every
    ``add_movie``; our own timing adds a second node for the same shape, and a
    slideshow then does not run the movie.  Keep our ``showWhenStopped`` node;
    when none has it, keep the latest one.  Safe to run any number of times.
    """
    from pptx.oxml.ns import qn

    groups = {}
    for media in timing.iter(qn("p:video"), qn("p:audio")):
        spid = _media_node_target(media)
        if spid is not None:
            groups.setdefault((media.tag, spid), []).append(media)
    for nodes in groups.values():
        if len(nodes) < 2:
            continue
        keep = next((node for node in reversed(nodes)
                     if node.find(qn("p:cMediaNode")).get("showWhenStopped") == "1"), nodes[-1])
        for node in nodes:
            if node is not keep:
                node.getparent().remove(node)


def _action_targets(action):
    """``(command, shape id)`` pairs one main-sequence action fires."""
    from pptx.oxml.ns import qn

    return {(command.get("cmd"), target.get("spid"))
            for command in action.iter(qn("p:cmd")) for target in command.iter(qn("p:spTgt"))}


def _merge_slide_timing(slide, incoming):
    """Add a movie timing tree without dropping existing movie playback.

    Each movie ends with one media node and one ``playFrom`` action: the merge
    can be repeated, and python-pptx's default media node for a shape is
    replaced by the incoming one instead of sitting beside it.
    """
    from pptx.oxml.ns import qn

    existing = slide._element.find(qn("p:timing"))
    if existing is None:
        slide._element.append(incoming)
        _dedupe_media_nodes(incoming)
        return
    try:
        _merge_into_existing_timing(existing, incoming)
    finally:
        _dedupe_media_nodes(existing)


def _merge_into_existing_timing(existing, incoming):
    from pptx.oxml.ns import qn

    used_ids = [
        int(node.get("id"))
        for node in existing.iter(qn("p:cTn"))
        if (node.get("id") or "").isdigit()
    ]
    next_id = max(used_ids, default=0)
    for node in incoming.iter(qn("p:cTn")):
        next_id += 1
        node.set("id", str(next_id))

    def child_timing(timing):
        tn_list = timing.find(qn("p:tnLst"))
        par = tn_list.find(qn("p:par")) if tn_list is not None else None
        root = par.find(qn("p:cTn")) if par is not None else None
        return root.find(qn("p:childTnLst")) if root is not None else None

    old_children = child_timing(existing)
    new_children = child_timing(incoming)
    if old_children is None or new_children is None:
        return
    old_sequence = old_children.find(qn("p:seq"))
    for node in list(new_children):
        if node.tag != qn("p:seq") or old_sequence is None:
            old_children.append(copy.deepcopy(node))
            continue
        old_ctn = old_sequence.find(qn("p:cTn"))
        new_ctn = node.find(qn("p:cTn"))
        old_actions = old_ctn.find(qn("p:childTnLst")) if old_ctn is not None else None
        new_actions = new_ctn.find(qn("p:childTnLst")) if new_ctn is not None else None
        if old_actions is None or new_actions is None:
            old_children.append(copy.deepcopy(node))
        else:
            present = set()
            for action in old_actions:
                present |= _action_targets(action)
            for action in list(new_actions):
                targets = _action_targets(action)
                if targets and targets <= present:
                    continue  # this movie already starts here
                old_actions.append(copy.deepcopy(action))
                present |= targets


def _set_autoplay_without_replacing_existing_timing(slide, movie_shape):
    """Use the established PowerPoint autoplay XML while retaining other media."""
    from pptx.oxml.ns import qn

    previous = copy.deepcopy(slide._element.find(qn("p:timing")))
    _set_video_autoplay(slide, movie_shape)
    incoming = slide._element.find(qn("p:timing"))
    if previous is None or incoming is None:
        return
    slide._element.remove(incoming)
    _merge_slide_timing(slide, previous)
    _merge_slide_timing(slide, incoming)


def _weekly_slot(doc, name, kind, index=0):
    """Use canonical slot names; retain position-only legacy layouts as fallback."""
    slots = doc.get("slots", [])
    named = next((slot for slot in slots if slot.get("name") == name and slot.get("kind") == kind), None)
    if named is not None:
        return named
    unnamed = [slot for slot in slots if slot.get("kind") == kind and not slot.get("name")]
    return unnamed[index] if index < len(unnamed) else None


def _normalise_weekly_media_slot(slot):
    """Return Weekly media metadata with safe persisted-layout defaults.

    Older saved masters predate these fields, and JSON ``null`` bypasses
    ``dict.get(..., default)``.  Never mutate the saved layout while making
    its optional member-media window renderable.
    """
    normalised = dict(slot)
    if normalised.get("mediaFit") not in ("contain", "cover"):
        normalised["mediaFit"] = "contain"
    if normalised.get("mediaType") is None:
        normalised["mediaType"] = "video"
    return normalised


def _weekly_media_bbox(doc, slots):
    slot = _weekly_slot(doc, "product_media", "photo_grid", 1)
    if slot is not None:
        slot = _normalise_weekly_media_slot(slot)
        return slot["bbox"], slot["mediaFit"]

    # Old documents have no product-media region. Derive a bounded temporary
    # box from their identity fields; do not rewrite their stored document.
    name = slots.get("name")
    company = slots.get("company")
    next_presenter = slots.get("next_presenter")
    if name is None:
        return None, "contain"
    box = name["bbox"]
    x = max(0.0, box["x"])
    right = min(13.333, x + box["w"])
    top = max(0.0, (company or name)["bbox"]["y"] + (company or name)["bbox"]["h"] + 0.1)
    bottom = min(7.5, next_presenter["bbox"]["y"] - 0.1) if next_presenter else 6.2
    if right <= x or bottom - top < 0.4:
        return None, "contain"
    return {"x": x, "y": top, "w": right - x, "h": min(2.4, bottom - top)}, "contain"


_DIRECT_MEMBER_SLOT_KINDS = {
    "title": "title",
    "photo": "photo_grid",
    "name": "names",
    "business_type": "body",
    "company": "body",
    "next_presenter": "body",
    "timer": "body",
    "referrals": "body",
    "one_to_ones": "body",
    "ceus": "body",
    "member_intro_media": "photo_grid",
    "video_path": "photo_grid",
    "company_logo": "photo_grid",
}


def _direct_member_slot(document, name):
    """Return only an explicit named slot; never infer a one-member master."""
    expected_kind = _DIRECT_MEMBER_SLOT_KINDS[name]
    matches = [slot for slot in document.get("slots", [])
               if slot.get("name") == name and slot.get("kind") == expected_kind]
    if len(matches) > 1:
        raise ValueError("duplicate selected member-master slot")
    return matches[0] if matches else None


def _selected_member_master_slots(template_key, document):
    """Return a complete direct-master contract, or ``None`` for legacy.

    A partial recovered layout is not allowed to silently suppress member
    fields.  The caller then uses the source renderer unchanged until an
    administrator attaches a complete dedicated master.
    """
    if template_key not in ("weekly_presentation", "referrals_testimonials"):
        return None
    names = ["title", "photo", "name", "business_type", "company", "next_presenter", "timer"]
    if template_key == "referrals_testimonials":
        names.extend(["referrals", "one_to_ones", "ceus"])
    slots = {name: _direct_member_slot(document, name) for name in _DIRECT_MEMBER_SLOT_KINDS}
    if any(slots[name] is None for name in names):
        return None
    return slots


# Direct member slots normally never render smaller than this. If the rendered
# slot cannot contain wrapped text at this size, the fitter may use smaller
# sizes down to the absolute preservation floor rather than truncate text.
_MIN_MEMBER_FONT_PT = 8
_ABSOLUTE_MIN_MEMBER_FONT_PT = 1
_TEXT_LINE_HEIGHT = 1.10

# The measured width is held back by this fraction of the usable slot width, so PowerPoint never wraps text
# the model says fits. The model sums unkerned font advances; PowerPoint lays out hinted advances, and a
# string that fits its box by 0.1 % (slide 114, "Dream Buildcon" 46 pt Arial, 4.545 in in a 4.55 in box)
# wrapped into the line above. R5 item 13.
_WIDTH_SAFETY_FRACTION = 0.01

# Glyph advances for the four faces the master editor offers (Calibri and Arial,
# Regular and Bold), in 1/2048 em, read from each font's ``hmtx`` table (the
# metric-compatible Carlito and Liberation Sans advance identically). Columns:
# Calibri Regular, Calibri Bold, Arial Regular, Arial Bold. Widths are summed per
# character, so a wide M/W and a narrow i/l are measured as they render, before a
# size is selected. Any other family is measured as Arial.
#
# Pair kerning is deliberately not modelled: it narrows real text (Calibri Bold
# narrows "Dr. Kathan Talsania" by 2.3%) and not every renderer applies it, so the
# plain sum is the safe width. Checked against native PowerPoint on 597 real
# Weekly/R&T strings, the size chosen from this sum is never larger than the
# largest size PowerPoint keeps on one line (568 exact, 29 one point smaller).
_ADVANCE_UNITS_PER_EM = 2048
_GLYPH_ADVANCE_FACES = (("calibri", False), ("calibri", True), ("arial", False), ("arial", True))
_GLYPH_ADVANCES = {
    ' ': ( 463,  463,  569,  569),
    '!': ( 667,  667,  569,  682),
    '"': ( 821,  898,  727,  971),
    '#': (1020, 1020, 1139, 1139),
    '$': (1038, 1038, 1139, 1139),
    '%': (1464, 1493, 1821, 1821),
    '&': (1397, 1443, 1366, 1479),
    "'": ( 452,  478,  391,  487),
    '(': ( 621,  638,  682,  682),
    ')': ( 621,  638,  682,  682),
    '*': (1020, 1020,  797,  797),
    '+': (1020, 1020, 1196, 1196),
    ',': ( 511,  528,  569,  569),
    '-': ( 627,  627,  682,  682),
    '.': ( 517,  547,  569,  569),
    '/': ( 791,  880,  569,  569),
    '0': (1038, 1038, 1139, 1139),
    '1': (1038, 1038, 1139, 1139),
    '2': (1038, 1038, 1139, 1139),
    '3': (1038, 1038, 1139, 1139),
    '4': (1038, 1038, 1139, 1139),
    '5': (1038, 1038, 1139, 1139),
    '6': (1038, 1038, 1139, 1139),
    '7': (1038, 1038, 1139, 1139),
    '8': (1038, 1038, 1139, 1139),
    '9': (1038, 1038, 1139, 1139),
    ':': ( 548,  565,  569,  682),
    ';': ( 548,  565,  569,  682),
    '<': (1020, 1020, 1196, 1196),
    '=': (1020, 1020, 1196, 1196),
    '>': (1020, 1020, 1196, 1196),
    '?': ( 949,  949, 1139, 1251),
    '@': (1831, 1840, 2079, 1997),
    'A': (1185, 1241, 1366, 1479),
    'B': (1114, 1148, 1366, 1479),
    'C': (1092, 1084, 1479, 1479),
    'D': (1260, 1291, 1479, 1479),
    'E': (1000,  999, 1366, 1366),
    'F': ( 941,  940, 1251, 1251),
    'G': (1292, 1305, 1593, 1593),
    'H': (1276, 1292, 1479, 1479),
    'I': ( 516,  546,  569,  569),
    'J': ( 653,  678, 1024, 1139),
    'K': (1064, 1120, 1366, 1479),
    'L': ( 861,  866, 1139, 1251),
    'M': (1751, 1790, 1706, 1706),
    'N': (1322, 1349, 1479, 1479),
    'O': (1356, 1385, 1593, 1593),
    'P': (1058, 1090, 1366, 1366),
    'Q': (1378, 1405, 1593, 1593),
    'R': (1112, 1153, 1479, 1479),
    'S': ( 941,  968, 1366, 1366),
    'T': ( 998, 1014, 1251, 1251),
    'U': (1314, 1337, 1479, 1479),
    'V': (1162, 1211, 1366, 1366),
    'W': (1822, 1856, 1933, 1933),
    'X': (1063, 1128, 1366, 1366),
    'Y': ( 998, 1064, 1366, 1366),
    'Z': ( 959,  979, 1251, 1251),
    '[': ( 628,  665,  569,  682),
    '\\': ( 791,  880,  569,  569),
    ']': ( 628,  665,  569,  682),
    '^': (1020, 1020,  961, 1196),
    '_': (1020, 1020, 1139, 1139),
    '`': ( 596,  615,  682,  682),
    'a': ( 981, 1011, 1139, 1139),
    'b': (1076, 1099, 1139, 1251),
    'c': ( 866,  857, 1024, 1139),
    'd': (1076, 1099, 1139, 1251),
    'e': (1019, 1031, 1139, 1139),
    'f': ( 625,  648,  569,  682),
    'g': ( 964,  971, 1139, 1251),
    'h': (1076, 1099, 1139, 1251),
    'i': ( 470,  503,  455,  569),
    'j': ( 490,  523,  455,  569),
    'k': ( 931,  983, 1024, 1139),
    'l': ( 470,  503,  455,  569),
    'm': (1636, 1666, 1706, 1821),
    'n': (1076, 1099, 1139, 1251),
    'o': (1080, 1101, 1139, 1251),
    'p': (1076, 1099, 1139, 1251),
    'q': (1076, 1099, 1139, 1251),
    'r': ( 714,  728,  682,  797),
    's': ( 801,  817, 1024, 1139),
    't': ( 686,  710,  569,  682),
    'u': (1076, 1099, 1139, 1251),
    'v': ( 925,  969, 1024, 1139),
    'w': (1464, 1526, 1479, 1593),
    'x': ( 887,  941, 1024, 1139),
    'y': ( 927,  970, 1024, 1139),
    'z': ( 809,  814, 1024, 1024),
    '{': ( 644,  704,  684,  797),
    '|': ( 943,  973,  532,  573),
    '}': ( 644,  704,  684,  797),
    '~': (1020, 1020, 1196, 1196),
    "\u00a0": ( 463,  463,  569,  569),
    "\u00b0": ( 694,  701,  819,  819),
    "\u00a9": (1709, 1709, 1509, 1509),
    "\u00ae": (1038, 1038, 1509, 1509),
    "\u2122": (1444, 1475, 2048, 2048),
    "\u00b7": ( 517,  548,  682,  682),
    "\u00d7": (1020, 1020, 1196, 1196),
    "\u2013": (1020, 1020, 1139, 1139),
    "\u2014": (1854, 1854, 2048, 2048),
    "\u2018": ( 511,  528,  455,  569),
    "\u2019": ( 511,  528,  455,  569),
    "\u201c": ( 857,  891,  682, 1024),
    "\u201d": ( 857,  891,  682, 1024),
    "\u2022": (1020, 1020,  717,  717),
    "\u2026": (1414, 1457, 2048, 2048),
    "\u20b9": (1038, 1038, 1139, 1139),
}
# A character outside the table is measured as its unaccented base letter
# (U+00E9 as "e"); combining marks and zero-width format characters take no
# space; anything else (other scripts) gets a generic, slightly generous advance.
_UNKNOWN_ADVANCE_EM = 0.6

_MEMBER_FONT_WIDTHS = {
    face: {char: row[column] / _ADVANCE_UNITS_PER_EM for char, row in _GLYPH_ADVANCES.items()}
    for column, face in enumerate(_GLYPH_ADVANCE_FACES)
}


def _glyph_advance_em(widths, char):
    advance = widths.get(char)
    if advance is not None:
        return advance
    if unicodedata.category(char) in ("Mn", "Me", "Cf"):
        return 0.0
    return widths.get(unicodedata.normalize("NFD", char)[0], _UNKNOWN_ADVANCE_EM)


def _member_width_in(text, point_size, family, bold):
    family_key = (family or "Arial").strip().lower()
    widths = _MEMBER_FONT_WIDTHS.get((family_key, bool(bold)))
    if widths is None:
        widths = _MEMBER_FONT_WIDTHS[("arial", bool(bold))]
    advance = sum(_glyph_advance_em(widths, char) for char in str(text))
    return advance * point_size / 72


def _wrapped_line_count(text, point_size, width_in, family, bold):
    """Estimate normal word wrapping without breaking a word or truncating it."""
    if not text:
        return 1
    lines = 1
    current = ""
    for word in str(text).split(" "):
        candidate = word if not current else current + " " + word
        if current and _member_width_in(candidate, point_size, family, bold) > width_in:
            lines += 1
            current = word
        else:
            current = candidate
    return lines


def _slot_insets(text_frame):
    if not isinstance(text_frame, dict) or text_frame.get("unit") != "in":
        return 0, 0, 0, 0
    return tuple(float(text_frame.get(name, 0) or 0) for name in (
        "marginLeft", "marginRight", "marginTop", "marginBottom",
    ))


def _measure_family(declared_family):
    """The family text is MEASURED in.

    Fonts are replaced after the deck is built, so in BASE_LAYOUT with a theme
    ``fontFamily`` the text renders in the theme font and must be measured in it.
    Everywhere else (LEGACY, or no theme font) the slot's declared family is kept.
    """
    theme = current_chapter_theme()
    theme_font = theme.get("fontFamily") if theme else None
    if isinstance(theme_font, str) and theme_font.strip():
        return theme_font.strip()
    return declared_family


def _fit_member_size(text, max_pt, slot_width_in, field, template_key="weekly_presentation",
                     *, font_family="Arial", bold=False, slot_height_in=None,
                     text_frame=None, max_lines=None):
    """Return the largest point size (<= ``max_pt``) at which ``text`` fits.

    Measured advances use the slot's font family and boldness rather than a
    character-count ladder (the theme font instead, in BASE_LAYOUT with a theme
    ``fontFamily``: see ``_measure_family``). Insets are removed before fitting.
    Wrapped text must fit the usable slot height; if it cannot at the documented
    8pt floor, preserve every character by shrinking as far as the 1pt fallback.
    """
    font_family = _measure_family(font_family)
    if not text or slot_width_in is None or slot_width_in <= 0 or max_pt <= 0:
        return max_pt
    left, right, top, bottom = _slot_insets(text_frame)
    available_width = max(0, slot_width_in - left - right) * (1 - _WIDTH_SAFETY_FRACTION)
    if available_width <= 0:
        return _ABSOLUTE_MIN_MEMBER_FONT_PT
    largest = max(_MIN_MEMBER_FONT_PT, int(round(max_pt)))
    if slot_height_in is None:
        for point_size in range(largest, _MIN_MEMBER_FONT_PT - 1, -1):
            if _member_width_in(text, point_size, font_family, bold) <= available_width:
                return point_size
        return _MIN_MEMBER_FONT_PT

    available_height = max(0, slot_height_in - top - bottom)
    for point_size in range(largest, _MIN_MEMBER_FONT_PT - 1, -1):
        if (
            _member_width_in(text, point_size, font_family, bold) <= available_width
            and point_size * _TEXT_LINE_HEIGHT / 72 <= available_height
        ):
            return point_size

    # Retain the established one-line preference. Only when no documented-size
    # one-line fit exists do we choose the largest wrapped size that fits both
    # dimensions, continuing below 8pt to preserve text in undersized slots.
    words = str(text).split(" ")
    for point_size in range(_MIN_MEMBER_FONT_PT, _ABSOLUTE_MIN_MEMBER_FONT_PT - 1, -1):
        lines = _wrapped_line_count(text, point_size, available_width, font_family, bold)
        tallest_line_fits = point_size * _TEXT_LINE_HEIGHT / 72 <= available_height
        widest_word_fits = all(
            _member_width_in(word, point_size, font_family, bold) <= available_width
            for word in words
        )
        if (
            tallest_line_fits and widest_word_fits
            and (max_lines is None or lines <= max_lines)
            and lines * point_size * _TEXT_LINE_HEIGHT / 72 <= available_height
        ):
            return point_size

    # An empty/invalid geometric slot cannot contain text at any point size.
    # Keep the complete value at the absolute floor instead of truncating it.
    return _ABSOLUTE_MIN_MEMBER_FONT_PT


# --- text spacing (R5 item 1) -----------------------------------------------------------------------------
# PowerPoint's own text bounds (TextRange.BoundTop/BoundHeight) are a line box of 1.2 x the point size for
# Arial and 1.22 x for Calibri; the larger is used so a measured block is never shorter than PowerPoint's.
_BOUND_LINE_HEIGHT = 1.22
# Stacked text blocks keep this much clear between them (0.06 in inside the bottom of one slot plus 0.06 in
# inside the top of the next). The owner's floor, checked on PowerPoint's bounds, is 0.10 in.
_TEXT_BLOCK_GAP_IN = 0.12
# A text slot keeps this much clear horizontally from the neighbouring text slot (R&T stat numbers).
_NEIGHBOUR_CLEAR_IN = 0.10
# Right content edge of the LT20 sample layouts (x 5.104 + 6.771): Weekly slots extend to it when the member
# has no media for the side window (R5 item 2).
_LT20_CONTENT_RIGHT_IN = 11.875
_SLIDE_HEIGHT_IN = 7.5


def _member_block_height(entry):
    """PowerPoint-bound height of an entry's text at its current size and (widened) width."""
    left, right, _top, _bottom = _slot_insets(entry["slot"].get("textFrame"))
    usable = max(0.0, entry["w"] - left - right) * (1 - _WIDTH_SAFETY_FRACTION)
    lines = _wrapped_line_count(entry["text"], entry["size"], usable, _measure_family(entry["family"]), entry["bold"])
    return lines * entry["size"] * _BOUND_LINE_HEIGHT / 72


def _natural_block_top(entry):
    """Where PowerPoint puts the text block inside the slot box for the slot's anchor."""
    bbox = entry["slot"]["bbox"]
    _left, _right, top_inset, bottom_inset = _slot_insets(entry["slot"].get("textFrame"))
    inner_top = bbox["y"] + top_inset
    inner_bottom = bbox["y"] + bbox["h"] - bottom_inset
    anchor = entry["slot"].get("verticalAlign", "middle")
    if anchor == "top":
        return inner_top
    if anchor == "bottom":
        return inner_bottom - entry["height"]
    return (inner_top + inner_bottom) / 2 - entry["height"] / 2


def _set_entry_size(entry, size):
    entry["size"] = size
    entry["height"] = _member_block_height(entry)
    entry["natural_top"] = _natural_block_top(entry)


def _separate_blocks(entries, obstacles):
    """Move text blocks apart until neighbours are ``_TEXT_BLOCK_GAP_IN`` clear.

    Returns ``(clear, stuck)``: whether every pair is clear, and the entries still too close if not.
    Blocks that overlap horizontally are ordered by their natural centre. A pair that is too close is pushed
    apart in proportion to the room each has to move (the slide edges and the fixed obstacles bound them).
    """
    blocks = [{"entry": e, "x0": e["x"], "x1": e["x"] + e["w"], "top": e["natural_top"], "h": e["height"],
               "fixed": False} for e in entries]
    blocks += [{"entry": None, "x0": o["x0"], "x1": o["x1"], "top": o["y0"], "h": o["y1"] - o["y0"], "fixed": True}
               for o in obstacles]
    blocks.sort(key=lambda b: b["top"] + b["h"] / 2)

    def related(upper, lower):
        if upper["fixed"] and lower["fixed"]:
            return False
        return min(upper["x1"], lower["x1"]) - max(upper["x0"], lower["x0"]) > 0

    for _ in range(200):
        moved = False
        for i, upper in enumerate(blocks):
            for lower in blocks[i + 1:]:
                if not related(upper, lower):
                    continue
                gap = lower["top"] - (upper["top"] + upper["h"])
                if gap >= _TEXT_BLOCK_GAP_IN - 1e-6:
                    continue
                room_up = 0.0 if upper["fixed"] else max(0.0, upper["top"])
                room_down = 0.0 if lower["fixed"] else max(0.0, _SLIDE_HEIGHT_IN - lower["top"] - lower["h"])
                total = room_up + room_down
                if total <= 1e-9:
                    continue
                move = min(_TEXT_BLOCK_GAP_IN - gap, total)
                upper["top"] -= move * room_up / total
                lower["top"] += move * room_down / total
                moved = True
        if not moved:
            break
    clear = True
    stuck = set()
    for i, upper in enumerate(blocks):
        for lower in blocks[i + 1:]:
            if related(upper, lower) and lower["top"] - (upper["top"] + upper["h"]) < _TEXT_BLOCK_GAP_IN - 0.005:
                clear = False
                stuck.update(id(b["entry"]) for b in (upper, lower) if b["entry"] is not None)
    for block in blocks:
        if block["entry"] is not None:
            block["entry"]["final_top"] = block["top"]
    return clear, stuck


def _plan_member_text(template_key, entries, obstacles, *, widen_to=None, widen_before=None,
                      keep_out=None):
    """Size, width and vertical position of the fitted member text slots (name, category, company, next presenter).

    Each text keeps the largest measured size that fits its slot; slots that sit closer than the text-block gap
    (the saved LT20 masters overlap or abut) have their blocks moved apart, and only when there is no room left
    do the largest texts step down. Nothing is truncated. A slot whose block does not move is rendered exactly
    as its master draws it.
    """
    for entry in entries:
        bbox = entry["slot"]["bbox"]
        x, width = bbox["x"], bbox["w"]
        if widen_to is not None and widen_before is not None and x + width <= widen_before + 0.01 and widen_to - x > width:
            width = widen_to - x
        if keep_out is not None:
            vertically_overlaps = (
                bbox["y"] < keep_out["y"] + keep_out["h"]
                and bbox["y"] + bbox["h"] > keep_out["y"]
            )
            clear_right = keep_out["x"] - _NEIGHBOUR_CLEAR_IN
            if vertically_overlaps and x < clear_right < x + width:
                width = clear_right - x
        for other in obstacles:
            if (other["kind"] == "stat" and other["y1"] > bbox["y"] and other["y0"] < bbox["y"] + bbox["h"]
                    and x <= other["x0"] < x + width + _NEIGHBOUR_CLEAR_IN
                    and other["x0"] - _NEIGHBOUR_CLEAR_IN - x > 0):
                width = min(width, other["x0"] - _NEIGHBOUR_CLEAR_IN - x)
        entry["x"], entry["w"] = x, width
        _set_entry_size(entry, _fit_member_size(
            entry["text"], entry["cap"], width, entry["field"], entry["template_key"],
            font_family=entry["family"], bold=entry["bold"], slot_height_in=bbox.get("h"),
            text_frame=entry["slot"].get("textFrame"),
        ))
    for _ in range(200):
        clear, stuck = _separate_blocks(entries, obstacles)
        if clear:
            break
        shrinkable = [e for e in entries if id(e) in stuck and e["size"] > _MIN_MEMBER_FONT_PT]
        if not shrinkable:
            break
        biggest = max(shrinkable, key=lambda e: e["height"])
        _set_entry_size(biggest, biggest["size"] - 1)
    return entries


def _member_text_entry(template_key, binding, text, slot, fallback_font, field):
    font = dict(slot.get("defaultFont", fallback_font))
    return {"template_key": template_key, "binding": binding, "text": text, "slot": slot, "font": font,
            "field": field, "family": font.get("family", "Arial"), "bold": font.get("weight", 400) >= 600,
            "cap": font.get("size", 16)}


def _render_member_text_entry(slide, entry):
    slot, bbox = entry["slot"], dict(entry["slot"]["bbox"])
    bbox["x"], bbox["w"] = entry["x"], entry["w"]
    vertical = slot.get("verticalAlign", "middle")
    if abs(entry["final_top"] - entry["natural_top"]) > 0.002:
        _left, _right, top_inset, bottom_inset = _slot_insets(slot.get("textFrame"))
        bbox["y"] = entry["final_top"] - top_inset
        bbox["h"] = entry["height"] + top_inset + bottom_inset
        vertical = "top"
    font = dict(entry["font"])
    font["size"] = entry["size"]
    payload = {"bbox": bbox, "text": entry["text"], "font": font, "align": slot.get("align", "left"),
               "verticalAlign": vertical}
    if "textFrame" in slot:
        payload["textFrame"] = slot["textFrame"]
    start = len(slide.shapes)
    _render_text(slide, payload)
    bind_new_shapes(slide, entry["binding"], start)


def _render_direct_member_text(slide, binding_name, value, slot, fallback_font, *, prefix="",
                               fit=None):
    """Render one member text slot.  ``fit`` is ``(template_key, field)`` for
    slots whose size shrinks to fit the slot width (never truncating)."""
    if value is None or value == "":
        return
    start = len(slide.shapes)
    font = slot.get("defaultFont", fallback_font)
    text = prefix + str(value)
    if fit is not None:
        font = dict(font)
        font["size"] = _fit_member_size(
            text, font.get("size", 16), slot["bbox"]["w"], fit[1], fit[0],
            font_family=font.get("family", "Arial"), bold=font.get("weight", 400) >= 600,
            slot_height_in=slot["bbox"].get("h"), text_frame=slot.get("textFrame"),
        )
    payload = {
        "bbox": slot["bbox"],
        "text": text,
        "font": font,
        "align": slot.get("align", "left"),
        "verticalAlign": slot.get("verticalAlign", "middle"),
    }
    if "textFrame" in slot:
        payload["textFrame"] = slot["textFrame"]
    _render_text(slide, payload)
    bind_new_shapes(slide, binding_name, start)


def _render_direct_stat(slide, binding_name, value, label, slot, fallback_font):
    """Render a stat as one editable text slot: value line, then label line.

    The value uses the slot's ``defaultFont`` and the label its ``labelFont``;
    either falls back to ``fallback_font`` so an unstyled master is unchanged.
    The shape text stays ``"<value>\\n<label>"``.
    """
    start = len(slide.shapes)
    value_font = slot.get("defaultFont", fallback_font)
    payload = {
        "bbox": slot["bbox"],
        "text": f"{value}\n{label}",
        "font": value_font,
        "labelFont": slot.get("labelFont", value_font),
        "align": slot.get("align", "left"),
        "verticalAlign": slot.get("verticalAlign", "middle"),
    }
    if "textFrame" in slot:
        payload["textFrame"] = slot["textFrame"]
    _render_text(slide, payload)
    bind_new_shapes(slide, binding_name, start)


def render_selected_member_master(prs, template_key, data, document, asset_lookup=None):
    """Render a complete named Weekly/R&T master without source geometry.

    Returns ``False`` before creating a slide when the selected document is
    partial. Optional product media never changes a complete selected master.
    This is the guarded hand-off to
    the exact legacy source renderer for recovered and incomplete masters.
    """
    asset_lookup = asset_lookup or {}
    slots = _selected_member_master_slots(template_key, document)
    if slots is None:
        return False
    document = _member_ring_document(document, data)
    slots = _selected_member_master_slots(template_key, document)
    is_fff = template_key == "referrals_testimonials" and data.get("__unit") == "fff"
    # Approved profile media belongs only on Weekly Presentation cards.  R&T
    # may expose a similarly named layout slot, but its scorecard must remain
    # media-free even if an upstream payload still carries those fields.
    has_requested_media = template_key == "weekly_presentation" and bool(
        data.get("productServiceVideo") or data.get("productPhotos") or data.get("video_path")
    )
    media_slot = slots["member_intro_media"] or slots["video_path"]
    if media_slot is not None:
        media_slot = _normalise_weekly_media_slot(media_slot)

    slide = prs.slides.add_slide(prs.slide_layouts[11])
    render_chrome(slide, document, asset_lookup)
    title_default = "Weekly Presentation" if template_key == "weekly_presentation" else "Referrals & Testimonials"
    text_font = {"family": "Calibri", "size": 24, "weight": 400, "color": "#222222"}
    _render_direct_member_text(slide, "title", data.get("title", title_default), slots["title"],
                               {"family": "Calibri", "size": 30, "weight": 700, "color": "#C8102E"})

    photo = slots["photo"]
    photo_box = photo["bbox"]
    photo_start = len(slide.shapes)
    picture = _add_rounded_photo(
        slide, data.get("photo", ""), Inches(photo_box["x"]), Inches(photo_box["y"]),
        Inches(photo_box["w"]), Inches(photo_box["h"]), ring_color_hex=data.get("photo_ring_color"), ring_pt=_status_ring_pt(),
        crop_x=data.get("photo_crop_x"), crop_y=data.get("photo_crop_y"), crop_zoom=data.get("photo_crop_zoom"),
    )
    if picture is not None:
        apply_photo_shape(picture, photo.get("photoShape", "pill"), photo.get("cornerRadius"))
    if picture and photo.get("borderColor") and not _has_lt20_status_ring(data):
        picture.line.color.rgb = _hex_to_rgb(photo["borderColor"])
    if picture and photo.get("borderWidth") is not None and not _has_lt20_status_ring(data):
        picture.line.width = Pt(photo["borderWidth"])
    bind_new_shapes(slide, "photo", photo_start)

    # Resolve the member's media first: whether it exists decides how wide the Weekly text slots may be.
    media_box = None
    video_path = ""
    prepared = None
    pad_color = _resolve_intro_pad_color(media_slot, document)
    if media_slot and has_requested_media and not is_fff:
        media_box = media_slot["bbox"]
        timer = int(data.get("timer", 30 if template_key == "weekly_presentation" else 15))
        prepared = _resolve_intro(data, timer, media_box, media_slot["mediaFit"], pad_color)
        video_path = prepared or data.get("video_path", "")
    has_media = bool(video_path and os.path.isfile(video_path))

    entries = []
    name_font = {"family": "Calibri", "size": 32, "weight": 700, "color": "#C8102E"}
    if data.get("name"):
        entries.append(_member_text_entry(template_key, "name", data["name"], slots["name"], name_font, "name"))
    if not is_fff:
        category = data.get("business_type", "")
        if ">" in category:
            category = category.split(">")[-1].strip()
        if category:
            entries.append(_member_text_entry(template_key, "business_type", category, slots["business_type"],
                                              text_font, "business_type"))
        if data.get("company"):
            entries.append(_member_text_entry(template_key, "company", data["company"], slots["company"],
                                              text_font, "company"))
    if data.get("next_presenter"):
        entries.append(_member_text_entry(template_key, "next_presenter", "Next Presenter – " + data["next_presenter"],
                                          slots["next_presenter"], text_font, "next_presenter"))
    obstacles = []
    title_box = slots["title"]["bbox"]
    obstacles.append({"kind": "title", "x0": title_box["x"], "x1": title_box["x"] + title_box["w"],
                      "y0": title_box["y"], "y1": title_box["y"] + title_box["h"]})
    if template_key == "referrals_testimonials" and not is_fff:
        for field in ("referrals", "one_to_ones", "ceus"):
            box = slots[field]["bbox"]
            obstacles.append({"kind": "stat", "x0": box["x"], "x1": box["x"] + box["w"],
                              "y0": box["y"], "y1": box["y"] + box["h"]})
    # BASE_LAYOUT Weekly: with no media the side window stays empty, so the text uses the full sample width.
    widen = (template_key == "weekly_presentation" and media_slot is not None and not has_media
             and current_chapter_theme() is not None)
    _plan_member_text(template_key, entries, obstacles,
                      widen_to=_LT20_CONTENT_RIGHT_IN if widen else None,
                      widen_before=media_slot["bbox"]["x"] if widen else None,
                      keep_out=media_box if template_key == "weekly_presentation" and has_media else None)
    for entry in entries:
        _render_member_text_entry(slide, entry)

    if template_key == "referrals_testimonials" and not is_fff:
        stat_slots = {
            "one_to_ones": slots["referrals"],
            "referrals": slots["one_to_ones"],
            "ceus": slots["ceus"],
        }
        for field, label in (("one_to_ones", "1-2-1s"), ("referrals", "Referrals"), ("ceus", "CEUs")):
            value = data.get(field, "—")
            _render_direct_stat(slide, field, value, label, stat_slots[field], text_font)

    if has_media:
        media_start = len(slide.shapes)
        _add_slot_movie(slide, video_path, media_box, prepare_intro_poster(video_path, _INTRO_CACHE_DIR), pad_color)
        bind_new_shapes(slide, "member_intro_media" if prepared else "video_path", media_start)
    # Product media is optional. A stale upload reference must not add an
    # ``Image not found`` card beside an otherwise valid member slide.
    # The member portrait's intentional No Photo fallback is independent.

    if (data.get("show_timer") or data.get("showTimer")) and not is_fff:
        timer = int(data.get("timer", 30 if template_key == "weekly_presentation" else 15))
        timer_box = slots["timer"]["bbox"]
        timer_start = len(slide.shapes)
        _add_countdown_badge(
            slide, timer, Inches(timer_box["x"]), Inches(timer_box["y"]),
            Inches(timer_box["w"]), Inches(timer_box["h"]),
            audio_mode="silent",
            audio_file=data.get("audio_file"),
        )
        bind_new_shapes(slide, "timer", timer_start)
    return True


def _resolve_intro_pad_color(media_slot=None, document=None):
    if media_slot and media_slot.get("mediaBackground"):
        return media_slot["mediaBackground"]
    if document and isinstance(document.get("background"), dict) and document["background"].get("type") == "color" and document["background"].get("value"):
        return document["background"]["value"]
    theme = current_chapter_theme()
    if theme and isinstance(theme.get("palette"), dict) and theme["palette"].get("background"):
        return theme["palette"]["background"]
    return "black"


def _add_slot_movie(slide, path, bbox, poster_path, pad_color=None):
    """Draw a movie and its background letterbox at one saved slot."""
    bg = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        left=Inches(bbox["x"]), top=Inches(bbox["y"]),
        width=Inches(bbox["w"]), height=Inches(bbox["h"]),
    )
    bg.fill.solid()
    if pad_color and isinstance(pad_color, str) and (pad_color.startswith("#") or pad_color.startswith("0x")):
        bg.fill.fore_color.rgb = _hex_to_rgb(pad_color)
    elif pad_color and str(pad_color).lower() == "white":
        bg.fill.fore_color.rgb = RGBColor(255, 255, 255)
    else:
        bg.fill.fore_color.rgb = RGBColor(0, 0, 0)
    bg.line.fill.background()
    movie_x, movie_y, movie_w, movie_h = _video_contain_rect(
        bbox["x"], bbox["y"], bbox["w"], bbox["h"],
        *(_video_display_size(path) or (0, 0)),
    )
    from PIL import Image
    from pptx.parts.image import Image as PptxImage
    from member_intro_media import _hex_or_name_to_rgb
    from theme import _video_poster_dimensions

    resolved_poster = str(poster_path) if poster_path else None
    try:
        if not resolved_poster:
            raise ValueError("missing poster")
        with Image.open(resolved_poster) as poster:
            poster.load()
        # Use the same format checks as add_movie, in addition to pixel decoding.
        PptxImage.from_file(resolved_poster).ext
    except Exception:
        pw, ph = _video_poster_dimensions(movie_w, movie_h)
        resolved_poster = io.BytesIO()
        Image.new("RGB", (pw, ph), _hex_or_name_to_rgb(pad_color or "black")).save(resolved_poster, "PNG")
        resolved_poster.seek(0)

    media_start = len(slide.shapes)
    try:
        movie = slide.shapes.add_movie(
            path,
            left=Inches(movie_x), top=Inches(movie_y),
            width=Inches(movie_w), height=Inches(movie_h),
            mime_type="video/mp4", poster_frame_image=resolved_poster,
        )
    except Exception:
        # Optional media must never remove a member card. Drop any partially
        # inserted movie shapes and retain its readable poster as a still.
        for shape in list(slide.shapes)[media_start:]:
            slide.shapes._spTree.remove(shape._element)
        if hasattr(resolved_poster, "seek"):
            resolved_poster.seek(0)
        log.warning("member movie could not be embedded; using its safe still poster")
        return slide.shapes.add_picture(resolved_poster,
            left=Inches(movie_x), top=Inches(movie_y),
            width=Inches(movie_w), height=Inches(movie_h))
    _set_autoplay_without_replacing_existing_timing(slide, movie)
    return movie


def _render_linked_weekly_slide(prs, data, document, asset_lookup):
    """Render weekly member content against the same resolved doc as export."""
    document = _member_ring_document(document, data)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    render_chrome(slide, document, asset_lookup)
    slots = {
        "title": _weekly_slot(document, "title", "title"),
        "photo": _weekly_slot(document, "photo", "photo_grid"),
        "name": _weekly_slot(document, "name", "names"),
        "category": _weekly_slot(document, "category", "body", 0),
        "company": _weekly_slot(document, "company", "body", 1),
        "next_presenter": _weekly_slot(document, "next_presenter", "body", 2),
    }

    photo = slots["photo"]
    if photo is not None:
        bbox = photo["bbox"]
        picture = _add_rounded_photo(
            slide, data.get("photo", ""), Inches(bbox["x"]), Inches(bbox["y"]),
            Inches(bbox["w"]), Inches(bbox["h"]), ring_color_hex=data.get("photo_ring_color"), ring_pt=_status_ring_pt(),
            crop_x=data.get("photo_crop_x"), crop_y=data.get("photo_crop_y"),
            crop_zoom=data.get("photo_crop_zoom"),
        )
        if picture and photo.get("borderColor") and not _has_lt20_status_ring(data):
            picture.line.color.rgb = _hex_to_rgb(photo["borderColor"])
        if picture and photo.get("borderWidth") is not None and not _has_lt20_status_ring(data):
            picture.line.width = Pt(photo["borderWidth"])

    category = data.get("business_type", "")
    if ">" in category:
        category = category.split(">")[-1].strip()
    values = {
        "title": data.get("title", "Weekly Presentation"),
        "name": data.get("name", ""),
        "category": category,
        "company": data.get("company", ""),
        "next_presenter": f"Next Presenter – {data['next_presenter']}" if data.get("next_presenter") else "",
    }
    default_font = {"family": "Calibri", "size": 24, "weight": 400, "color": "#222222"}
    for name, text in values.items():
        slot = slots[name]
        if slot is None or not text:
            continue
        _render_text(slide, {
            "bbox": slot["bbox"],
            "text": text,
            "font": slot.get("defaultFont", default_font),
            "align": slot.get("align", "left"),
            "verticalAlign": slot.get("verticalAlign", "middle"),
        })

    timer = int(data.get("timer", 30))
    media_bbox, fit = _weekly_media_bbox(document, slots)
    pad_color = _resolve_intro_pad_color(_weekly_slot(document, "product_media", "photo_grid", 1)
                                         or slots.get("member_intro_media") or slots.get("video_path"), document)
    intro_path = _resolve_intro(data, timer, media_bbox, fit, pad_color) if media_bbox else None
    video_path = str(intro_path) if intro_path else data.get("video_path", "")
    if media_bbox and video_path and os.path.isfile(video_path):
        _add_slot_movie(slide, video_path, media_bbox, prepare_intro_poster(video_path, _INTRO_CACHE_DIR), pad_color)
    # Product media is optional. Do not make a stale upload reference look
    # like a broken member card; the explicit portrait No Photo fallback stays
    # visible through _add_rounded_photo.

    if data.get("show_timer") or data.get("showTimer"):
        _add_countdown_badge(
            slide, timer, Inches(11.95), Inches(6.9), Inches(0.65), Inches(0.55),
            audio_mode="silent", audio_file=data.get("audio_file"),
        )
    return slide


def _resolve_intro(data, timer, media_bbox=None, fit="contain", pad_color=None):
    """Pick video_path from uploaded member media (trim/stitch) or fall through."""
    intro = prepare_intro_media(
        member_id=str(data.get('member_id') or data.get('name') or 'unknown'),
        product_service_video=data.get('productServiceVideo') or None,
        product_photos=data.get('productPhotos') or [],
        timer_seconds=timer,
        cache_dir=_INTRO_CACHE_DIR,
        target_width=media_bbox["w"] if media_bbox else None,
        target_height=media_bbox["h"] if media_bbox else None,
        fit=fit,
        pad_color=pad_color or _resolve_intro_pad_color(),
    )
    return str(intro) if intro else ''


def _add_countdown_badge(slide, timer, left, top, width, height,
                         audio_mode='trailing', audio_file=None):
    """Add countdown badge — square video with countdown.
    Video auto-plays on slide entry, stays at 0, doesn't block navigation.

    audio_mode (M36):
      - 'trailing' (default): end-of-timer dual-cue audio for callers that
                              explicitly opt into it.
      - 'silent':             no cue stream — used by Weekly and R&T so the
                              countdown does not interrupt the presenter.

    audio_file: absolute path to a chapter-uploaded track (MP3/WAV/AAC/OGG).
      When set and audio_mode='silent', the track is trimmed/padded to the
      timer duration and mixed into the video. Has no effect when audio_mode
      is 'trailing' (trailing mode controls its own audio cues).

    BASE_LAYOUT themes with timer settings (``theme_runtime.countdown_style``)
    style the movie: the theme's colours / bold font, rendered at the timer
    slot's own aspect and filling the slot exactly, in the theme's shape. A
    ``circle`` timer keeps the square fit. LEGACY is exactly the black square.
    """
    from lxml import etree

    chapter_theme = current_chapter_theme()
    style = countdown_style(chapter_theme, width, height) if chapter_theme else None
    shape_name = timer_shape(chapter_theme) if style is not None else None
    style_kwargs = {"style": style} if style is not None else {}

    # The legacy countdown asset is a square (240x240). A non-square slot must
    # never stretch it: fit the short side and centre inside the slot. A styled
    # movie is rendered at the slot's aspect, so it fills the slot as it is
    # (circle excepted: a circle needs the square).
    if style is None or shape_name == "circle":
        side = min(int(width), int(height))
        left = int(left) + (int(width) - side) // 2
        top = int(top) + (int(height) - side) // 2
        width = height = side

    try:
        countdown_path = generate_countdown_video(
            duration=timer, size=240, audio_mode=audio_mode, audio_file=audio_file,
            **style_kwargs,
        )
        poster_path = _generate_countdown_poster(duration=timer, size=240, **style_kwargs)

        # Embed countdown video
        movie_shape = slide.shapes.add_movie(
            countdown_path,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
            mime_type='video/mp4',
            poster_frame_image=poster_path,
        )
        if style is not None:
            apply_timer_shape(movie_shape, shape_name)

        # Navigation-safe autoplay: plays on slide entry, prev/next still work,
        # does NOT auto-advance — stays at 0 until presenter clicks next.
        sp_id = str(movie_shape.shape_id)
        sld = slide._element

        # Timing XML: auto-play video on slide entry.
        # No prevCondLst/nextCondLst — lets PowerPoint handle naturally:
        #   1st back press = stops timer (rewinds animation step)
        #   2nd back press = goes to previous slide
        #   Forward = next slide
        # <p:video> media node with fill="hold" keeps last frame (0) visible
        timing_xml = f'''<p:timing xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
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
          </p:seq>
          <p:video>
            <p:cMediaNode showWhenStopped="1">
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

        # Keep the product-media autoplay timeline when the countdown is also
        # present; both movies start at slide entry and navigation remains
        # controlled by the countdown's own timing tree.
        _merge_slide_timing(slide, etree.fromstring(timing_xml))

    except Exception:
        log.exception("could not render weekly countdown movie")
        # Fallback: static black oval badge
        badge = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        badge.fill.solid()
        badge.fill.fore_color.rgb = (
            RGBColor.from_string(style.bg[2:]) if style is not None else RGBColor(0x00, 0x00, 0x00))
        badge.line.fill.background()
        badge.adjustments[0] = 0.5
        tf = badge.text_frame
        tf.word_wrap = False
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = str(timer)
        p.font.size = Pt(44)
        p.font.color.rgb = RGBColor.from_string(style.fg[2:]) if style is not None else WHITE
        p.font.bold = True
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.CENTER


from template_text import fit_template_builder_text


@fit_template_builder_text
def build_weekly_presentation_slide(prs, data=None, resolved_layout=None, asset_lookup=None):
    """
    Member weekly presentation slide with two layouts:
    - PHOTO MODE (no video): photo left, name + business right, timer badge
    - VIDEO MODE (video uploaded): dark sidebar left, video fills right ~80%
    - POWER SLOT (C18): dispatched when data['__unit'] == 'power_slot'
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

    # C18: Power Slot cards are interleaved into the weekly _cards array.
    # Dispatch to the dedicated power_slot template rather than attempting
    # to render them as a member card.
    if data.get('__unit') == 'power_slot':
        from templates_power_slot import build_power_slot_slide
        return build_power_slot_slide(prs, data)
    if resolved_layout is not None:
        return _render_linked_weekly_slide(prs, data, resolved_layout, asset_lookup or {})
    timer = int(data.get('timer', 30))
    audio_file = data.get('audio_file', None)
    pad_color = _resolve_intro_pad_color()
    intro_path = _resolve_intro(data, timer, pad_color=pad_color)
    video_path = intro_path or data.get('video_path', '')
    _is_url = video_path and (video_path.startswith('http://') or video_path.startswith('https://'))
    has_video = video_path and not _is_url and os.path.exists(video_path)

    slide = prs.slides.add_slide(prs.slide_layouts[11])

    if has_video:
        # === VIDEO MODE LAYOUT ===
        LEFT_W = Inches(5.0)
        BOTTOM_H = Inches(0.85)

        # Left panel background (light gray)
        panel = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=0, top=0,
            width=int(LEFT_W), height=int(SLIDE_H),
        )
        panel.fill.solid()
        panel.fill.fore_color.rgb = RGBColor(0xF7, 0xF7, 0xF7)
        panel.line.fill.background()

        # BNI Kronos logo (top center of left panel)
        if os.path.exists(BNI_LOGO):
            logo_w = Inches(2.2)
            logo_h = Inches(1.15)
            slide.shapes.add_picture(
                BNI_LOGO,
                left=int((LEFT_W - logo_w) / 2),
                top=int(Inches(0.2)),
                width=logo_w, height=logo_h,
            )

        # Member photo (large, centered below logo)
        photo_w = Inches(3.4)
        photo_h = Inches(3.1)
        photo_left = int((LEFT_W - photo_w) / 2)
        photo_top = int(Inches(1.5))
        photo_path = data.get('photo', '')
        photo_start = len(slide.shapes)
        if photo_path and os.path.exists(photo_path):
            _add_rounded_photo(
                slide, photo_path, photo_left, photo_top, photo_w, photo_h,
                ring_color_hex=data.get('photo_ring_color'), ring_pt=_status_ring_pt(),
                crop_x=data.get('photo_crop_x'),
                crop_y=data.get('photo_crop_y'),
                crop_zoom=data.get('photo_crop_zoom'),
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
        bind_new_shapes(slide, "photo", photo_start)

        # Member name (red, bold)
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
            register_shape(slide, "name", name_box)

        # Company logo (if available) or company name text
        company_logo = data.get('company_logo', '')
        company = data.get('company', '')
        if company_logo and os.path.exists(company_logo):
            company_logo_start = len(slide.shapes)
            clogo_w = Inches(2.6)
            clogo_h = Inches(0.9)
            slide.shapes.add_picture(
                company_logo,
                left=int((LEFT_W - clogo_w) / 2),
                top=int(Inches(5.45)),
                width=clogo_w, height=clogo_h,
            )
            bind_new_shapes(slide, "company_logo", company_logo_start)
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
            register_shape(slide, "company", comp_box)

        # Category label at bottom of left panel (red pill)
        biz_type = data.get('business_type', '')
        if biz_type:
            business_type_start = len(slide.shapes)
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
            bind_new_shapes(slide, "business_type", business_type_start)

        # Video fills right panel (full height minus bottom bar)
        vid_left = int(LEFT_W)
        vid_w = int(SLIDE_W - LEFT_W)
        vid_h = int(SLIDE_H - BOTTOM_H)
        media_start = len(slide.shapes)
        _add_slot_movie(slide, video_path,
            {"x": vid_left / 914400, "y": 0, "w": vid_w / 914400, "h": vid_h / 914400},
            prepare_intro_poster(video_path, _INTRO_CACHE_DIR), pad_color)
        if intro_path:
            bind_new_shapes(slide, "member_intro_media", media_start)
        elif data.get('video_path'):
            bind_new_shapes(slide, "video_path", media_start)

        # Bottom bar (right side only): red background
        bottom_top = int(SLIDE_H - BOTTOM_H)
        red_bar = slide.shapes.add_shape(
            MSO_SHAPE.RECTANGLE,
            left=int(LEFT_W), top=bottom_top,
            width=int(SLIDE_W - LEFT_W), height=int(BOTTOM_H),
        )
        red_bar.fill.solid()
        red_bar.fill.fore_color.rgb = RED
        red_bar.line.fill.background()

        # Timer badge (right side of red bar) — only added when showTimer is explicitly enabled
        timer_w = Inches(0.75)
        timer_h = Inches(0.65)
        timer_left = int(SLIDE_W - timer_w - Inches(0.2))
        timer_top = int(bottom_top + (BOTTOM_H - timer_h) / 2)
        if data.get('show_timer') or data.get('showTimer'):
            timer_start = len(slide.shapes)
            _add_countdown_badge(slide, timer, timer_left, timer_top, timer_w, timer_h,
                                 audio_mode='silent', audio_file=audio_file)
            bind_new_shapes(slide, "timer", timer_start)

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
            register_shape(slide, "next_presenter", next_box)

    else:
        # === PHOTO MODE LAYOUT (no video) ===

        def _set_text_frame_defaults(tf, anchor=MSO_ANCHOR.MIDDLE):
            tf.word_wrap = True
            tf.vertical_anchor = anchor
            tf.margin_left = 0
            tf.margin_right = 0
            tf.margin_top = 0
            tf.margin_bottom = 0

        # Title — centered RED bold, vertically centered in banner band (0.27"–1.21").
        txBox = slide.shapes.add_textbox(
            left=Inches(3.0), top=Inches(0.27),
            width=Inches(7.0), height=Inches(0.94),
        )
        tf = txBox.text_frame
        _set_text_frame_defaults(tf)
        p = tf.paragraphs[0]
        p.text = data.get('title', 'Weekly Presentation')
        p.font.size = Pt(30)
        p.font.color.rgb = RED
        p.font.bold = True
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.CENTER
        register_shape(slide, "title", txBox)

        # Photo on left — pill-shaped.
        # Optional 3pt score-color ring (prev-month) from data dict; falls
        # back to the legacy 2pt #BFBFBF grey border when absent/null.
        photo_w = Inches(3.8)
        photo_h = Inches(4.5)
        photo_left = Inches(0.55)
        photo_top = Inches(1.5)
        photo_start = len(slide.shapes)
        _add_rounded_photo(
            slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
            ring_color_hex=data.get('photo_ring_color'), ring_pt=_status_ring_pt(),
            crop_x=data.get('photo_crop_x'),
            crop_y=data.get('photo_crop_y'),
            crop_zoom=data.get('photo_crop_zoom'),
        )
        bind_new_shapes(slide, "photo", photo_start)

        # ── Right column — 4 stacked fields, no-overlap layout ──
        # Field        Top     Height  Base  Floor  Color       Weight
        # Name         1.55    0.95    44pt  20pt   RED         Bold     (unchanged)
        # Category     2.60    1.10    40pt  18pt   BLACK       Bold
        # Company      3.75    1.30    48pt  20pt   RED         Bold
        # Next Pres.   5.10    0.85    20pt  14pt   NEXT_GRAY   Regular  (unchanged)
        # SAFE_BOTTOM check: Next Pres bottom = 5.10 + 0.85 = 5.95" < 6.31" ✓
        # Post-deploy fix #3: category/company/next-presenter boxes were
        # overflowing into the next field when the dynamic font happened to
        # wrap a long string to two lines (boxes were 0.70/0.80/0.70" tall,
        # MSO_ANCHOR.TOP). Changes:
        #   • Increase those three box heights to fit a worst-case 2-line wrap.
        #   • Switch their vertical_anchor to MIDDLE so the wrapped text stays
        #     centred in its band rather than top-anchoring and bleeding down.
        #   • Lower font caps (cat 36→30, co 30→26, np 24→20) so wraps are
        #     less likely in the first place for typical Kronos strings.
        # The Name box is unchanged (user feedback: "Name and header are
        # perfect size and placement").
        COL_LEFT = Inches(4.7)
        COL_W = Inches(8.3)

        # Name — RED, bold, Calibri (56 → 24) [C6: was 44 → 20]
        # Anchored TOP — user feedback: "Name and header are perfect size and
        # placement". The Name box keeps its original C6 layout untouched.
        name = data.get('name', '')
        if name:
            name_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(1.55)),
                width=int(COL_W), height=int(Inches(0.95)),
            )
            tf = name_box.text_frame
            _set_text_frame_defaults(tf, anchor=MSO_ANCHOR.TOP)
            p = tf.paragraphs[0]
            p.text = name
            # C38: tightened fit-ladder so long names don't wrap to 2 lines
            # within the 0.95" name-band height. 18-char names cap at 38pt
            # (was 56pt). Short names (≤16 chars) still hit 44pt.
            p.font.size = fit_font_size(
                name, 44,
                [(16, 44), (20, 38), (26, 32), (35, 28), (50, 24), (70, 22), (90, 20)],
            )
            p.font.color.rgb = RED
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT
            register_shape(slide, "name", name_box)

        # Category / Business Type — BLACK, bold, Calibri (40 → 18)
        # R16: max 30→40pt, height 0.95"→1.10" to fit worst-case 2-line wrap.
        # Top stays at 2.60".
        biz_type = data.get('business_type', '')
        if biz_type:
            short_biz = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            biz_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(2.60)),
                width=int(COL_W), height=int(Inches(1.10)),
            )
            tf = biz_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = short_biz
            p.font.size = fit_font_size(
                short_biz, 40,
                [(28, 40), (40, 34), (54, 28), (68, 24), (80, 22), (94, 20), (110, 18)],
            )
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT
            register_shape(slide, "business_type", biz_box)

        # Company — RED, bold, Calibri (48 → 20)
        # R16: max 26→48pt, bold False→True, top 3.60"→3.75" (category bottom
        # 3.70" + 0.05" gap), height 1.0"→1.30".
        company = data.get('company', '')
        if company:
            comp_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(3.75)),
                width=int(COL_W), height=int(Inches(1.30)),
            )
            tf = comp_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = company
            p.font.size = fit_font_size(
                company, 48,
                [(24, 48), (36, 40), (48, 34), (60, 28), (72, 24), (86, 22), (100, 20)],
            )
            p.font.color.rgb = RED
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT
            register_shape(slide, "company", comp_box)

        # Next Presenter — NEXT_GRAY, regular, Calibri (20 → 14)
        # Fix #3: max 24→20pt, height 0.70"→0.85", anchor MIDDLE. Top shifts
        # 4.30"→4.65" to absorb company box height growth.
        next_pres = data.get('next_presenter', '')
        if next_pres:
            full_next = f"Next Presenter \u2013 {next_pres}"
            next_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(5.10)),
                width=int(COL_W), height=int(Inches(0.85)),
            )
            tf = next_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = full_next
            p.font.size = fit_font_size(
                full_next, 20,
                [(30, 20), (40, 18), (55, 17), (70, 16), (90, 15), (120, 14)],
            )
            p.font.color.rgb = NEXT_GRAY
            p.font.bold = False
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT
            register_shape(slide, "next_presenter", next_box)

        # Countdown badge — only added when showTimer is explicitly enabled
        timer_w = Inches(1.3)
        timer_h = Inches(1.3)
        timer_left = Inches(10.2)
        timer_top = SLIDE_H - timer_h
        if data.get('show_timer') or data.get('showTimer'):
            timer_start = len(slide.shapes)
            _add_countdown_badge(slide, timer, timer_left, timer_top, timer_w, timer_h,
                                 audio_mode='silent', audio_file=audio_file)
            bind_new_shapes(slide, "timer", timer_start)

    return slide


def _build_fff_slide(prs, data):
    """
    C19: Fastest Finger First — renders via single_person template in
    MEMBER_NAME mode (photo + name only, no role/subtitle/company).
    The slide title 'Fastest Finger First' is passed via the 'title' key.
    Next presenter line reuses the standard R&T next_presenter helper.
    """
    from templates_person import build_single_person_slide

    # Build single_person data — MEMBER_NAME mode means NO role/subtitle/company.
    # Passing only title, name, photo gives the clean centred-name layout.
    sp_data = {
        'title': data.get('title', 'Fastest Finger First'),
        'name': data.get('name', ''),
        'photo': data.get('photo', ''),
        # MEMBER_NAME mode: deliberately omit role, subtitle, company, category
        # so the single_person template renders name + photo only.
    }
    # C37: shift the legacy bottom-weighted name UP from 4.62" to 4.05" so it
    # clears the Next-Presenter overlay (top=4.30" h=0.70") added below.
    # 4.05" + 0.60" height = 4.65" bottom <= 4.30" overlay top is impossible,
    # so we use 4.05" for the top to put the name's bottom at 4.65"... actually
    # 4.05 + 0.60 = 4.65 still overlaps 4.30. Use a tighter top so name sits
    # ABOVE the overlay: name_top=3.65 puts bottom at 4.25 <= 4.30 overlay top.
    slide = build_single_person_slide(prs, sp_data, name_top=3.65)

    # Overlay the next_presenter line on the slide (same style as R&T photo mode).
    # Reuse the standard bottom-bar colour and font used in R&T and weekly slides.
    next_pres = data.get('next_presenter', '')
    if next_pres and slide is not None:
        full_next = f'Next Presenter – {next_pres}'
        COL_LEFT = Inches(5.0)
        COL_W = Inches(7.5)
        next_box = slide.shapes.add_textbox(
            left=int(COL_LEFT), top=int(Inches(4.30)),
            width=int(COL_W), height=int(Inches(0.70)),
        )
        tf = next_box.text_frame
        tf.word_wrap = True
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = full_next
        p.font.size = Pt(18)
        p.font.color.rgb = NEXT_GRAY
        p.font.bold = False
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.LEFT

    return slide


@fit_template_builder_text
def build_referrals_testimonials_slide(prs, data=None):
    """
    Member Referrals & Testimonials slide -- extends weekly_presentation
    with three stat boxes (this week from Slips Audit): 1-2-1s, Referrals, CEUs.

    data: {
        'name': 'Gaurang Shah',
        'business_type': 'Finance',
        'company': 'Acme Corp',
        'photo': '...',
        'video_path': '' (optional),
        'timer': 15,
        'next_presenter': 'Ravi Patel',
        'referrals': '3',
        'one_to_ones': '2',
        'ceus': '1',
    }
    """
    data = data or {}

    # R11 M38: Fastest Finger First cards are interleaved into the R&T _cards
    # array (Round 4 M9). They share the R&T PHOTO MODE per-card geometry
    # exactly so visual rhythm matches — only Category, Company and Stats are
    # omitted. Detection: explicit __unit=='fff' marker injected upstream.
    is_fff = data.get('__unit') == 'fff'

    if is_fff:
        # Force PHOTO MODE (no countdown video, no intro media path) so FFF
        # always renders via the same per-card geometry as photo-mode R&T.
        timer = 0
        video_path = ''
        has_video = False
    else:
        timer = int(data.get('timer', 15))
        pad_color = _resolve_intro_pad_color()
        intro_path = _resolve_intro(data, timer, pad_color=pad_color)
        video_path = intro_path or data.get('video_path', '')
        _is_url = video_path and (video_path.startswith('http://') or video_path.startswith('https://'))
        has_video = video_path and not _is_url and os.path.exists(video_path)

    # --- helper to draw one stat box ---
    def _draw_stat_box(slide, left, top, width, height, value, label, binding_name=None):
        stat_start = len(slide.shapes)
        # Transparent background (no fill, no border)
        bg = slide.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE,
            left=int(left), top=int(top),
            width=int(width), height=int(height),
        )
        bg.fill.background()          # transparent
        bg.line.fill.background()     # no border

        # Value text
        val_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(0.06)),
            width=int(width), height=int(Inches(0.55)),
        )
        tf = val_box.text_frame
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = str(value) if value is not None and value != '' else '\u2014'
        p.font.size = Pt(38)
        p.font.color.rgb = RED
        p.font.bold = True
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.CENTER

        # Label text
        lbl_box = slide.shapes.add_textbox(
            left=int(left), top=int(top + Inches(0.6)),
            width=int(width), height=int(Inches(0.32)),
        )
        tf2 = lbl_box.text_frame
        p2 = tf2.paragraphs[0]
        p2.text = label
        p2.font.size = Pt(14)
        p2.font.color.rgb = DARK_GRAY
        p2.font.name = 'Calibri'
        p2.font.bold = False
        p2.alignment = PP_ALIGN.CENTER
        if binding_name:
            bind_new_shapes(slide, binding_name, stat_start)

    slide = prs.slides.add_slide(prs.slide_layouts[11])

    if has_video:
        # === VIDEO MODE -- same as weekly_presentation but with stats in left panel ===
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
        photo_start = len(slide.shapes)
        if photo_path and os.path.exists(photo_path):
            _add_rounded_photo(
                slide, photo_path, photo_left, photo_top, photo_w, photo_h,
                ring_color_hex=data.get('photo_ring_color'), ring_pt=_status_ring_pt(),
                crop_x=data.get('photo_crop_x'),
                crop_y=data.get('photo_crop_y'),
                crop_zoom=data.get('photo_crop_zoom'),
            )
        else:
            ph = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, left=photo_left, top=photo_top, width=int(photo_w), height=int(photo_h))
            ph.fill.solid()
            ph.fill.fore_color.rgb = RGBColor(0xCC, 0xCC, 0xCC)
            ph.line.fill.background()
        bind_new_shapes(slide, "photo", photo_start)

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
            register_shape(slide, "name", name_box)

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
            register_shape(slide, "company", comp_box)

        # Stat boxes -- 3 across in left panel
        stat_data = [
            (data.get('one_to_ones', '\u2014'), '1-2-1s'),
            (data.get('referrals', '\u2014'), 'Referrals'),
            (data.get('ceus', '\u2014'), 'CEUs'),
        ]
        box_w = Inches(1.5)
        box_h = Inches(0.95)
        box_top = Inches(4.9)
        total_w = 3 * box_w + 2 * Inches(0.05)
        box_start_x = (LEFT_W - total_w) / 2
        for i, (val, lbl) in enumerate(stat_data):
            bx = box_start_x + i * (box_w + Inches(0.05))
            _draw_stat_box(
                slide, bx, box_top, box_w, box_h, val, lbl,
                ("one_to_ones", "referrals", "ceus")[i],
            )

        # Category label
        biz_type = data.get('business_type', '')
        if biz_type:
            business_type_start = len(slide.shapes)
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
            bind_new_shapes(slide, "business_type", business_type_start)

        # Video fills right panel
        vid_left = int(LEFT_W)
        vid_w = int(SLIDE_W - LEFT_W)
        vid_h = int(SLIDE_H - BOTTOM_H)
        media_start = len(slide.shapes)
        _add_slot_movie(slide, video_path,
            {"x": vid_left / 914400, "y": 0, "w": vid_w / 914400, "h": vid_h / 914400},
            prepare_intro_poster(video_path, _INTRO_CACHE_DIR), pad_color)
        if intro_path:
            bind_new_shapes(slide, "member_intro_media", media_start)
        elif data.get('video_path'):
            bind_new_shapes(slide, "video_path", media_start)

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
        # M36: R&T countdown is SILENT (must not interrupt presenter audio).
        if data.get('show_timer') or data.get('showTimer'):
            timer_start = len(slide.shapes)
            _add_countdown_badge(slide, timer, timer_left, timer_top, timer_w, timer_h, audio_mode='silent')
            bind_new_shapes(slide, "timer", timer_start)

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
            register_shape(slide, "next_presenter", next_box)

    else:
        # === PHOTO MODE — photo left, name/business center, stats right ===

        def _set_text_frame_defaults(tf):
            tf.word_wrap = True
            tf.vertical_anchor = MSO_ANCHOR.TOP
            tf.margin_left = 0
            tf.margin_right = 0
            tf.margin_top = 0
            tf.margin_bottom = 0

        # Title — centered RED bold, vertically centered in banner band (0.27"–1.21").
        txBox = slide.shapes.add_textbox(
            left=Inches(3.0), top=Inches(0.27),
            width=Inches(7.0), height=Inches(0.94),
        )
        tf = txBox.text_frame
        _set_text_frame_defaults(tf)             # zeros margins (R&T version sets TOP)
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE   # override: center in banner band
        p = tf.paragraphs[0]
        p.text = data.get('title', 'Referrals & Testimonials')
        p.font.size = Pt(30)
        p.font.color.rgb = RED
        p.font.bold = True
        p.font.name = 'Calibri'
        p.alignment = PP_ALIGN.CENTER
        register_shape(slide, "title", txBox)

        # Photo on left — pill-shaped.
        # Optional 3pt score-color ring (prev-month) from data dict; falls
        # back to the legacy 2pt #BFBFBF grey border when absent/null.
        photo_w = Inches(3.8)
        photo_h = Inches(4.5)
        photo_left = Inches(0.55)
        photo_top = Inches(1.5)
        photo_start = len(slide.shapes)
        _add_rounded_photo(
            slide, data.get('photo', ''), photo_left, photo_top, photo_w, photo_h,
            ring_color_hex=data.get('photo_ring_color'), ring_pt=_status_ring_pt(),
            crop_x=data.get('photo_crop_x'),
            crop_y=data.get('photo_crop_y'),
            crop_zoom=data.get('photo_crop_zoom'),
        )
        bind_new_shapes(slide, "photo", photo_start)

        # ── Right column — 4 stacked fields, no-overlap layout ──
        # Same spec as build_weekly_presentation_slide PHOTO MODE.
        COL_LEFT = Inches(5.0)
        # COL_W narrowed to 4.0" so text at left=5.0" extends to 9.0", leaving
        # 0.3" gap before stat column at 9.3". Prevents text box from visually
        # colliding with stats when long company or category names wrap.
        COL_W = Inches(4.0)
        STAT_LEFT = Inches(9.3)
        STAT_W = Inches(3.0)

        # Name — RED, bold, Calibri (44 → 20)
        name = data.get('name', '')
        if name:
            name_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(1.55)),
                width=int(COL_W), height=int(Inches(0.95)),
            )
            tf = name_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = name
            # C38: tightened fit-ladder for the 4.0"-wide R&T name frame so
            # 14-18 char names (e.g. "Abhishek Mandhania") shrink to 32pt
            # rather than 38pt (which overflowed the narrowed column).
            p.font.size = fit_font_size(
                name, 44,
                [(12, 44), (14, 38), (18, 32), (24, 28), (30, 24), (50, 20), (80, 18)],
            )
            p.font.color.rgb = RED
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT
            register_shape(slide, "name", name_box)

        # Category / Business Type — BLACK, bold, Calibri (28 → 14)
        # R11 M38: FFF cards intentionally omit Category.
        biz_type = data.get('business_type', '')
        if biz_type and not is_fff:
            short_biz = biz_type.split('>')[-1].strip() if '>' in biz_type else biz_type
            biz_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(2.60)),
                width=int(COL_W), height=int(Inches(0.90)),
            )
            tf = biz_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = short_biz
            # 2026-06-23: tightened top tier so 13-16 char categories like "Home
            # Automation" (15 chars, 40pt bold wraps to 2 lines in the 4.0" column)
            # drop to 34pt and fit on one line. Bold Calibri's per-char width at
            # 40pt is closer to 0.27" than the 0.22" the previous ladder assumed,
            # so the old (16, 40) threshold was too generous for borderline cases.
            p.font.size = fit_font_size(
                short_biz, 40,
                [(12, 40), (20, 34), (28, 28), (38, 24), (52, 20), (66, 18), (84, 16)],
            )
            p.font.color.rgb = BLACK
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT
            register_shape(slide, "business_type", biz_box)

        # Company — RED, regular, Calibri (24 → 14)
        # R11 M38: FFF cards intentionally omit Company.
        company = data.get('company', '')
        if company and not is_fff:
            comp_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(3.55)),
                width=int(COL_W), height=int(Inches(1.10)),
            )
            tf = comp_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = company
            # 2026-06-23: tightened top tier so 11-13 char companies like "Dream
            # Motors" (12 chars, 48pt bold wraps to 2 lines in the 4.0" column)
            # drop to 40pt and fit on one line. Same bold-Calibri-width concern
            # as Category — at 48pt + bold + wide-character words, the previous
            # (13, 48) threshold caused the bottom of wrapped text to bleed into
            # the Next Presenter row below.
            p.font.size = fit_font_size(
                company, 48,
                [(10, 48), (16, 40), (24, 34), (34, 28), (46, 24), (60, 20), (76, 18)],
            )
            p.font.color.rgb = RED
            p.font.bold = True
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT
            register_shape(slide, "company", comp_box)

        # Next Presenter — NEXT_GRAY, regular, Calibri (20 → 12)
        next_pres = data.get('next_presenter', '')
        if next_pres:
            full_next = f"Next Presenter \u2013 {next_pres}"
            next_box = slide.shapes.add_textbox(
                left=int(COL_LEFT), top=int(Inches(4.70)),
                width=int(COL_W), height=int(Inches(0.70)),
            )
            tf = next_box.text_frame
            _set_text_frame_defaults(tf)
            p = tf.paragraphs[0]
            p.text = full_next
            p.font.size = fit_font_size(
                full_next, 20,
                [(22, 20), (30, 18), (45, 16), (60, 14), (80, 13), (100, 12)],
            )
            p.font.color.rgb = NEXT_GRAY
            p.font.bold = False
            p.font.name = 'Calibri'
            p.alignment = PP_ALIGN.LEFT
            register_shape(slide, "next_presenter", next_box)

        # Stats stacked vertically on the right column
        # R11 M38: FFF cards intentionally omit the Stats column.
        if not is_fff:
            stat_data = [
                (data.get('one_to_ones', '\u2014'), '1-2-1s'),
                (data.get('referrals', '\u2014'), 'Referrals'),
                (data.get('ceus', '\u2014'), 'CEUs'),
            ]
            box_w = STAT_W
            box_h = Inches(1.15)
            box_gap = Inches(0.15)
            box_start_top = Inches(1.5)
            for i, (val, lbl) in enumerate(stat_data):
                bx_top = box_start_top + i * (box_h + box_gap)
                _draw_stat_box(
                    slide, STAT_LEFT, bx_top, box_w, box_h, val, lbl,
                    ("one_to_ones", "referrals", "ceus")[i],
                )

            # Countdown badge — very bottom, between LT19 logo and right edge.
            # FFF cards skip the timer (no presentation countdown).
            # M36: R&T countdown is SILENT (must not interrupt presenter audio).
            timer_w = Inches(1.3)
            timer_h = Inches(1.3)
            timer_left = Inches(10.2)
            timer_top = SLIDE_H - timer_h
            if data.get('show_timer') or data.get('showTimer'):
                timer_start = len(slide.shapes)
                _add_countdown_badge(slide, timer, timer_left, timer_top, timer_w, timer_h, audio_mode='silent')
                bind_new_shapes(slide, "timer", timer_start)

    return slide
