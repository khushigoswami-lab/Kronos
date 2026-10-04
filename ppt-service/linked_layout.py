"""Dynamic slots for explicitly selected layouts; no asset or identity inference."""
import copy
import math
import os
import subprocess
import tempfile

import imageio_ffmpeg
from PIL import Image
from pptx.util import Inches

from master_layout import (
    _render_text,
    is_chapter_theme_element,
    is_managed_full_slide_video_document,
    render_chrome,
    render_elements,
    suppress_managed_full_slide_chrome,
)
from theme import _set_video_autoplay


SUPPORTED_TEMPLATES = frozenset({"video", "image_slide", "title_only"})


def _slot(doc, name, kind=None):
    matches = [s for s in doc.get("slots", []) if s.get("name") == name]
    if not matches and kind:
        matches = [s for s in doc.get("slots", []) if not s.get("name") and s.get("kind") == kind]
    if len(matches) > 1:
        raise ValueError("duplicate linked layout slot")
    if not matches:
        return None
    slot = matches[0]
    box = slot.get("bbox", {})
    if any(not isinstance(box.get(k), (int, float)) or not math.isfinite(box[k]) for k in ("x", "y", "w", "h")) or box["w"] <= 0 or box["h"] <= 0:
        raise ValueError("invalid linked layout slot geometry")
    return slot


def _text(slide, value, slot, fallback):
    if value is None or value == "":
        return
    config = slot or fallback
    _render_text(slide, {"text": str(value), "bbox": config["bbox"],
                         "font": config.get("defaultFont", fallback.get("defaultFont", {})),
                         "align": config.get("align", "center"),
                         "verticalAlign": config.get("verticalAlign", "middle"),
                         **({"textFrame": config["textFrame"]} if "textFrame" in config else {})})


def _path(value, lookup):
    if not isinstance(value, str) or not value:
        return None
    path = lookup.get(value, value)
    return path if isinstance(path, str) and os.path.isfile(path) else None


def _contain(box, width, height):
    scale = min(box["w"] / width, box["h"] / height)
    w, h = width * scale, height * scale
    return dict(x=box["x"] + (box["w"] - w) / 2,
                y=box["y"] + (box["h"] - h) / 2, w=w, h=h)


def _coords(box):
    return [Inches(box[k]) for k in ("x", "y", "w", "h")]


def _missing(slide, box, label, empty_state=None):
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.dml.color import RGBColor
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, *_coords(box))
    shape.fill.solid()
    if empty_state:
        from master_layout import _hex_to_rgb
        shape.fill.fore_color.rgb = _hex_to_rgb(empty_state["color"])
    else:
        shape.fill.fore_color.rgb = RGBColor(0, 0, 0)
    shape.line.fill.background()
    if empty_state:
        return
    _render_text(slide, {"text": label, "bbox": box, "align": "center",
                         "verticalAlign": "middle", "font": {"size": 16, "color": "#FFFFFF"}})


def _image(slide, path, box, fit, empty_state=None):
    if not path:
        _missing(slide, box, "Image unavailable", empty_state)
        return
    try:
        with Image.open(path) as source:
            width, height = source.size
        target = _contain(box, width, height) if fit == "contain" else box
        picture = slide.shapes.add_picture(path, *_coords(target))
        if fit == "cover":
            source_ratio, target_ratio = width / height, box["w"] / box["h"]
            if source_ratio > target_ratio:
                picture.crop_left = picture.crop_right = (1 - target_ratio / source_ratio) / 2
            else:
                picture.crop_top = picture.crop_bottom = (1 - source_ratio / target_ratio) / 2
    except (OSError, ValueError):
        _missing(slide, box, "Image unavailable", empty_state)


def _video(slide, path, box, fit, autoplay=True, empty_state=None):
    if not path:
        _missing(slide, box, "Video unavailable", empty_state)
        return
    try:
        reader = imageio_ffmpeg.read_frames(path)
        try:
            width, height = next(reader)["size"]
        finally:
            reader.close()
        target = _contain(box, width, height) if fit == "contain" else box
        # Match legacy black poster and autoplay. Contain embeds original bytes;
        # cover crops actual playback frames, not merely the poster XML.
        with tempfile.TemporaryDirectory(prefix="ppt-linked-media-") as folder:
            poster = os.path.join(folder, "poster.png")
            Image.new("RGB", (640, 360), "black").save(poster)
            prepared = path
            if fit == "cover" and abs(width / height - box["w"] / box["h"]) > .0001:
                from member_intro_media import _target_dimensions, _fit_filter
                output_width, output_height = _target_dimensions(box["w"], box["h"])
                prepared = os.path.join(folder, "cover.mp4")
                subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-i", path,
                                "-vf", _fit_filter(output_width, output_height, "cover"),
                                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
                                "-y", prepared], check=True, capture_output=True, timeout=180)
            movie = slide.shapes.add_movie(prepared, *_coords(target), mime_type="video/mp4",
                                           poster_frame_image=poster)
            if autoplay:
                _set_video_autoplay(slide, movie)
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError):
        _missing(slide, box, "Video unavailable", empty_state)


