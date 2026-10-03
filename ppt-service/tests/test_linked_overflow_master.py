"""Regression and negative tests for numeric overflow layout inheritance."""
import io
from pathlib import Path
import sys

from pptx import Presentation
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from slide_templates import build_full_presentation


def slot(name, kind, bbox, size=24, **extra):
    return {
        "id": name,
        "name": name,
        "kind": kind,
        "bbox": bbox,
        "defaultFont": {"family": "Arial", "size": size, "weight": 700, "color": "#123456"},
        "align": "left",
        **extra,
    }


def doc(template="title_only", slots=None):
    return {
        "version": 1,
        "templateKey": template,
        "background": {"type": "solid", "color": "#EEEEEE"},
        "slots": slots or [slot("title", "title", {"x": 1.5, "y": 0.5, "w": 7.0, "h": 1.2})],
        "elements": [
            {
                "id": "static-band",
                "type": "rect",
                "bbox": {"x": 0, "y": 0, "w": 13.333, "h": 7.5},
                "fill": {"type": "solid", "color": "#EEEEEE"},
            }
        ],
    }


def shape_bbox(shape):
    return tuple(round(float(v) / 914400, 5) for v in [shape.left, shape.top, shape.width, shape.height])


def test_overflow_inherits_selected_base_geometry_and_preserves_origins(tmp_path):
    """Base plus __2 and __3 receive same selected layout geometry and retain origins."""
    slides_config = [
        {"template": "title_only", "_origin_id": "slide_birthdays", "data": {"title": "Birthdays 1"}},
        {"template": "title_only", "_origin_id": "slide_birthdays__2", "data": {"title": "Birthdays 2"}},
        {"template": "title_only", "_origin_id": "slide_birthdays__3", "data": {"title": "Birthdays 3"}},
    ]
    base_layout = doc("title_only", [slot("title", "title", {"x": 1.5, "y": 0.5, "w": 7.0, "h": 1.2})])
    out_file = tmp_path / "inherited_overflow.pptx"

    prs = build_full_presentation(
        slides_config,
        output_path=str(out_file),
        resolved_layouts={"slide_birthdays": base_layout},
        linked_layout_keys=["slide_birthdays", "slide_birthdays__2", "slide_birthdays__3"],
    )

    assert prs._origin_keys == ["slide_birthdays", "slide_birthdays__2", "slide_birthdays__3"]
    assert len(prs.slides) == 3

    reloaded = Presentation(str(out_file))
    assert len(reloaded.slides) == 3
    for idx, slide in enumerate(reloaded.slides):
        expected_title = f"Birthdays {idx + 1}"
        title_shape = next(s for s in slide.shapes if s.has_text_frame and s.text == expected_title)
        assert shape_bbox(title_shape) == (1.5, 0.5, 7.0, 1.2)


def test_exact_none_takes_precedence_over_base():
    """Explicit None in resolved_layouts for overflow origin takes precedence."""
    slides_config = [
        {"template": "title_only", "_origin_id": "slide_birthdays__2", "data": {"title": "Birthdays 2"}}
    ]
    with pytest.raises(ValueError, match="selected linked layout document is missing"):
        build_full_presentation(
            slides_config,
            resolved_layouts={"slide_birthdays": doc("title_only"), "slide_birthdays__2": None},
            linked_layout_keys=["slide_birthdays", "slide_birthdays__2"],
        )


def test_missing_base_document_fails():
    """Missing base document in resolved_layouts never falls back."""
    slides_config = [
        {"template": "title_only", "_origin_id": "slide_birthdays__2", "data": {"title": "Birthdays 2"}}
    ]
    with pytest.raises(ValueError, match="selected linked layout document is missing"):
        build_full_presentation(
            slides_config,
            resolved_layouts={"slide_birthdays": None},
            linked_layout_keys=["slide_birthdays", "slide_birthdays__2"],
        )


