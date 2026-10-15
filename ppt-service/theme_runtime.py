"""Chapter theme runtime: chrome modes for the deck build.

The Node app sends ``payload["chapter_theme"]`` (see ``ChapterThemePayload`` in
``src/lib/ppt/chapter-theme-payload-types.ts``).  ``chromeMode`` decides how a
deck is built:

* ``LEGACY`` (or no ``chapter_theme`` at all) -- today's behaviour, byte for
  byte.  Nothing in this module touches the deck.
* ``BASE_LAYOUT`` -- the theme's header / footer / background / logos are
  painted into the base slide layout so every slide inherits them, the finished
  deck is recoloured / re-fonted from the theme palette, and page numbers are
  added.

The theme of the build in progress is carried in a ``ContextVar`` set by
``theme_build_context`` -- never a module global -- so two builds in one process
(worker threads, Flask request threads) cannot leak into each other.  Code deep
inside the slide builders (e.g. the countdown badge) reads it through
``current_chapter_theme()``, which returns ``None`` unless the build is in
BASE_LAYOUT mode.
"""
from __future__ import annotations

import contextlib
import contextvars
import dataclasses
import hashlib
import logging
import os
import re
import subprocess
from typing import Any, Iterator, List, Mapping, Optional

from lxml import etree
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.oxml.ns import qn
from pptx.oxml.shapes.picture import CT_Picture

log = logging.getLogger(__name__)

BASE_LAYOUT = "BASE_LAYOUT"
EMU_PER_INCH = 914400

_BUILD_THEME: contextvars.ContextVar[Optional[dict]] = contextvars.ContextVar(
    "ppt_service_build_chapter_theme", default=None
)


def is_base_layout(chapter_theme: Any) -> bool:
    """True only for a theme dict whose ``chromeMode`` is exactly ``BASE_LAYOUT``."""
    return isinstance(chapter_theme, dict) and chapter_theme.get("chromeMode") == BASE_LAYOUT


def current_chapter_theme() -> Optional[dict]:
    """The BASE_LAYOUT theme of the build running in this context, else ``None``."""
    return _BUILD_THEME.get()


@contextlib.contextmanager
def theme_build_context(chapter_theme: Any) -> Iterator[Optional[dict]]:
    """Make ``chapter_theme`` the build theme for the duration of the ``with``.

    Only a BASE_LAYOUT theme is exposed; LEGACY and unusable values leave the
    build theme ``None`` so legacy code paths cannot see (or react to) it.
    """
    token = _BUILD_THEME.set(chapter_theme if is_base_layout(chapter_theme) else None)
    try:
        yield _BUILD_THEME.get()
    finally:
        _BUILD_THEME.reset(token)


# ── P2: theme chrome in the base slide layout ───────────────────────────────

# Slide layouts of kronos_theme.pptx that slides are added on: every slide
# builder, the linked-layout and bound-layout paths and the chrome slides of
# /generate-presentation use layout 11 ("1_Title Only"); /generate-presentation
# uses layout 6 ("Blank") for slides that bring their own background. Only layout
# 11 carries chrome (two pictures + a picture background); a layout is only
# rebuilt when it actually carries some.
_BUILDER_LAYOUT_INDEXES = (6, 11)

_DEFAULT_HEADER_HEIGHT_IN = 0.6
_DEFAULT_FOOTER_HEIGHT_IN = 0.4

_NS_DECL = (
    'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
)


def _warn(message: str, *args: Any) -> None:
    log.warning("chapter theme: " + message, *args)


