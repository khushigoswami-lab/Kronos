"""Characterization tests for the extracted full-deck generation service."""
import os
import sys

import pytest


THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)


def test_generate_full_deck_returns_rendered_count_and_normalized_origin_keys(
    tmp_path, monkeypatch
):
    """Removing origin-key normalization would make this contract fail."""
    try:
        import full_generation
    except ModuleNotFoundError:
        pytest.fail("full_generation module has not been extracted yet")

    class FakePresentation:
        slides = [object(), object(), object()]
        _origin_keys = ["slide_a", "slide_b__2", None]

    monkeypatch.setattr(
        full_generation,
        "MEETING_SLIDES",
        [
            {"id": "slide_a", "template": "title_only", "fields": [], "order": 1},
            {"id": "slide_b", "template": "title_only", "fields": [], "order": 2},
        ],
    )
    monkeypatch.setattr(
        full_generation,
        "build_full_presentation",
        lambda slides, output_path: FakePresentation(),
    )
    result = full_generation.generate_full_deck(
        {
            "slides": {"slide_a": {}, "slide_b": {}},
            "enabled": {"slide_a": True, "slide_b": True},
            "slide_order": ["slide_a", "slide_b"],
            "custom_slide_defs": [],
        },
        str(tmp_path / "deck.pptx"),
    )
    assert result == full_generation.GenerationResult(
        slides_count=3,
        slide_keys=["slide_a", "slide_b", None],
    )


def test_generate_full_deck_rejects_payload_with_no_renderable_slides(tmp_path):
    """Removing the empty-config guard would make this contract fail."""
    try:
        from full_generation import generate_full_deck
    except ModuleNotFoundError:
        pytest.fail("full_generation module has not been extracted yet")

    with pytest.raises(ValueError, match="No slides to generate"):
        generate_full_deck(
            {
                "slides": {},
                "enabled": {"__strict__": False},
                "slide_order": [],
                "custom_slide_defs": [],
            },
            str(tmp_path / "deck.pptx"),
        )