def test_unselected_base_does_not_inherit():
    """Unselected base origin in linked_layout_keys prevents inheritance."""
    slides_config = [
        {"template": "title_only", "_origin_id": "slide_birthdays__2", "data": {"title": "Birthdays 2"}}
    ]
    with pytest.raises(ValueError, match="selected linked layout document is missing"):
        build_full_presentation(
            slides_config,
            resolved_layouts={"slide_birthdays": doc("title_only")},
            linked_layout_keys=["slide_birthdays__2"],
        )


def test_arbitrary_suffix_does_not_inherit():
    """Non-numeric arbitrary suffix never falls back to base layout."""
    slides_config = [
        {"template": "title_only", "_origin_id": "slide_birthdays__custom", "data": {"title": "Custom"}}
    ]
    with pytest.raises(ValueError, match="selected linked layout document is missing"):
        build_full_presentation(
            slides_config,
            resolved_layouts={"slide_birthdays": doc("title_only")},
            linked_layout_keys=["slide_birthdays", "slide_birthdays__custom"],
        )


def test_unrelated_origin_does_not_inherit():
    """Unrelated origin without base match never falls back."""
    slides_config = [
        {"template": "title_only", "_origin_id": "slide_other", "data": {"title": "Other"}}
    ]
    with pytest.raises(ValueError, match="selected linked layout document is missing"):
        build_full_presentation(
            slides_config,
            resolved_layouts={"slide_birthdays": doc("title_only")},
            linked_layout_keys=["slide_birthdays", "slide_other"],
        )


def test_unsupported_template_fails():
    """Unsupported template fails closed with unsupported selected layout template."""
    slides_config = [
        {"template": "unsupported_template_xyz", "_origin_id": "slide_birthdays__2", "data": {}}
    ]
    with pytest.raises(ValueError, match="unsupported selected layout template"):
        build_full_presentation(
            slides_config,
            resolved_layouts={"slide_birthdays": doc("title_only")},
            linked_layout_keys=["slide_birthdays", "slide_birthdays__2"],
        )


def test_exact_override_geometry_takes_precedence(tmp_path):
    """Exact overflow layout entry in resolved_layouts overrides base geometry."""
    slides_config = [
        {"template": "title_only", "_origin_id": "slide_birthdays", "data": {"title": "Base"}},
        {"template": "title_only", "_origin_id": "slide_birthdays__2", "data": {"title": "Override"}},
    ]
    base_doc = doc("title_only", [slot("title", "title", {"x": 1.0, "y": 0.5, "w": 6.0, "h": 1.0})])
    override_doc = doc("title_only", [slot("title", "title", {"x": 3.0, "y": 2.0, "w": 4.0, "h": 0.8})])

    prs = build_full_presentation(
        slides_config,
        output_path=str(tmp_path / "override.pptx"),
        resolved_layouts={"slide_birthdays": base_doc, "slide_birthdays__2": override_doc},
        linked_layout_keys=["slide_birthdays", "slide_birthdays__2"],
    )

    assert prs._origin_keys == ["slide_birthdays", "slide_birthdays__2"]
    base_title = next(s for s in prs.slides[0].shapes if s.has_text_frame and s.text == "Base")
    override_title = next(s for s in prs.slides[1].shapes if s.has_text_frame and s.text == "Override")
    assert shape_bbox(base_title) == (1.0, 0.5, 6.0, 1.0)
    assert shape_bbox(override_title) == (3.0, 2.0, 4.0, 0.8)


def test_legacy_no_layout_behavior_preserved(tmp_path):
    """Unselected decks preserve original no-layout behavior and _origin_keys."""
    slides_config = [
        {"template": "title_only", "_origin_id": "slide_birthdays", "data": {"title": "Base"}},
        {"template": "title_only", "_origin_id": "slide_birthdays__2", "data": {"title": "Overflow"}},
    ]
    prs = build_full_presentation(
        slides_config,
        output_path=str(tmp_path / "legacy.pptx"),
        resolved_layouts={},
        linked_layout_keys=[],
    )
    assert prs._origin_keys == ["slide_birthdays", "slide_birthdays__2"]
    assert len(prs.slides) == 2