def _num(value: Any, default: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return default
    return float(value)


def _resolve_theme_image(asset_id: Any, asset_lookup: Mapping[str, str], what: str):
    """Return ``(path, (w_px, h_px))`` for a readable theme image, else ``None``.

    A missing or unreadable asset logs a warning and is skipped; it never raises
    and never falls back to the LT19 artwork.
    """
    path = asset_lookup.get(asset_id) if isinstance(asset_id, str) and asset_id else None
    if not path or not os.path.isfile(path):
        _warn("%s asset %r is missing; skipping it", what, asset_id)
        return None
    try:
        from PIL import Image
        with Image.open(path) as im:
            im.load()
            width, height = im.size
    except Exception as exc:  # noqa: BLE001 - any decode failure means "skip"
        _warn("%s asset %r is unreadable (%s); skipping it", what, asset_id, exc)
        return None
    if width <= 0 or height <= 0:
        _warn("%s asset %r has no pixels; skipping it", what, asset_id)
        return None
    return path, (width, height)


def _is_placeholder(shape_element) -> bool:
    return shape_element.find(".//" + qn("p:nvPr") + "/" + qn("p:ph")) is not None


def _layout_carries_chrome(layout) -> bool:
    c_sld = layout._element.cSld
    has_picture = any(not _is_placeholder(pic) for pic in c_sld.spTree.findall(qn("p:pic")))
    return has_picture or c_sld.find(qn("p:bg")) is not None


def _referenced_rids(element) -> set:
    rids = set()
    for attribute in ("embed", "id", "link"):
        rids.update(element.xpath("//@r:" + attribute))
    return rids


def _solid_white_bg():
    return etree.fromstring(
        f'<p:bg {_NS_DECL}><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>'
        "<a:effectLst/></p:bgPr></p:bg>"
    )


def _picture_bg(rid: str, fit: str, image_px, slide_w: int, slide_h: int):
    src_rect = ""
    if fit == "cover":
        image_aspect = image_px[0] / image_px[1]
        slide_aspect = slide_w / slide_h
        if image_aspect > slide_aspect:
            crop = round((1 - slide_aspect / image_aspect) / 2 * 100000)
            src_rect = f'<a:srcRect l="{crop}" r="{crop}"/>'
        elif image_aspect < slide_aspect:
            crop = round((1 - image_aspect / slide_aspect) / 2 * 100000)
            src_rect = f'<a:srcRect t="{crop}" b="{crop}"/>'
    return etree.fromstring(
        f'<p:bg {_NS_DECL}><p:bgPr><a:blipFill dpi="0" rotWithShape="1">'
        f'<a:blip r:embed="{rid}"/>{src_rect}<a:stretch><a:fillRect/></a:stretch>'
        "</a:blipFill><a:effectLst/></p:bgPr></p:bg>"
    )


def _layout_picture(layout, shape_id: int, name: str, path: str, x: int, y: int, cx: int,
                    cy: int, opacity: float):
    _image_part, rid = layout.part.get_or_add_image_part(path)
    pic = CT_Picture.new_pic(shape_id, name, name, rid, x, y, cx, cy)
    pic.find(qn("p:nvPicPr") + "/" + qn("p:nvPr")).set("userDrawn", "1")
    if opacity < 1:
        blip = pic.find(qn("p:blipFill") + "/" + qn("a:blip"))
        etree.SubElement(blip, qn("a:alphaModFix")).set("amt", str(int(round(opacity * 100000))))
    return pic


def _rebuild_layout_chrome(layout, theme: Mapping[str, Any], asset_lookup: Mapping[str, str],
                           slide_w: int, slide_h: int) -> None:
    c_sld = layout._element.cSld
    sp_tree = c_sld.spTree

    # 1. drop the old chrome pictures and background
    for pic in sp_tree.findall(qn("p:pic")):
        if not _is_placeholder(pic):
            sp_tree.remove(pic)
    for bg in c_sld.findall(qn("p:bg")):
        c_sld.remove(bg)

    # 2. background: the theme picture, or plain white
    background = theme.get("background")
    bg_element = None
    if isinstance(background, dict):
        resolved = _resolve_theme_image(background.get("assetId"), asset_lookup, "background")
        if resolved:
            path, image_px = resolved
            _image_part, rid = layout.part.get_or_add_image_part(path)
            fit = "cover" if background.get("fit") == "cover" else "stretch"
            bg_element = _picture_bg(rid, fit, image_px, slide_w, slide_h)
    c_sld.insert(0, bg_element if bg_element is not None else _solid_white_bg())

    # 3. footer, header, logos (below any placeholders, like the old chrome)
    next_id = max([int(i) for i in layout._element.xpath("//p:cNvPr/@id")] or [1]) + 1
    pictures = []

    def add(name: str, asset: Mapping[str, Any], what: str, geometry) -> None:
        nonlocal next_id
        resolved = _resolve_theme_image(asset.get("assetId"), asset_lookup, what)
        if not resolved:
            return
        path, image_px = resolved
        x, y, cx, cy = geometry(image_px)
        opacity = min(max(_num(asset.get("opacity"), 1.0), 0.0), 1.0)
        pictures.append(_layout_picture(layout, next_id, name, path, x, y, cx, cy, opacity))
        next_id += 1

    footer = theme.get("footer")
    if isinstance(footer, dict):
        height = int(round(_num(footer.get("heightIn"), _DEFAULT_FOOTER_HEIGHT_IN) * EMU_PER_INCH))
        add("Theme Footer", footer, "footer", lambda _px: (0, slide_h - height, slide_w, height))
    header = theme.get("header")
    if isinstance(header, dict):
        height = int(round(_num(header.get("heightIn"), _DEFAULT_HEADER_HEIGHT_IN) * EMU_PER_INCH))
        add("Theme Header", header, "header", lambda _px: (0, 0, slide_w, height))
    logos = theme.get("logos")
    for index, logo in enumerate(logos if isinstance(logos, list) else [], start=1):
        if not isinstance(logo, dict):
            continue

        def geometry(px, logo=logo):
            cx = int(round(_num(logo.get("widthIn"), 1.0) * EMU_PER_INCH))
            return (int(round(_num(logo.get("xIn"), 0.0) * EMU_PER_INCH)),
                    int(round(_num(logo.get("yIn"), 0.0) * EMU_PER_INCH)),
                    cx, int(round(cx * px[1] / px[0])))

        add(f"Theme Logo {index}", logo, f"logo {index}", geometry)

    for offset, pic in enumerate(pictures):
        sp_tree.insert(2 + offset, pic)     # after nvGrpSpPr + grpSpPr

    # 4. release image relationships nothing references any more
    still_used = _referenced_rids(layout._element)
    for rid, rel in list(layout.part.rels.items()):
        if rel.reltype.endswith("/image") and rid not in still_used:
            layout.part.drop_rel(rid)


def apply_theme_to_base(prs, chapter_theme: Any,
                        asset_lookup: Optional[Mapping[str, str]]) -> List[str]:
    """Paint the theme chrome into the base slide layout(s) (BASE_LAYOUT only).

    Runs right after the base presentation is opened. Returns the names of the
    layouts that were rebuilt (empty, and the deck untouched, outside
    BASE_LAYOUT mode). Never raises for a bad theme asset.
    """
    if not is_base_layout(chapter_theme):
        return []
    asset_lookup = asset_lookup or {}
    rebuilt: List[str] = []
    layouts = prs.slide_layouts
    slide_w, slide_h = int(prs.slide_width), int(prs.slide_height)
    for index in _BUILDER_LAYOUT_INDEXES:
        if index >= len(layouts):
            continue
        layout = layouts[index]
        if not _layout_carries_chrome(layout):
            continue
        _rebuild_layout_chrome(layout, chapter_theme, asset_lookup, slide_w, slide_h)
        rebuilt.append(layout.name)
    return rebuilt


# ── P3: recolour + re-font the finished deck ────────────────────────────────

# The ONLY place the LT19 base colours are listed. Bridge until Phase 2 adds
# colour tokens to layouts: the builders hard-code these LT19 colours, so the
# finished deck is recoloured by role (primary / text / muted) from the theme
# palette. Everything else (white, light greys, the semantic orange / green /
# red, black) is deliberately left alone.
LT19_BASE_ROLES = {
    "primary": ("C8102E", "CF2030"),
    "text": ("222222", "111827", "334155", "333333"),
    "muted": ("666666", "9E9E9E"),
}

_HEX_RE = re.compile(r"^#?([0-9A-Fa-f]{6})$")
_NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}
_SYMBOL_FONT_RE = re.compile(r"^(symbol|wingdings.*|webdings)$", re.IGNORECASE)
_FONT_HINT_ATTRIBUTES = ("panose", "pitchFamily", "charset")


