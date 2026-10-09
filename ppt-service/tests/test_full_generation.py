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
        lambda slides, output_path, **kwargs: FakePresentation(),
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


def test_build_slides_config_preserves_extraction_sensitive_branches(monkeypatch):
    """Changing the moved ordering or data-normalization branches breaks this."""
    import full_generation

    monkeypatch.setattr(
        full_generation,
        "MEETING_SLIDES",
        [
            {"id": "base", "template": "base_template", "fields": [], "order": 3},
            {
                "id": "fallback",
                "template": "fallback_template",
                "fields": [{"key": "title", "default": "Fallback title"}],
                "order": 4,
            },
            {
                "id": "cards",
                "template": "cards_template",
                "fields": [
                    {
                        "key": "people",
                        "type": "person_list",
                        "person_fields": ["name", "photo"],
                    },
                    {"key": "label", "default": "Roster"},
                ],
                "order": 5,
            },
            {
                "id": "recurring_a",
                "template": "recurring_template",
                "fields": [],
                "recurring_group": "repeat",
                "order": 6,
            },
            {
                "id": "recurring_b",
                "template": "recurring_template",
                "fields": [],
                "recurring_group": "repeat",
                "order": 7,
            },
            {
                "id": "override",
                "template": "fallback_template",
                "fields": [],
                "order": 8,
            },
        ],
    )

    configs = full_generation.build_slides_config(
        {
            "slides": {
                "base": {"value": "base"},
                "base__3": {"value": "third"},
                "base__2": {"value": "second"},
                "fallback": {},
                "cards": {
                    "_cards": [
                        {"name": "Ada", "photo": "ada.jpg"},
                        {"name": "Bea", "photo": "bea.jpg"},
                    ]
                },
                "recurring_a": {"message": "Copied"},
                "recurring_b": {"title": "Ignored title-only data"},
                "override": {"_template_key": "override_template"},
                "custom": {},
            },
            "enabled": {
                "base": True,
                "fallback": True,
                "cards": True,
                "recurring_a": True,
                "recurring_b": True,
                "override": True,
                "custom": True,
            },
            "slide_order": [
                "custom",
                "base",
                "fallback",
                "cards",
                "recurring_a",
                "recurring_b",
                "override",
            ],
            "custom_slide_defs": [
                {
                    "id": "custom",
                    "template": "custom_template",
                    "fields": [{"key": "title", "default": "Custom title"}],
                }
            ],
        }
    )

    assert configs == [
        {
            "template": "custom_template",
            "data": {"title": "Custom title"},
            "_origin_id": "custom",
        },
        {"template": "base_template", "data": {"value": "base"}, "_origin_id": "base"},
        {
            "template": "base_template",
            "data": {"value": "second"},
            "_origin_id": "base__2",
        },
        {
            "template": "base_template",
            "data": {"value": "third"},
            "_origin_id": "base__3",
        },
        {
            "template": "fallback_template",
            "data": {"title": "Fallback title"},
            "_origin_id": "fallback",
        },
        {
            "template": "cards_template",
            "data": {
                "people": [
                    {"name": "Ada", "photo": "ada.jpg"},
                    {"name": "Bea", "photo": "bea.jpg"},
                ],
                "label": "Roster",
            },
            "_origin_id": "cards",
        },
        {
            "template": "recurring_template",
            "data": {"message": "Copied"},
            "_origin_id": "recurring_a",
        },
        {
            "template": "recurring_template",
            "data": {"message": "Copied"},
            "_origin_id": "recurring_b",
        },
        {
            "template": "override_template",
            "data": {"_template_key": "override_template"},
            "_origin_id": "override",
        },
    ]


def test_generate_full_returns_400_only_for_no_renderable_slides(monkeypatch):
    """A renderer ValueError with the old message must not become a 400."""
    import app as app_module
    import full_generation

    no_renderable_error = getattr(full_generation, "NoRenderableSlidesError", None)
    assert no_renderable_error is not None
    monkeypatch.setattr(app_module, "cleanup_old_downloads", lambda: None)

    def raise_no_renderable(payload, output_path):
        raise no_renderable_error("No slides to generate")

    monkeypatch.setattr(app_module, "generate_full_deck", raise_no_renderable)
    no_renderable_response = app_module.app.test_client().post("/generate-full", json={})
    assert no_renderable_response.status_code == 400
    assert no_renderable_response.get_json() == {"error": "No slides to generate"}

    def raise_renderer_value_error(payload, output_path):
        raise ValueError("No slides to generate")

    monkeypatch.setattr(app_module, "generate_full_deck", raise_renderer_value_error)
    renderer_error_response = app_module.app.test_client().post("/generate-full", json={})
    assert renderer_error_response.status_code == 500
    assert renderer_error_response.get_json()["error"] == "No slides to generate"
