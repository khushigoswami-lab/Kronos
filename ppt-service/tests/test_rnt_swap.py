"""
Tests for R&T Swap Engine (K4.2).

Success Criteria:
  SC1: numbers change on matched slides only.
  SC2: a misspelled name is listed in notFound and not changed.
  SC3: a name appearing twice goes to duplicates and is not changed.
  SC4: fonts, sizes and positions are unchanged (shape-by-shape compare).
  SC5: the timer video and tenure stay intact.
"""

import json
import os
import sys
from io import BytesIO
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor

# Add ppt-service to path
PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from slide_templates import build_full_presentation
from rnt_swap import swap_rnt_numbers, normalize_member_stats


def _create_sample_deck(members_data: list[dict]) -> BytesIO:
    """Helper to build a realistic deck with a welcome slide and R&T slides."""
    slides = [
        {
            "template": "welcome",
            "data": {
                "title": "Welcome to BNI",
                "chapter_name": "BNI Chapter",
            },
        }
    ]
    for m in members_data:
        slides.append({
            "template": "referrals_testimonials",
            "data": m,
        })
    return build_full_presentation(slides)


def test_sc1_numbers_change_on_matched_slides_only():
    """SC1: numbers change on matched slides only; unmatched remain untouched."""
    deck_buf = _create_sample_deck([
        {
            "name": "Alice Smith",
            "business_type": "Accounting",
            "company": "Smith CPAs",
            "one_to_ones": "2",
            "referrals": "3",
            "ceus": "1",
        },
        {
            "name": "Bob Jones",
            "business_type": "Legal",
            "company": "Jones Law",
            "one_to_ones": "4",
            "referrals": "5",
            "ceus": "2",
        },
    ])
    prs = Presentation(deck_buf)

    stats = {
        "Alice Smith": {"oneToOnes": "10", "referrals": "12", "ceus": "5"},
        # Bob Jones is NOT in stats
    }

    result = swap_rnt_numbers(prs, stats)

    assert "Alice Smith" in result["swapped"]
    assert "Bob Jones" in result["notFound"]
    assert len(result["duplicates"]) == 0

    # Verify Alice's numbers changed
    alice_slide = prs.slides[1]
    # Check text across shapes
    all_texts = [s.text_frame.text.strip() for s in alice_slide.shapes if s.has_text_frame]
    assert "10" in all_texts
    assert "12" in all_texts
    assert "5" in all_texts
    assert "2" not in all_texts  # old 1-2-1s replaced

    # Verify Bob's numbers did NOT change
    bob_slide = prs.slides[2]
    bob_texts = [s.text_frame.text.strip() for s in bob_slide.shapes if s.has_text_frame]
    assert "4" in bob_texts
    assert "5" in bob_texts
    assert "2" in bob_texts


def test_sc2_misspelled_name_in_not_found_and_not_changed():
    """SC2: a misspelled name on a slide is listed in notFound and not changed."""
    deck_buf = _create_sample_deck([
        {
            "name": "Jon Doe",  # misspelled in deck
            "business_type": "IT",
            "company": "Tech Solutions",
            "one_to_ones": "1",
            "referrals": "2",
            "ceus": "3",
        },
    ])
    prs = Presentation(deck_buf)

    stats = {
        "John Doe": {"oneToOnes": "9", "referrals": "8", "ceus": "7"},
    }

    result = swap_rnt_numbers(prs, stats)

    assert "Jon Doe" in result["notFound"]
    assert "John Doe" in result["notFound"]
    assert len(result["swapped"]) == 0

    # Ensure numbers were not touched
    slide = prs.slides[1]
    texts = [s.text_frame.text.strip() for s in slide.shapes if s.has_text_frame]
    assert "1" in texts
    assert "2" in texts
    assert "3" in texts
    assert "9" not in texts


def test_sc3_duplicate_name_goes_to_duplicates_and_not_changed():
    """SC3: a name appearing twice goes to duplicates and is not changed."""
    deck_buf = _create_sample_deck([
        {
            "name": "Priya Patel",
            "business_type": "Marketing",
            "company": "Agency One",
            "one_to_ones": "3",
            "referrals": "4",
            "ceus": "1",
        },
        {
            "name": "Priya Patel",  # duplicate slide in deck
            "business_type": "Marketing",
            "company": "Agency One",
            "one_to_ones": "3",
            "referrals": "4",
            "ceus": "1",
        },
    ])
    prs = Presentation(deck_buf)

    stats = {
        "Priya Patel": {"oneToOnes": "20", "referrals": "30", "ceus": "10"},
    }

    result = swap_rnt_numbers(prs, stats)

    assert "Priya Patel" in result["duplicates"]
    assert "Priya Patel" not in result["swapped"]

    # Verify neither slide changed
    for slide_idx in (1, 2):
        slide = prs.slides[slide_idx]
        texts = [s.text_frame.text.strip() for s in slide.shapes if s.has_text_frame]
        assert "3" in texts
        assert "4" in texts
        assert "1" in texts
        assert "20" not in texts


