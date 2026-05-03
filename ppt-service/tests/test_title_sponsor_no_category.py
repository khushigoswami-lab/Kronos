# ppt-service/tests/test_title_sponsor_no_category.py
"""C7 — Title Sponsor slide schema must not expose a category field."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from meeting_config import MEETING_SLIDES

def test_title_sponsor_has_no_category_field():
    slide = next(s for s in MEETING_SLIDES if s["id"] == "slide_05_title_sponsor")
    field_keys = [f["key"] for f in slide["fields"]]
    assert "category" not in field_keys, (
        f"slide_05_title_sponsor must not expose 'category' field. Current fields: {field_keys}"
    )

def test_title_sponsor_still_has_essential_fields():
    slide = next(s for s in MEETING_SLIDES if s["id"] == "slide_05_title_sponsor")
    field_keys = [f["key"] for f in slide["fields"]]
    for required in ["title", "name", "photo"]:
        assert required in field_keys, f"{required!r} must remain in slide_05_title_sponsor schema"