def _xpath(element, path: str):
    return etree._Element.xpath(element, path, namespaces=_NS)


def _palette_colour_map(palette: Any) -> dict:
    """``{old LT19 hex: new hex}`` for every palette role with a usable value."""
    mapping: dict = {}
    if not isinstance(palette, dict):
        return mapping
    for role, base_colours in LT19_BASE_ROLES.items():
        value = palette.get(role)
        if value is None:
            continue
        match = _HEX_RE.match(value) if isinstance(value, str) else None
        if not match:
            _warn("palette role %r has an unusable colour %r; leaving that role untouched", role, value)
            continue
        for base in base_colours:
            mapping[base] = match.group(1).upper()
    return mapping


def _recolour(root, mapping: Mapping[str, str]) -> int:
    changed = 0
    # srgbClr inside a:blip is an image recolour effect (duotone, ...): leave it.
    for element in _xpath(root, ".//a:srgbClr[not(ancestor::a:blip)]"):
        new = mapping.get((element.get("val") or "").upper())
        if new:
            element.set("val", new)
            changed += 1
    return changed


def _refont(root, font: str) -> int:
    changed = 0
    for element in _xpath(root, ".//a:latin | .//a:cs"):
        typeface = element.get("typeface")
        if not typeface or typeface.startswith("+") or _SYMBOL_FONT_RE.match(typeface.strip()):
            continue    # empty = inherit; "+mn-lt" = theme font (replaced below); symbol fonts are glyph sets
        element.set("typeface", font)
        for attribute in _FONT_HINT_ATTRIBUTES:    # hints of the old face no longer apply
            element.attrib.pop(attribute, None)
        changed += 1
    return changed


