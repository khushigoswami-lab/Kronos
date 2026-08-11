import os
import sys

from pptx import Presentation

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from meeting_config import MEETING_SLIDES
from slide_templates import TEMPLATE_MAP
from theme import THEME_PATH


EXPECTED = {
    "slide_20a_triple_diamond_club": {
        "label": "Triple Diamond Club Members (18-23 lifetime sponsors)",
        "title": "Triple Diamond Club",
        "order": 20.1,
    },
    "slide_20b_four_diamonds_club": {
        "label": "Four Diamonds Club Members (24+ lifetime sponsors)",
        "title": "Four Diamonds Club",
        "order": 20.2,
    },
}


def _field(entry, key):
    return next(field for field in entry["fields"] if field["key"] == key)


def _new_presentation():
    return Presentation(THEME_PATH)


def test_diamond_config_contracts():
    ids = [entry["id"] for entry in MEETING_SLIDES]
    catalog_by_id = {entry["id"]: entry for entry in MEETING_SLIDES}

    for slide_id, expected in EXPECTED.items():
        assert ids.count(slide_id) == 1
        entry = catalog_by_id[slide_id]
        assert entry["label"] == expected["label"]
        assert entry["order"] == expected["order"]
        assert entry["section"] == "Clubs & Recognition"
        assert entry["template"] == "multi_person"
        assert _field(entry, "title")["default"] == expected["title"]
        people = _field(entry, "people")
        assert people["type"] == "person_list"
        assert people["count"] == 8
        assert people["person_fields"] == ["name", "role", "photo"]


def test_diamond_config_selects_a_renderable_multi_person_template():
    catalog_by_id = {entry["id"]: entry for entry in MEETING_SLIDES}

    for slide_id, expected in EXPECTED.items():
        entry = catalog_by_id[slide_id]
        presentation = _new_presentation()
        TEMPLATE_MAP[entry["template"]](presentation, {
            "title": expected["title"],
            "people": [{"name": "Test Member", "role": "Test Role", "photo": ""}],
        })
        assert len(presentation.slides) == 1
        slide = presentation.slides[0]
        assert any(
            expected["title"] in shape.text
            for shape in slide.shapes
            if hasattr(shape, "text")
        )