def render_linked_template(prs, template_key, data, *, resolved_layout, asset_lookup):
    """Render one supported linked slide; return False without side effects otherwise.

    The dispatcher supplies only server-selected documents. Names bind data;
    static element text, extracted shape order and filenames never bind data.
    """
    if template_key not in SUPPORTED_TEMPLATES:
        return False
    if resolved_layout.get("templateKey") != template_key:
        raise ValueError("linked layout template does not match runtime template")
    title = _slot(resolved_layout, "title", "title")
    subtitle = _slot(resolved_layout, "subtitle", "subtitle")
    media = _slot(resolved_layout, "video_path") if template_key == "video" else None
    if template_key == "image_slide":
        # Canonical source binding is image. These two exact legacy names are
        # supported only for this template, never guessed from arbitrary data.
        candidates = [_slot(resolved_layout, name) for name in ("image", "image_path", "photo")]
        candidates = [candidate for candidate in candidates if candidate is not None]
        if len(candidates) > 1:
            raise ValueError("conflicting image slot aliases")
        media = candidates[0] if candidates else None
    fit = (media or {}).get("mediaFit", "contain")
    if fit not in ("contain", "cover", "stretch"):
        raise ValueError("invalid linked media fit")
    media_type = (media or {}).get("mediaType", "video" if template_key == "video" else "image")
    if media_type not in ("image", "video"):
        raise ValueError("invalid linked media type")
    autoplay = (media or {}).get("autoPlay", True)
    if not isinstance(autoplay, bool):
        raise ValueError("invalid linked media autoplay")
    empty_state = (media or {}).get("emptyState")
    if empty_state is not None and (not isinstance(empty_state, dict) or empty_state.get("type") != "solid" or not isinstance(empty_state.get("color"), str)):
        raise ValueError("invalid linked media empty state")
    doc = copy.deepcopy(resolved_layout)
    managed_full_slide = (
        template_key == "video"
        and is_managed_full_slide_video_document(doc)
    )
    if template_key == "video" and media:
        # Exact old seeded orphan, replaced by the explicit dynamic media slot.
        # Other static media (including supplied video.mp4 assets) remains intact.
        doc["elements"] = [e for e in doc.get("elements", []) if not (
            e.get("id") == "video-frame" and e.get("type") == "media"
            and e.get("assetId") == "video.mp4" and not e.get("url")
            and not _path("video.mp4", asset_lookup)
            and not any(os.path.isfile(p) for p in (
                os.path.join(os.path.dirname(__file__), "static", "assets", "video.mp4"),
                os.path.join(os.path.dirname(__file__), "static", "assets", "video.mp4.mp4"),
                os.path.join(os.path.dirname(__file__), "..", "public", "video.mp4"),
                os.path.join(os.path.dirname(__file__), "..", "public", "videos", "video.mp4"))))]
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    if managed_full_slide:
        suppress_managed_full_slide_chrome(slide)
    else:
        render_chrome(slide, doc, asset_lookup=asset_lookup)
        title_fallback = {"bbox": {"x": .5, "y": .15, "w": 12.333, "h": .9},
                          "defaultFont": {"size": 40, "weight": 700, "color": "#C8102E"}}
        if template_key == "title_only":
            title_fallback["bbox"] = {"x": 1, "y": .8 if data.get("subtitle") else 1.5, "w": 11, "h": 1.5}
        _text(slide, data.get("title"), title, title_fallback)
        _text(slide, data.get("subtitle"), subtitle,
              {"bbox": {"x": 1, "y": 2.5, "w": 11, "h": 1.5}, "defaultFont": {"size": 38, "color": "#C8102E"}})
        for name, kind in (("body", "body"), ("name", "names")):
            bound = _slot(resolved_layout, name, kind)
            if bound:
                _text(slide, data.get(name), bound, bound)
    if template_key == "video":
        raw_full_bleed = data.get("full_bleed")
        full_bleed = not bool(data.get("title")) if raw_full_bleed is None else str(raw_full_bleed).lower() in ("true", "1", "yes")
        default_box = {"x": 0, "y": 0, "w": 13.333, "h": 7.5} if full_bleed else {"x": 2, "y": 1.35, "w": 9.333, "h": 5}
        path = _path(data.get("video_path"), asset_lookup)
        box = (media or {}).get("bbox", default_box)
        if media_type == "video":
            _video(slide, path, box, fit, autoplay, empty_state)
        else:
            _image(slide, path, box, fit, empty_state)
    elif template_key == "image_slide":
        path = _path(data.get("image") or data.get("photo"), asset_lookup)
        box = (media or {}).get("bbox", {"x": 2.1665, "y": 1.3, "w": 9, "h": 5})
        if media_type == "video":
            _video(slide, path, box, fit, autoplay, empty_state)
        else:
            _image(slide, path, box, fit, empty_state)
    if managed_full_slide:
        # No fallback boxes are allowed in a chrome-free full-slide layout:
        # text appears only when the saved managed document contains its own
        # typed slot, and deliberate non-brand overlays remain above media.
        if title:
            _text(slide, data.get("title"), title, title)
        if subtitle:
            _text(slide, data.get("subtitle"), subtitle, subtitle)
        for name, kind in (("body", "body"), ("name", "names")):
            bound = _slot(resolved_layout, name, kind)
            if bound:
                _text(slide, data.get(name), bound, bound)
        render_elements(
            slide,
            [element for element in doc.get("elements", []) if not is_chapter_theme_element(element)],
            asset_lookup,
        )
    return True