def _theme_parts(prs) -> list:
    parts, seen = [], set()
    for master in prs.slide_masters:
        part = master.part.part_related_by(RT.THEME)
        if part.partname not in seen:
            seen.add(part.partname)
            parts.append(part)
    return parts


def _restyle_theme_part(part, mapping: Mapping[str, str], font: Optional[str]) -> None:
    root = etree.fromstring(part.blob)
    changed = 0
    if mapping:
        # a:clrScheme slots whose colour is an LT19 base colour follow the role,
        # so schemeClr references (accent1, ...) follow the palette too.
        for element in _xpath(root, ".//a:clrScheme/*/a:srgbClr"):
            new = mapping.get((element.get("val") or "").upper())
            if new:
                element.set("val", new)
                changed += 1
    if font:
        for element in _xpath(root, ".//a:fontScheme/a:majorFont/a:latin | .//a:fontScheme/a:minorFont/a:latin"):
            element.set("typeface", font)
            for attribute in _FONT_HINT_ATTRIBUTES:
                element.attrib.pop(attribute, None)
            changed += 1
    if changed:
        part._blob = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def apply_theme_palette(prs, chapter_theme: Any) -> None:
    """Recolour and re-font the finished deck from the theme (BASE_LAYOUT only).

    Runs after every slide is built. Colours: the LT19 base colours of
    ``LT19_BASE_ROLES`` map to the theme palette's primary / text / muted in
    every slide part and every chart part those slides reference (image
    recolour effects inside ``a:blip`` are left alone), and in the presentation
    theme's colour scheme. ``fontFamily``: every ``a:latin`` / ``a:cs`` face
    (symbol fonts and ``+theme`` references excepted) and the theme font scheme.
    Then titles (``theme_titles``): primary colour, never italic; slide 1 is centred on
    the logo axis.  Last, ``keepOutZones`` (see ``theme_keepout``): text that intersects a zone is
    clipped to the free span and re-fitted with the final font.
    """
    if not is_base_layout(chapter_theme):
        return
    mapping = _palette_colour_map(chapter_theme.get("palette"))
    font = chapter_theme.get("fontFamily")
    font = font.strip() if isinstance(font, str) and font.strip() else None
    if mapping or font:
        roots = []
        for slide in prs.slides:
            roots.append(slide.part._element)
            for rel in slide.part.rels.values():
                if not rel.is_external and rel.reltype == RT.CHART:
                    roots.append(rel.target_part._element)
        for root in roots:
            if mapping:
                _recolour(root, mapping)
            if font:
                _refont(root, font)
        for part in _theme_parts(prs):
            _restyle_theme_part(part, mapping, font)

    # R5: titles take the theme primary and are never italic; the welcome slide's
    # text rides the logo axis.  Before the keep-out pass, which measures the result.
    from theme_titles import apply_title_size, apply_title_style, centre_welcome_slides
    apply_title_style(prs, chapter_theme)
    apply_title_size(prs, chapter_theme)
    centre_welcome_slides(prs)

    # keep text clear of the theme's keep-out zones, measured with the final font
    # (no-op without keepOutZones, so a theme that sets none is byte-identical)
    from theme_keepout import apply_keepout_zones
    apply_keepout_zones(prs, chapter_theme)

    # Title sizing and theme font replacement happen after saved layout controls.
    # Measure the final typography; already-fitting text retains its formatting.
    from template_text import fit_slide_text
    for slide in prs.slides:
        fit_slide_text(slide, marked_only=True)


