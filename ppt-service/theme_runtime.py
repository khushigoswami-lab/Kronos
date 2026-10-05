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
import logging
import os
from typing import Any, Iterator, List, Mapping, Optional

from lxml import etree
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
