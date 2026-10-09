"""Skip-safe full decks; direct rendering remains strict."""
import json
import logging
import os
import re
import sys
from zipfile import ZipFile

import pytest
from PIL import Image
from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import full_generation
import slide_templates


def entry(key, template="title_only", label=None):
    return {"template": template, "data": {"title": key}, "_origin_id": key,
            "label": label or key}


@pytest.fixture
def partial_failure(monkeypatch, tmp_path):
    photo = tmp_path / "private-photo.png"
    Image.new("RGB", (8, 8), "red").save(photo)

    def broken(prs, data):
        for _ in range(2):
            slide = prs.slides.add_slide(prs.slide_layouts[6])
            slide.shapes.add_picture(str(photo), 0, 0)
        raise ValueError(f"private failure at {photo}")

    monkeypatch.setitem(slide_templates.TEMPLATE_MAP, "broken", broken)
    return photo


def test_partial_pages_and_relationships_are_removed_neighbors_keep_order(
    partial_failure, tmp_path, caplog
):
    output = tmp_path / "deck.pptx"
    configs = [entry("before"), entry("role__copy__2", "broken", "Test Role"), entry("after")]
    with caplog.at_level(logging.WARNING):
        prs = slide_templates.build_full_presentation(configs, str(output), isolate_slides=True)
    assert len(prs.slides) == 2
    assert prs._origin_keys == ["before", "after"]
    warning, = prs._omitted_slides
    assert warning["slide_key"] == "role__copy"
    assert warning["label"] == "Test Role"
    assert warning["reason"] == "The slide could not be built."
    assert re.fullmatch(r"[a-f0-9]{12}", warning["diagnostic_id"])
    assert len(Presentation(str(output)).slides) == 2
    with ZipFile(output) as package:
        slides = [name for name in package.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", name)]
        assert len(slides) == 2
        assert partial_failure.read_bytes() not in [
            package.read(name) for name in package.namelist() if name.startswith("ppt/media/")
        ]
    assert caplog.text.count("slide_omitted") == 1
    assert warning["diagnostic_id"] in caplog.text
    assert str(partial_failure) not in caplog.text + json.dumps(warning)
    assert "Traceback" not in caplog.text + json.dumps(warning)


def test_default_direct_caller_still_raises(partial_failure):
    with pytest.raises(ValueError, match="private failure"):
        slide_templates.build_full_presentation([entry("bad", "broken")])


def test_missing_linked_document_is_skipped(tmp_path):
    prs = slide_templates.build_full_presentation(
        [entry("before"), entry("missing", label="Test Layout"), entry("after")],
        str(tmp_path / "layout.pptx"), linked_layout_keys=["missing"], isolate_slides=True,
    )
    assert prs._origin_keys == ["before", "after"]
    assert prs._omitted_slides[0]["reason"] == "Its layout is missing."


def test_malformed_image_reason_never_exposes_path(monkeypatch, tmp_path):
    invalid = tmp_path / "private-member-photo.jpg"
    invalid.write_bytes(b"not an image")

    def unreadable(prs, data):
        slide = prs.slides.add_slide(prs.slide_layouts[6])
        slide.shapes.add_picture(str(invalid), 0, 0)

    monkeypatch.setitem(slide_templates.TEMPLATE_MAP, "unreadable", unreadable)
    prs = slide_templates.build_full_presentation(
        [entry("bad", "unreadable"), entry("after")], str(tmp_path / "photo.pptx"),
        isolate_slides=True,
    )
    assert prs._omitted_slides[0]["reason"] == "A photo or file could not be read."
    assert str(invalid) not in json.dumps(prs._omitted_slides)


def test_generate_full_deck_opts_in_and_returns_omissions(partial_failure, tmp_path, monkeypatch):
    monkeypatch.setattr(full_generation, "MEETING_SLIDES", [])
    result = full_generation.generate_full_deck({
        "slides": {"role__copy": {}, "after": {}},
        "custom_slide_defs": [
            {"id": "role__copy", "template": "broken", "label": "Test Role"},
            {"id": "after", "template": "title_only", "label": "After"},
        ],
    }, str(tmp_path / "full.pptx"))
    assert result.slide_keys == ["after"]
    assert result.omitted[0]["slide_key"] == "role__copy"
    assert result.omitted[0]["label"] == "Test Role"


def test_all_failed_is_a_clear_failure(partial_failure, tmp_path, monkeypatch):
    monkeypatch.setattr(full_generation, "MEETING_SLIDES", [])
    with pytest.raises(ValueError, match="All slides failed") as failure:
        full_generation.generate_full_deck({
            "custom_slide_defs": [{"id": "bad", "template": "broken"}],
        }, str(tmp_path / "empty.pptx"))
    assert type(failure.value).__name__ == "AllSlidesFailedError"


@pytest.mark.parametrize("method", ["apply_theme_palette", "add_page_numbers"])
def test_post_loop_failure_is_not_swallowed(monkeypatch, tmp_path, method):
    def fail(*args):
        raise ValueError("deck finalization failed")
    monkeypatch.setattr(slide_templates, method, fail)
    with pytest.raises(ValueError, match="deck finalization failed"):
        slide_templates.build_full_presentation([entry("good")], str(tmp_path / "deck.pptx"), isolate_slides=True)


def test_base_exception_is_not_swallowed(monkeypatch, tmp_path):
    def interrupt(prs, data):
        raise KeyboardInterrupt()
    monkeypatch.setitem(slide_templates.TEMPLATE_MAP, "interrupt", interrupt)
    with pytest.raises(KeyboardInterrupt):
        slide_templates.build_full_presentation([entry("bad", "interrupt")], str(tmp_path / "deck.pptx"), isolate_slides=True)


def test_generation_result_old_constructor_and_suffix_contract(monkeypatch, tmp_path):
    assert full_generation.GenerationResult(3, ["a"]).omitted == []
    monkeypatch.setattr(full_generation, "MEETING_SLIDES", [])
    result = full_generation.generate_full_deck({
        "custom_slide_defs": [{"id": "role__copy", "template": "title_only"}],
    }, str(tmp_path / "key.pptx"))
    assert result.slide_keys == ["role__copy"]


def test_runtime_warning_uses_current_catalog_label(monkeypatch, tmp_path, partial_failure):
    monkeypatch.setattr(full_generation, "MEETING_SLIDES", [
        {"id": "bad", "template": "broken", "label": "Original Label", "fields": []},
        {"id": "good", "template": "title_only", "fields": []},
    ])
    result = full_generation.generate_full_deck({"slide_labels": {"bad": "Current Test Label"}}, str(tmp_path / "labels.pptx"))
    assert result.omitted[0]["label"] == "Current Test Label"
