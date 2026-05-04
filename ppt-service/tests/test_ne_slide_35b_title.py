"""
N1 (2026-05-04): slide_35b_networking_education_slides should render with the
title "Networking Education Slides" (not "Networking Education").

Background: slide_35a renders via sponsor_card with the role name
"Networking Education" as the title. slide_35b is the *external_pptx*
merge slot for the actual NE deck. We want a distinct title so the two
are visually disambiguated in the meeting deck.

The slide title comes from the `default` value of the `title` field in
MEETING_SLIDES (app.py per-slide default-fill loop). The catalog `label`
is already "Networking Education Slides" — this test pins the rendered
title to match.
"""
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from meeting_config import MEETING_SLIDES


def test_slide_35b_title_default_is_networking_education_slides():
    slide_35b = next(
        (s for s in MEETING_SLIDES if s["id"] == "slide_35b_networking_education_slides"),
        None,
    )
    assert slide_35b is not None, "slide_35b_networking_education_slides missing from catalog"
    title_field = next(
        (f for f in slide_35b.get("fields", []) if f.get("key") == "title"),
        None,
    )
    assert title_field is not None, "slide_35b has no `title` field"
    assert title_field.get("default") == "Networking Education Slides", (
        f"slide_35b title default is "
        f"'{title_field.get('default')}', expected 'Networking Education Slides'"
    )