# ── P4: page numbers ────────────────────────────────────────────────────────

_MIN_PAGE_NUMBER_PT = 6
_DIGIT_WIDTH_EM = 0.56      # widest digit of Arial / Calibri-class faces (Arial: 0.556 em)
_ALIGNMENTS = {"left": "LEFT", "center": "CENTER", "right": "RIGHT"}


def _emu(inches: Any, default: float = 0.0) -> int:
    return int(round(_num(inches, default) * EMU_PER_INCH))


def _page_number_font_size(size_pt: float, digits: int, width_in: float) -> float:
    """Shrink the font (never wrap or truncate) when the digits do not fit the box."""
    if width_in <= 0:
        return size_pt
    widest = digits * _DIGIT_WIDTH_EM * size_pt / 72.0
    if widest <= width_in:
        return size_pt
    fitted = int(width_in * 72.0 / (digits * _DIGIT_WIDTH_EM) * 2) / 2.0    # whole half points, rounded down
    return max(_MIN_PAGE_NUMBER_PT, min(size_pt, fitted))


def add_page_numbers(prs, chapter_theme: Any, asset_lookup: Optional[Mapping[str, str]]) -> int:
    """Add the theme's page number to every slide (BASE_LAYOUT + ``pageNumber`` only).

    The very last build step: numbers follow final deck order (1-based), so the
    palette pass has already run and cannot recolour them. Returns the number of
    slides numbered.
    """
    if not is_base_layout(chapter_theme):
        return 0
    settings = chapter_theme.get("pageNumber")
    if not isinstance(settings, dict):
        return 0

    from pptx.dml.color import RGBColor
    from pptx.enum.text import MSO_ANCHOR, MSO_AUTO_SIZE, PP_ALIGN
    from pptx.util import Pt

    asset_lookup = asset_lookup or {}
    min_digits = int(_num(settings.get("minDigits"), 2))
    width_in = _num(settings.get("widthIn"), 0.0)
    size_pt = _num(settings.get("fontSizePt"), 20.0)
    align = getattr(PP_ALIGN, _ALIGNMENTS.get(settings.get("align"), "CENTER"))
    colour = _HEX_RE.match(settings["color"]) if isinstance(settings.get("color"), str) else None
    if not colour:
        _warn("page number colour %r is unusable; leaving the default text colour", settings.get("color"))
    font = chapter_theme.get("fontFamily")
    font = font.strip() if isinstance(font, str) and font.strip() else None

    icon = settings.get("icon")
    icon_path = None
    if isinstance(icon, dict):
        resolved = _resolve_theme_image(icon.get("assetId"), asset_lookup, "page number icon")
        icon_path = resolved[0] if resolved else None

    count = 0
    for number, slide in enumerate(prs.slides, start=1):
        text = str(number).zfill(min_digits)
        box = slide.shapes.add_textbox(
            _emu(settings.get("xIn")), _emu(settings.get("yIn")),
            _emu(settings.get("widthIn")), _emu(settings.get("heightIn")))
        box.name = "Page Number"
        frame = box.text_frame
        frame.word_wrap = False
        frame.auto_size = MSO_AUTO_SIZE.NONE
        frame.margin_left = frame.margin_top = frame.margin_right = frame.margin_bottom = 0
        frame.vertical_anchor = MSO_ANCHOR.MIDDLE
        paragraph = frame.paragraphs[0]
        paragraph.alignment = align
        run = paragraph.add_run()
        run.text = text
        run.font.size = Pt(_page_number_font_size(size_pt, len(text), width_in))
        run.font.bold = bool(settings.get("bold"))
        if colour:
            run.font.color.rgb = RGBColor.from_string(colour.group(1).upper())
        if font:
            run.font.name = font
        if icon_path:
            picture = slide.shapes.add_picture(
                icon_path, _emu(icon.get("xIn")), _emu(icon.get("yIn")),
                _emu(icon.get("widthIn")), _emu(icon.get("heightIn")))
            picture.name = "Page Number Icon"
        count += 1
    return count


