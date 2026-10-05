"""A sponsor slide with several members must never fail the whole deck.

The legacy photos+names Gold Sponsor master (fixture copied verbatim from the
live master document) binds single-card ``photos``/``names``/``roles`` shapes.
With two or more members the legacy builder emits a grid, so the bound
re-layout cannot place one role shape; that used to raise ``ValueError`` and
fail the whole generation job.
"""
import json
import logging
from pathlib import Path
import sys

import pytest
from pptx import Presentation

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from slide_templates import build_full_presentation

FIXTURE = Path(__file__).parent / "fixtures" / "gold_sponsor_portrait_master.json"


def _document():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))["layout"]["document"]


def _deck(count, mode="COMPANY_INFO"):
    people = [
        {"name": f"Sponsor {i}", "role": f"Company {i}", "photo": "", "company": f"Company {i}"}
        for i in range(1, count + 1)
    ]
    return Presentation(build_full_presentation(
        [{"template": "multi_person", "_origin_id": "gold", "data": {
            "title": "Gold Sponsor", "roleDisplayMode": mode, "people": people,
        }}], resolved_layouts={"gold": _document()}, linked_layout_keys=["gold"],
    ))


def _texts(deck):
    return [s.text_frame.text for slide in deck.slides for s in slide.shapes if s.has_text_frame]


@pytest.mark.parametrize("count", [1, 2, 3])
def test_gold_sponsor_master_renders_every_member_exactly_once(count):
    deck = _deck(count)
    text = "\n".join(_texts(deck))
    for i in range(1, count + 1):
        assert text.count(f"Sponsor {i}") == 1, text


def test_unsatisfiable_bound_placement_logs_a_warning_instead_of_raising(caplog):
    with caplog.at_level(logging.WARNING):
        _deck(2)
    assert any("bound layout" in record.getMessage().lower() for record in caplog.records)
