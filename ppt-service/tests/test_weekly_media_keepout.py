"""Weekly text keeps clear of a resolved member-media window."""
from copy import deepcopy

from pptx import Presentation
from pptx.util import Inches

import templates_weekly
from slide_templates import build_full_presentation


LT19_MEDIA = {"x": 8.468949, "y": 1.778776, "w": 4.0, "h": 4.0}
LT20_MEDIA = {"x": 9.839, "y": 1.596, "w": 2.955, "h": 3.979}
TEXT_NAMES = ("Viral Shah", "Software", "Viral Systems", "Next Presenter – Aakash Shah")


def _slot(name, kind, bbox, *, font=None, **extra):
    slot = {"name": name, "kind": kind, "bbox": bbox}
    if font:
        slot["defaultFont"] = font
    slot.update(extra)
    return slot


def _master(media_box):
    """The real LT19/LT20 Weekly slot geometry from stagecheck.json."""
    if media_box == LT19_MEDIA:
        text = [
            _slot("name", "names", {"x": 4.7, "y": 1.55, "w": 8.3, "h": .95}, font={"family": "Calibri", "size": 44, "weight": 700, "color": "#C8102E"}, verticalAlign="top"),
            _slot("business_type", "body", {"x": 4.7, "y": 2.6, "w": 8.3, "h": 1.1}, font={"family": "Calibri", "size": 40, "weight": 700, "color": "#222222"}),
            _slot("company", "body", {"x": 4.7, "y": 3.75, "w": 8.3, "h": 1.3}, font={"family": "Calibri", "size": 48, "weight": 700, "color": "#C8102E"}),
            _slot("next_presenter", "body", {"x": 4.7, "y": 5.1, "w": 8.3, "h": .85}, font={"family": "Calibri", "size": 20, "weight": 400, "color": "#555555"}),
        ]
    else:
        text = [
            _slot("name", "names", {"x": 5.104, "y": 2.938, "w": 4.55, "h": 1.2}, font={"family": "Arial", "size": 50, "weight": 700, "color": "#3B48AE"}),
            _slot("business_type", "body", {"x": 5.104, "y": 3.923, "w": 4.55, "h": .5}, font={"family": "Arial", "size": 30, "weight": 400, "color": "#5D6268"}),
            _slot("company", "body", {"x": 5.104, "y": 4.323, "w": 4.55, "h": 1.1}, font={"family": "Arial", "size": 50, "weight": 400, "color": "#3B48AE"}),
            _slot("next_presenter", "body", {"x": 5.104, "y": 5.56, "w": 4.55, "h": .6}, font={"family": "Arial", "size": 20, "weight": 400, "color": "#5D6268"}),
        ]
    return {
        "templateKey": "weekly_presentation", "meta": {"sourceStaticMode": "replace"},
        "background": {"type": "color", "value": "#FFFFFF"}, "elements": [],
        "slots": [
            _slot("title", "title", {"x": .5, "y": .2, "w": 12, "h": .8}),
            _slot("photo", "photo_grid", {"x": .55, "y": 1.5, "w": 3.8, "h": 4.5}),
            *text,
            _slot("timer", "body", {"x": 10.2, "y": 6.2, "w": 1.3, "h": 1.3}),
            _slot("video_path", "photo_grid", media_box, mediaFit=None, mediaType=None),
        ],
    }


def _deck(document, data):
    return Presentation(build_full_presentation(
        [{"template": "weekly_presentation", "_origin_id": "weekly", "data": data}],
        chapter_id="chapter", kronos_chapter_id="kronos", resolved_layouts={"weekly": document},
        linked_layout_keys=["weekly"],
    ))


def _shape(slide, text):
    return next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == text)


def _right(shape):
    return (shape.left + shape.width) / Inches(1)


def _data(video_path=""):
    return {"name": "Viral Shah", "business_type": "Software", "company": "Viral Systems",
            "next_presenter": "Aakash Shah", "photo": "", "show_timer": False, "video_path": video_path}


def test_lt19_media_clamps_each_overlapping_text_slot_before_its_real_window(monkeypatch, tmp_path):
    """Deleting the media keep-out must let LT19's 8.3-in text boxes overlap its window."""
    clip = tmp_path / "intro.mp4"
    clip.write_bytes(b"clip")
    monkeypatch.setattr(templates_weekly, "_resolve_intro", lambda *args: str(clip))
    monkeypatch.setattr(templates_weekly, "_add_slot_movie", lambda *args: None)
    monkeypatch.setattr(templates_weekly, "prepare_intro_poster", lambda *args: None)

    deck = _deck(_master(LT19_MEDIA), _data(str(clip)))
    slide = deck.slides[0]

    for text in TEXT_NAMES:
        assert _right(_shape(slide, text)) <= LT19_MEDIA["x"] - .10 + 1e-6


def test_lt20_media_keeps_its_already_clear_real_slot_width(monkeypatch, tmp_path):
    clip = tmp_path / "intro.mp4"
    clip.write_bytes(b"clip")
    monkeypatch.setattr(templates_weekly, "_resolve_intro", lambda *args: str(clip))
    monkeypatch.setattr(templates_weekly, "_add_slot_movie", lambda *args: None)
    monkeypatch.setattr(templates_weekly, "prepare_intro_poster", lambda *args: None)

    deck = _deck(_master(LT20_MEDIA), _data(str(clip)))
    slide = deck.slides[0]

    for text in TEXT_NAMES:
        assert round(_right(_shape(slide, text)), 3) == 9.654


def test_lt19_text_stays_at_its_saved_width_when_media_does_not_resolve():
    with_slot = _master(LT19_MEDIA)
    without_slot = deepcopy(with_slot)
    without_slot["slots"] = [slot for slot in without_slot["slots"] if slot["name"] != "video_path"]

    with_media_slot = _deck(with_slot, _data()).slides[0]
    plain = _deck(without_slot, _data()).slides[0]

    assert [_right(_shape(with_media_slot, text)) for text in TEXT_NAMES] == [
        _right(_shape(plain, text)) for text in TEXT_NAMES
    ]