# ── P5: countdown timer style ───────────────────────────────────────────────

COUNTDOWN_PX_HEIGHT = 240           # the movie is always rendered 240 px tall
# Snip of the LT20 timer: "Rectangle: Single Corner Snipped" (snip1Rect) on slide 10
# of BNI PPT_05_OCT.pptx uses adj = 40466, applied to the short side.
SNIP_TOP_LEFT_RATIO = 0.40466
_TIMER_NUMBER_EM = 0.7              # number font size = 0.7 x the movie's short side
_DEJAVU_BOLD_FILE = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
_FONT_FILE_CACHE: dict = {}         # family -> resolved bold font file (a pure memo of fc-match)
_PRESET_GEOMETRY = {"rect": "rect", "rounded": "roundRect", "circle": "ellipse"}


@dataclasses.dataclass(frozen=True)
class CountdownStyle:
    """Every input of a styled countdown movie / poster (all of it is in the cache key)."""
    width: int                      # px
    height: int                     # px
    bg: str                         # "0xRRGGBB" (ffmpeg colour)
    fg: str
    font_file: Optional[str]

    def token(self) -> str:
        raw = f"{self.width}x{self.height}|{self.bg}|{self.fg}|{self.font_file or ''}"
        return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:10]


def resolve_bold_font_file(family: Optional[str]) -> Optional[str]:
    """Bold font file for ``family`` via ``fc-match``; DejaVu Sans Bold; else ``None``
    (ffmpeg then uses its own default font)."""
    key = family or None
    if key in _FONT_FILE_CACHE:
        return _FONT_FILE_CACHE[key]
    found: Optional[str] = None
    try:
        result = subprocess.run(
            ["fc-match", "-f", "%{file}", f"{family or 'sans'}:bold"],
            capture_output=True, text=True, timeout=10)
        candidate = (result.stdout or "").strip() if result.returncode == 0 else ""
        if candidate and os.path.isfile(candidate):
            found = candidate
    except (OSError, subprocess.SubprocessError):
        pass
    if found is None and os.path.isfile(_DEJAVU_BOLD_FILE):
        found = _DEJAVU_BOLD_FILE
    _FONT_FILE_CACHE[key] = found
    return found


