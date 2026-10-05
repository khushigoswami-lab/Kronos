"""Actual PPTX rendering for layout-linked weekly member media."""

import copy
import os
import subprocess
import sys
from pathlib import Path

import pytest
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from member_intro_media import FFMPEG
from slide_templates import build_full_presentation


def _slot(name, kind, box, **kwargs):
    return {
        "id": f"slot-{name}",
        "name": name,
        "kind": kind,
        "bbox": dict(zip(("x", "y", "w", "h"), box)),
        **kwargs,
    }


def _document(with_media=True):
    slots = [
        _slot("title", "title", (0.5, 0.2, 12, 0.8), defaultFont={"family": "Calibri", "size": 30, "weight": 700, "color": "#C8102E"}, align="left"),
        _slot("photo", "photo_grid", (0.8, 1.5, 4.2, 4.4), photoShape="rect"),
        _slot("name", "names", (5.4, 1.8, 7, 0.8), defaultFont={"family": "Arial", "size": 28, "weight": 700, "color": "#123456"}, align="right"),
        _slot("category", "body", (5.4, 2.7, 7, 0.7)),
        _slot("company", "body", (5.4, 3.5, 7, 0.7)),
        _slot("next_presenter", "body", (0.5, 6.2, 12.333, 0.6)),
    ]
    if with_media:
        slots.append(_slot("product_media", "photo_grid", (6, 4, 6, 1.8), photoShape="rect", mediaFit="contain"))
    return {
        "version": 1,
        "templateKey": "weekly_presentation",
        "slots": slots,
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [
            {"id": "static-chrome", "type": "rect", "bbox": {"x": 8.8, "y": 3, "w": 4, "h": 3}, "fill": {"type": "solid", "color": "#C8102E"}},
        ],
    }


def _bounds(shape):
    return tuple(round(value / 914400, 3) for value in (shape.left, shape.top, shape.width, shape.height))


def _media_fixture(tmp_path):
    portrait = tmp_path / "portrait.png"
    Image.new("RGB", (80, 100), "green").save(portrait)
    video = tmp_path / "products.mp4"
    subprocess.run(
        [FFMPEG, "-y", "-f", "lavfi", "-i", "color=c=red:s=160x90:d=1:r=10", "-pix_fmt", "yuv420p", str(video)],
        check=True,
        capture_output=True,
    )
    return str(portrait), str(video)


def _deck(data, doc):
    return build_full_presentation(
        [{"template": "weekly_presentation", "data": data, "_origin_id": "weekly"}],
        chapter_id="chapter-a",
        kronos_chapter_id="reference-chapter",
        resolved_layouts={"weekly": doc},
    )


def _member(photo, video):
    return {
        "member_id": "member-a",
        "name": "Sasha Patel",
        "business_type": "IT > Software",
        "company": "Acme",
        "photo": photo,
        "productServiceVideo": video,
        "timer": 1,
        "next_presenter": "Vipul P",
    }


def test_linked_weekly_uses_saved_media_bbox_and_renders_media_above_chrome(tmp_path, monkeypatch):
    import templates_weekly

    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(tmp_path / "cache"))
    portrait, video = _media_fixture(tmp_path)
    deck = _deck(_member(portrait, video), _document())
    slide = Presentation(deck).slides[0]

    movie = next(shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA)
    chrome = next(shape for shape in slide.shapes if _bounds(shape) == (8.8, 3.0, 4.0, 3.0))
    assert _bounds(movie) == (6.0, 4.0, 6.0, 1.8)
    assert list(slide.shapes).index(movie) > list(slide.shapes).index(chrome)
    assert f'spid="{movie.shape_id}"' in slide._element.xml
    assert 'cmd="playFrom(0)"' in slide._element.xml


def test_old_weekly_layout_gets_bounded_media_fallback_without_mutating_document(tmp_path, monkeypatch):
    import templates_weekly

    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(tmp_path / "cache"))
    portrait, video = _media_fixture(tmp_path)
    document = _document(with_media=False)
    saved = copy.deepcopy(document)
    slide = Presentation(_deck(_member(portrait, video), document)).slides[0]

    movie = next(shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA)
    assert movie.left >= 0
    assert movie.top >= 0
    assert movie.left + movie.width <= 13.333 * 914400
    assert movie.top + movie.height <= 7.5 * 914400
    assert document == saved


@pytest.mark.skipif(
    not Path("/usr/bin/ffmpeg").exists(),
    reason="countdown uses the production PPT image's system ffmpeg; see native container check",
)
def test_linked_media_keeps_identity_chrome_and_countdown_autoplay(tmp_path, monkeypatch):
    import templates_weekly

    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(tmp_path / "cache"))
    portrait, video = _media_fixture(tmp_path)
    data = _member(portrait, video)
    data["show_timer"] = True
    slide = Presentation(_deck(data, _document())).slides[0]

    movies = [shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA]
    assert len(movies) == 2
    assert any(shape.has_text_frame and shape.text == "Sasha Patel" for shape in slide.shapes)
    assert any(_bounds(shape) == (8.8, 3.0, 4.0, 3.0) for shape in slide.shapes)
    targets = {
        target.get("spid")
        for target in slide._element.xpath(".//p:cmd[@cmd='playFrom(0)']//p:spTgt")
    }
    assert targets == {str(movie.shape_id) for movie in movies}


@pytest.mark.parametrize("with_media_slot", [True, False], ids=["saved-media-slot", "old-layout-fallback-box"])
def test_linked_weekly_without_approved_media_draws_nothing_in_the_media_window(tmp_path, monkeypatch, with_media_slot):
    import templates_weekly

    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(tmp_path / "cache"))
    portrait, _video = _media_fixture(tmp_path)
    data = _member(portrait, None)
    slide = Presentation(_deck(data, _document(with_media=with_media_slot))).slides[0]

    assert not [shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA]
    boxes = {_bounds(shape) for shape in slide.shapes}
    assert (6.0, 4.0, 6.0, 1.8) not in boxes
    # The only non-text, non-chrome pictures are the member portrait.
    pictures = [shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.PICTURE]
    assert all(_bounds(shape)[:2] == (0.8, 1.5) for shape in pictures)
    assert not [shape for shape in slide.shapes if shape.has_text_frame and "unavailable" in shape.text.lower()]
    assert not [shape for shape in slide.shapes if shape.has_text_frame and "not found" in shape.text.lower()]
    baseline = Presentation(_deck(data, _document(with_media=False))).slides[0]
    assert sorted(_bounds(shape) for shape in slide.shapes) == sorted(_bounds(shape) for shape in baseline.shapes)
