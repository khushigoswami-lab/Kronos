"""PPT generation must not inject reference-deck copy as if it were live data.

Hardcoded BNI/Kronos figures, photos, member names, and the fake "100"
on the 5-consecutive-green slide were copied to match a reference PPT.
Generators and catalog defaults must leave those fields empty so only
DB/config/rules populate them.
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from meeting_config import MEETING_SLIDES
from pptx import Presentation
from templates_misc import build_core_values_slide

THEME = os.path.join(
    os.path.dirname(__file__), "..", "static", "assets", "kronos_theme.pptx"
)

CATALOG = {s["id"]: s for s in MEETING_SLIDES}

BANNED_FIGURES = (
    "11,718",
    "3,56,436",
    "17.7 Million",
    "27 Billion",
    "1,487",
    "72,364",
    "3,83,305",
    "5,371",
    "75,32,000",
    "11,247",
    "INR 25,000",
    "INR 35,000",
    "INR 20,000",
    "INR 30,000",
    "INR 5,000",
)


def _field(slide_id, key):
    for field in CATALOG[slide_id]["fields"]:
        if field["key"] == key:
            return field
    raise AssertionError(f"{slide_id} has no field {key}")


def test_global_and_india_stats_have_no_baked_in_figures():
    for slide_id in ("slide_28_global_stats", "slide_29_india_stats"):
        stats_field = _field(slide_id, "stats")
        defaults = stats_field.get("defaults") or []
        assert defaults == [], f"{slide_id} must not ship hardcoded stat rows"


def test_seat_value_has_no_hardcoded_amount():
    value = _field("slide_30_avg_value_seat", "value").get("default", "")
    assert not value, "Average Value of a Seat must not default to a rupee amount"


def test_five_consecutive_green_has_no_hardcoded_100():
    value = _field("slide_21b_5_consecutive_months", "value").get("default", "")
    assert value != "100"
    assert not value, "5 Consecutive Months must not default to a copied count"


def test_ahmedabad_stats_has_no_bundled_photo_default():
    photo = _field("slide_31_ahmedabad_stats", "photo").get("default", "")
    assert "ahmedabad_ed" not in photo
    assert not photo, "Ahmedabad stats must not default to a bundled ED photo"


def test_investment_placeholders_have_no_fee_copy():
    catalog_text = open(
        os.path.join(os.path.dirname(__file__), "..", "meeting_config.py"),
        encoding="utf-8",
    ).read()
    for figure in ("INR 25,000", "INR 35,000", "INR 20,000", "INR 30,000", "INR 5,000"):
        assert figure not in catalog_text, f"meeting_config still contains {figure}"


def test_catalog_placeholders_are_not_reference_deck_copy():
    catalog_text = open(
        os.path.join(os.path.dirname(__file__), "..", "meeting_config.py"),
        encoding="utf-8",
    ).read()
    for banned in ("3 - April - 2026", "Renewal for April", "Renewal for May"):
        assert banned not in catalog_text, f"meeting_config still contains {banned!r}"


def test_core_values_without_payload_does_not_paint_bni_copy():
    prs = Presentation(THEME)
    build_core_values_slide(prs, {"title": "Our Core Values"})
    slide = prs.slides[-1]
    text = "\n".join(
        shape.text_frame.text
        for shape in slide.shapes
        if shape.has_text_frame
    )
    assert "Givers Gain" not in text
    assert "Lifelong Learning" not in text
    assert "Accountability" not in text


def test_seed_data_does_not_embed_reference_member_names_or_figures():
    seed_path = os.path.join(os.path.dirname(__file__), "..", "seed_data.py")
    text = open(seed_path, encoding="utf-8").read()
    for banned in (
        "Gaurang Shah",
        "Stavan Pandya",
        "Kinnari Soni",
        "Rahul Mehta",
        "Vishakha Kataria",
        *BANNED_FIGURES,
    ):
        assert banned not in text, f"seed_data.py still contains {banned!r}"