def _ffmpeg_colour(value: Any) -> Optional[str]:
    match = _HEX_RE.match(value) if isinstance(value, str) else None
    return "0x" + match.group(1).upper() if match else None


def _timer_settings(chapter_theme: Any) -> Optional[dict]:
    if not is_base_layout(chapter_theme):
        return None
    timer = chapter_theme.get("timer")
    return timer if isinstance(timer, dict) else None


def timer_shape(chapter_theme: Any) -> str:
    """The theme's timer shape (``rect`` when the theme names none or an unknown one)."""
    timer = _timer_settings(chapter_theme) or {}
    shape = timer.get("shape")
    return shape if shape in ("rect", "rounded", "circle", "snip-top-left") else "rect"


def countdown_style(chapter_theme: Any, width_emu: Any, height_emu: Any) -> Optional[CountdownStyle]:
    """Style for the countdown movie in a ``width_emu`` x ``height_emu`` slot, or
    ``None`` (today's black square movie) outside BASE_LAYOUT or without ``timer``."""
    timer = _timer_settings(chapter_theme)
    if timer is None:
        return None
    palette = chapter_theme.get("palette")
    primary = palette.get("primary") if isinstance(palette, dict) else None
    bg = _ffmpeg_colour(timer.get("bgColor")) or _ffmpeg_colour(primary) or "0x000000"
    fg = _ffmpeg_colour(timer.get("textColor")) or "0xFFFFFF"

    height = COUNTDOWN_PX_HEIGHT
    width = COUNTDOWN_PX_HEIGHT
    w, h = _num(width_emu, 0.0), _num(height_emu, 0.0)
    if timer_shape(chapter_theme) != "circle" and w > 0 and h > 0:
        width = max(2, int(round(COUNTDOWN_PX_HEIGHT * w / h / 2.0)) * 2)     # even width

    family = timer.get("fontFamily") or chapter_theme.get("fontFamily") or None
    return CountdownStyle(width=width, height=height, bg=bg, fg=fg,
                          font_file=resolve_bold_font_file(family))


def apply_timer_shape(movie_shape, shape: str) -> None:
    """Give the countdown movie's ``p:pic`` the theme shape (never a flip: that mirrors the video)."""
    sp_pr = movie_shape._element.spPr
    prst = sp_pr.find(qn("a:prstGeom"))
    if shape in _PRESET_GEOMETRY:
        if prst is not None:
            prst.set("prst", _PRESET_GEOMETRY[shape])
        return
    if shape != "snip-top-left":
        return
    w, h = int(movie_shape.width), int(movie_shape.height)
    snip = int(round(min(w, h) * SNIP_TOP_LEFT_RATIO))
    custom = etree.fromstring(
        f'<a:custGeom {_NS_DECL}><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/>'
        '<a:rect l="0" t="0" r="r" b="b"/><a:pathLst>'
        f'<a:path w="{w}" h="{h}">'
        f'<a:moveTo><a:pt x="{snip}" y="0"/></a:moveTo>'
        f'<a:lnTo><a:pt x="{w}" y="0"/></a:lnTo>'
        f'<a:lnTo><a:pt x="{w}" y="{h}"/></a:lnTo>'
        f'<a:lnTo><a:pt x="0" y="{h}"/></a:lnTo>'
        f'<a:lnTo><a:pt x="0" y="{snip}"/></a:lnTo>'
        "<a:close/></a:path></a:pathLst></a:custGeom>"
    )
    if prst is not None:
        sp_pr.replace(prst, custom)
    else:
        sp_pr.insert(1, custom)