def test_sc4_fonts_sizes_and_positions_unchanged():
    """SC4: fonts, sizes, colors and positions are unchanged (shape-by-shape compare)."""
    deck_buf = _create_sample_deck([
        {
            "name": "Vikram Seth",
            "business_type": "Real Estate",
            "company": "Seth Properties",
            "one_to_ones": "5",
            "referrals": "6",
            "ceus": "7",
        }
    ])
    # Load original presentation snapshot
    prs_original = Presentation(deck_buf)
    deck_buf.seek(0)
    prs_swap = Presentation(deck_buf)

    stats = {
        "Vikram Seth": {"one_to_ones": 99, "referrals": 88, "ceus": 77},
    }

    result = swap_rnt_numbers(prs_swap, stats)
    assert "Vikram Seth" in result["swapped"]

    # Shape-by-shape comparison
    orig_slide = prs_original.slides[1]
    swap_slide = prs_swap.slides[1]

    assert len(orig_slide.shapes) == len(swap_slide.shapes)

    for i, (orig_shape, swap_shape) in enumerate(zip(orig_slide.shapes, swap_slide.shapes)):
        # Geometry must be identical
        assert orig_shape.left == swap_shape.left, f"Shape {i} left changed"
        assert orig_shape.top == swap_shape.top, f"Shape {i} top changed"
        assert orig_shape.width == swap_shape.width, f"Shape {i} width changed"
        assert orig_shape.height == swap_shape.height, f"Shape {i} height changed"

        # Check font properties if shape has text
        if orig_shape.has_text_frame and swap_shape.has_text_frame:
            orig_p = orig_shape.text_frame.paragraphs[0]
            swap_p = swap_shape.text_frame.paragraphs[0]
            assert orig_p.font.size == swap_p.font.size, f"Shape {i} font size changed"
            assert orig_p.font.bold == swap_p.font.bold, f"Shape {i} font bold changed"
            assert orig_p.alignment == swap_p.alignment, f"Shape {i} alignment changed"
            if orig_p.font.color and orig_p.font.color.type == 1:
                assert orig_p.font.color.rgb == swap_p.font.color.rgb, f"Shape {i} color changed"


def test_sc5_timer_and_tenure_stay_intact():
    """SC5: timer badge, photo and tenure stay intact when numbers are swapped."""
    deck_buf = _create_sample_deck([
        {
            "name": "Sunita Rao",
            "business_type": "Consulting",
            "company": "Rao Advisory",
            "one_to_ones": "2",
            "referrals": "4",
            "ceus": "1",
            "timer": 15,
            "show_timer": True,
            "tenure_years": 5,
        }
    ])
    prs = Presentation(deck_buf)

    # Add tenure text box to simulate tenure on R&T
    slide = prs.slides[1]
    tenure_box = slide.shapes.add_textbox(Inches(0.55), Inches(6.0), Inches(3.8), Inches(0.4))
    tf = tenure_box.text_frame
    p = tf.paragraphs[0]
    p.text = "5 Years In BNI"
    p.font.size = Pt(14)
    p.font.bold = True

    initial_shape_count = len(slide.shapes)

    stats = {
        "Sunita Rao": {"oneToOnes": "15", "referrals": "25", "ceus": "8"},
    }

    result = swap_rnt_numbers(prs, stats)
    assert "Sunita Rao" in result["swapped"]

    # Verify shapes count didn't change
    assert len(slide.shapes) == initial_shape_count

    # Verify tenure text still exists and is untouched
    texts = [s.text_frame.text.strip() for s in slide.shapes if s.has_text_frame]
    assert "5 Years In BNI" in texts
    assert "15" in texts
    assert "25" in texts
    assert "8" in texts


def test_flask_rnt_swap_endpoint():
    """Test POST /rnt-swap route with multipart/form-data in app.py."""
    from app import app

    deck_buf = _create_sample_deck([
        {
            "name": "Karan Mehra",
            "business_type": "Architecture",
            "company": "Studio K",
            "one_to_ones": "1",
            "referrals": "1",
            "ceus": "1",
        }
    ])

    client = app.test_client()
    stats_json = json.dumps({
        "Karan Mehra": {"oneToOnes": 7, "referrals": 8, "ceus": 9}
    })

    response = client.post(
        "/rnt-swap",
        data={
            "file": (BytesIO(deck_buf.getvalue()), "Meeting_Deck.pptx"),
            "stats": stats_json,
        },
        content_type="multipart/form-data",
    )

    assert response.status_code == 200
    data = json.loads(response.headers["X-Rnt-Swap-Summary"])
    assert "Karan Mehra" in data["swapped"]
    assert response.mimetype == "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    assert response.headers["Cache-Control"] == "private, no-store"
    assert len(Presentation(BytesIO(response.data)).slides) == 2


def test_unchanged_when_deck_numbers_already_match():
    """Verify that a member whose numbers already match the input is in unchanged."""
    deck_buf = _create_sample_deck([
        {
            "name": "Neha Gupta",
            "business_type": "Catering",
            "company": "Taste Delights",
            "one_to_ones": "5",
            "referrals": "10",
            "ceus": "3",
        }
    ])
    prs = Presentation(deck_buf)

    # Identical stats passed
    stats = {
        "Neha Gupta": {"oneToOnes": "5", "referrals": "10", "ceus": "3"},
    }

    result = swap_rnt_numbers(prs, stats)
    assert "Neha Gupta" in result["unchanged"]
    assert len(result["swapped"]) == 0
