"""Regression: omit the optional R&T Power Slot when it has no presenters."""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from slide_templates import build_full_presentation  # noqa: E402


@pytest.mark.parametrize("data", [
    {},
    {"people": []},
    {"people": [{}]},
])
def test_empty_rnt_power_slot_does_not_emit_title_only_placeholder(tmp_path, data):
    output = tmp_path / "empty-power-slot.pptx"
    presentation = build_full_presentation([
        {
            "template": "multi_person",
            "_origin_id": "slide_66b_power_slot",
            "data": {"title": "Power Slot", **data},
        },
        {
            "template": "multi_person",
            "_origin_id": "control-members",
            "data": {
                "title": "Control Members",
                "people": [{"name": "Visible Member", "role": "Member"}],
            },
        },
    ], str(output), chapter_id="other", kronos_chapter_id="kronos")

    assert presentation._origin_keys == ["control-members"]
    assert len(presentation.slides) == 1


def test_populated_rnt_power_slot_still_renders(tmp_path):
    output = tmp_path / "populated-power-slot.pptx"
    presentation = build_full_presentation([
        {
            "template": "multi_person",
            "_origin_id": "slide_66b_power_slot",
            "data": {
                "title": "Power Slot",
                "people": [{"name": "Slot Presenter", "role": "Speaker"}],
            },
        },
    ], str(output), chapter_id="other", kronos_chapter_id="kronos")

    assert presentation._origin_keys == ["slide_66b_power_slot"]
    assert len(presentation.slides) == 1


def test_empty_non_power_slot_multi_person_keeps_its_existing_title_slide(tmp_path):
    output = tmp_path / "ordinary-empty-grid.pptx"
    presentation = build_full_presentation([
        {
            "template": "multi_person",
            "_origin_id": "ordinary-empty-grid",
            "data": {"title": "Ordinary Empty Grid", "people": []},
        },
    ], str(output), chapter_id="other", kronos_chapter_id="kronos")

    assert presentation._origin_keys == ["ordinary-empty-grid"]
    assert len(presentation.slides) == 1
