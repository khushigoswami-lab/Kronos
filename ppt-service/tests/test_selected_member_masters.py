"""Direct selected-master rendering for the one-member presentation families.

These tests keep the historical per-member source run intact until a complete
named master is selected.  They use deliberately non-reference coordinates so
passing proves PPT export reads the attached master rather than a source-side
formula.
"""
from pathlib import Path
import subprocess
import sys

import imageio_ffmpeg
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.util import Inches
import pytest

PPT_SERVICE = Path(__file__).resolve().parents[1]
if str(PPT_SERVICE) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE))

from slide_templates import build_full_presentation
from full_generation import build_slides_config


def _slot(name, kind, bbox):
    return {"name": name, "kind": kind, "bbox": dict(zip(("x", "y", "w", "h"), bbox))}


def _member_master(template_key):
    slots = [
        _slot("title", "title", (.4, .2, 12.4, .75)),
        _slot("photo", "photo_grid", (.7, 1.45, 3.6, 4.4)),
        _slot("name", "names", (4.55, 1.5, 4.15, .8)),
        _slot("business_type", "body", (4.55, 2.45, 4.15, .7)),
        _slot("company", "body", (4.55, 3.3, 4.15, .75)),
        _slot("next_presenter", "body", (4.55, 4.2, 4.15, .65)),
        _slot("timer", "body", (11.55, 6.0, .9, .9)),
    ]
    if template_key == "referrals_testimonials":
        slots.extend([
            _slot("referrals", "body", (9.2, 1.5, 2.5, .8)),
            _slot("one_to_ones", "body", (9.2, 2.55, 2.5, .8)),
            _slot("ceus", "body", (9.2, 3.6, 2.5, .8)),
        ])
    return {
        "templateKey": template_key,
        "background": {"type": "color", "value": "#FFFFFF"},
        "meta": {"sourceStaticMode": "replace"},
        "slots": slots,
        "elements": [],
    }


def _deck(template, data, document, origin="member"):
    return Presentation(build_full_presentation(
        [{"template": template, "data": data, "_origin_id": origin}],
        chapter_id="kronos", kronos_chapter_id="kronos",
        resolved_layouts={origin: document}, linked_layout_keys=[origin],
    ))


def _shape_with(slide, text):
    return next(shape for shape in slide.shapes if shape.has_text_frame and shape.text == text)


def _inches(shape):
    return tuple(round(value / 914400, 3) for value in (shape.left, shape.top, shape.width, shape.height))


@pytest.mark.parametrize(
    "data, expected_next",
    [
        ({"name": "Weekly Standard", "photo": "", "business_type": "IT > Software", "company": "Weekly Co", "next_presenter": "Next Weekly", "show_timer": False}, True),
        ({"name": "Weekly No Photo", "photo": "", "business_type": "IT > Software", "company": "Weekly Co", "next_presenter": "Next Weekly", "show_timer": False}, True),
        ({"name": "Weekly Final", "photo": "", "business_type": "IT > Software", "company": "Weekly Co", "next_presenter": "", "show_timer": False}, False),
    ],
)
def test_complete_weekly_master_uses_explicit_named_slots_for_standard_no_photo_and_final(data, expected_next):
    deck = _deck("weekly_presentation", data, _member_master("weekly_presentation"))
    slide = deck.slides[0]
    assert _inches(_shape_with(slide, data["name"])) == (4.55, 1.5, 4.15, .8)
    assert _inches(_shape_with(slide, "Software")) == (4.55, 2.45, 4.15, .7)
    assert _inches(_shape_with(slide, "Weekly Co")) == (4.55, 3.3, 4.15, .75)
    assert any(abs(shape.left - Inches(.7)) < 100 and abs(shape.top - Inches(1.45)) < 100 for shape in slide.shapes)
    next_text = "Next Presenter \u2013 Next Weekly"
    assert any(shape.has_text_frame and shape.text == next_text for shape in slide.shapes) is expected_next
    if expected_next:
        assert _inches(_shape_with(slide, next_text)) == (4.55, 4.2, 4.15, .65)


@pytest.mark.parametrize(
    "data, expected_stats, expected_next",
    [
        ({"name": "R and T Standard", "photo": "", "business_type": "IT > Software", "company": "R and T Co", "next_presenter": "Next R and T", "referrals": "3", "one_to_ones": "2", "ceus": "1", "show_timer": False}, True, True),
        ({"name": "R and T No Photo", "photo": "", "business_type": "IT > Software", "company": "R and T Co", "next_presenter": "Next R and T", "referrals": "3", "one_to_ones": "2", "ceus": "1", "show_timer": False}, True, True),
        ({"name": "R and T Final", "photo": "", "business_type": "IT > Software", "company": "R and T Co", "next_presenter": "", "referrals": "3", "one_to_ones": "2", "ceus": "1", "show_timer": False}, True, False),
        ({"__unit": "fff", "name": "FFF Final", "photo": "", "next_presenter": "", "show_timer": True}, False, False),
    ],
)
def test_complete_referral_master_honors_regular_and_fff_variant_slots(data, expected_stats, expected_next):
    deck = _deck("referrals_testimonials", data, _member_master("referrals_testimonials"))
    slide = deck.slides[0]
    assert _inches(_shape_with(slide, data["name"])) == (4.55, 1.5, 4.15, .8)
    texts = [shape.text for shape in slide.shapes if shape.has_text_frame]
    assert ("3\nReferrals" in texts) is expected_stats
    assert ("2\n1-2-1s" in texts) is expected_stats
    assert ("1\nCEUs" in texts) is expected_stats
    next_texts = [text for text in texts if text.startswith("Next Presenter")]
    assert bool(next_texts) is expected_next
    # FFF deliberately has no category/company/stat/timer dynamic constructs.
    if data.get("__unit") == "fff":
        assert not {"Software", "R and T Co", "3\nReferrals", "2\n1-2-1s", "1\nCEUs"} & set(texts)
        assert not any(shape.left == Inches(11.55) and shape.top == Inches(6.0) for shape in slide.shapes)


@pytest.mark.parametrize(
    "template,data,expected_name_box",
    [
        (
            "weekly_presentation",
            {
                "name": "Legacy Weekly", "photo": "", "business_type": "Software", "company": "Legacy Co",
                "next_presenter": "Next", "show_timer": False,
            },
            (4.7, 1.55, 8.3, .95),
        ),
        (
            "referrals_testimonials",
            {
                "name": "Legacy Referral", "photo": "", "business_type": "Software", "company": "Legacy Co",
                "next_presenter": "Next", "referrals": "0", "one_to_ones": "0", "ceus": "0",
                "show_timer": False,
            },
            (5.0, 1.55, 4.0, .95),
        ),
    ],
)
def test_incomplete_selected_member_master_preserves_the_exact_legacy_source_fallback(
    template, data, expected_name_box,
):
    incomplete = {
        "templateKey": template,
        "background": {"type": "color", "value": "#FFFFFF"},
        "meta": {"sourceStaticMode": "replace"},
        # Recovered documents can contain a stale slot no longer in the
        # template capability map.  It is incomplete for direct member
        # rendering and must select the source fallback before generic
        # bound-layout validation sees the stale name.
        "slots": [_slot("obsolete_caption", "body", (11.0, 6.0, 1.0, .3))],
        "elements": [],
    }
    deck = _deck(template, data, incomplete)
    # Source reference geometry, not the incomplete selected master's name slot.
    assert _inches(_shape_with(deck.slides[0], data["name"])) == expected_name_box


def test_complete_weekly_master_uses_its_explicit_member_media_slot(tmp_path):
    video = tmp_path / "member.mp4"
    result = subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "lavfi", "-i", "color=c=0x203080:s=64x36:r=2:d=1",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
    ], capture_output=True, text=True, timeout=30)
    assert result.returncode == 0
    master = _member_master("weekly_presentation")
    master["slots"].append(_slot("member_intro_media", "photo_grid", (8.9, 4.1, 3.0, 1.2)))
    deck = _deck("weekly_presentation", {
        "name": "Media Weekly", "photo": "", "business_type": "Software", "company": "Media Co",
        "next_presenter": "Next", "video_path": str(video), "show_timer": False,
    }, master)
    movie = next(shape for shape in deck.slides[0].shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA)
    assert _inches(movie) == (8.9, 4.1, 3.0, 1.2)


def test_direct_member_master_omits_unresolved_optional_media_without_a_broken_placeholder():
    master = _member_master("referrals_testimonials")
    master["slots"].append(_slot("member_intro_media", "photo_grid", (8.9, 4.1, 3.0, 1.2)))
    deck = _deck("referrals_testimonials", {
        "name": "No Media Referral", "photo": "", "business_type": "Software", "company": "Media Co",
        "next_presenter": "Next", "referrals": "0", "one_to_ones": "0", "ceus": "0",
        "productPhotos": ["Z:/retired-upload/missing.png"], "show_timer": False,
    }, master)
    texts = [shape.text for shape in deck.slides[0].shapes if shape.has_text_frame]
    assert "Image not found" not in texts
    # This affects only the optional media slot; the visible no-photo state
    # for the member portrait remains part of the card.
    assert "No Photo" in texts


def test_weekly_cards_run_is_populated_without_a_master_or_with_a_recovered_partial_master():
    """Regression for retained pages 50-126: never replace 77 Weekly cards with blanks."""
    cards = [
        {
            "name": f"Weekly Member {index}", "photo": "", "business_type": "Software",
            "company": f"Company {index}", "next_presenter": "" if index == 77 else f"Weekly Member {index + 1}",
            "show_timer": False,
        }
        for index in range(1, 78)
    ]
    config = build_slides_config({
        "enabled": {"slide_46_weekly_presentation": True},
        "slides": {"slide_46_weekly_presentation": {"_cards": cards}},
    })
    assert len(config) == 77
    assert {item["template"] for item in config} == {"weekly_presentation"}

    no_master = Presentation(build_full_presentation(config, chapter_id="kronos", kronos_chapter_id="kronos"))
    assert len(no_master.slides) == 77
    assert all(len(slide.shapes) > 0 for slide in no_master.slides)
    for index, slide in enumerate(no_master.slides, start=1):
        assert any(
            shape.has_text_frame and shape.text == f"Weekly Member {index}"
            for shape in slide.shapes
        )

    recovered_partial = {
        "templateKey": "weekly_presentation",
        "background": {"type": "color", "value": "#FFFFFF"},
        "meta": {"sourceStaticMode": "replace"},
        "slots": [],
        "elements": [],
    }
    guarded = Presentation(build_full_presentation(
        config, chapter_id="kronos", kronos_chapter_id="kronos",
        resolved_layouts={"slide_46_weekly_presentation": recovered_partial},
        linked_layout_keys=["slide_46_weekly_presentation"],
    ))
    assert len(guarded.slides) == 77
    assert all(len(slide.shapes) > 0 for slide in guarded.slides)
    for index, slide in enumerate(guarded.slides, start=1):
        assert any(
            shape.has_text_frame and shape.text == f"Weekly Member {index}"
            for shape in slide.shapes
        )


def test_direct_selected_masters_keep_the_85_weekly_85_referral_and_two_fff_run_characteristics():
    weekly = [
        {"template": "weekly_presentation", "_origin_id": "weekly", "data": {
            "name": f"Weekly {index}", "photo": "", "business_type": "Software", "company": f"Weekly Co {index}",
            "next_presenter": "" if index == 85 else f"Weekly {index + 1}", "show_timer": False,
        }}
        for index in range(1, 86)
    ]
    referrals = [
        {"template": "referrals_testimonials", "_origin_id": "referrals", "data": {
            "name": f"Referral {index}", "photo": "", "business_type": "Software", "company": f"Referral Co {index}",
            "next_presenter": "" if index == 85 else f"Referral {index + 1}",
            "referrals": "3", "one_to_ones": "2", "ceus": "1", "show_timer": False,
        }}
        for index in range(1, 86)
    ]
    fff = [
        {"template": "referrals_testimonials", "_origin_id": "referrals", "data": {
            "__unit": "fff", "name": f"FFF {index}", "photo": "", "next_presenter": "" if index == 2 else "FFF 2",
            "show_timer": True,
        }}
        for index in range(1, 3)
    ]
    rendered = Presentation(build_full_presentation(
        weekly + referrals + fff,
        chapter_id="kronos", kronos_chapter_id="kronos",
        resolved_layouts={"weekly": _member_master("weekly_presentation"), "referrals": _member_master("referrals_testimonials")},
        linked_layout_keys=["weekly", "referrals"],
    ))
    assert len(rendered.slides) == 172
    first, last_referral, first_fff, last_fff = rendered.slides[0], rendered.slides[169], rendered.slides[170], rendered.slides[171]
    assert any(shape.has_text_frame and shape.text == "Weekly 1" for shape in first.shapes)
    assert any(shape.has_text_frame and shape.text == "Referral 85" for shape in last_referral.shapes)
    assert any(shape.has_text_frame and shape.text.casefold() == "fff 1" for shape in first_fff.shapes)
    assert any(shape.has_text_frame and shape.text.casefold() == "fff 2" for shape in last_fff.shapes)
    assert not any(shape.has_text_frame and shape.text == "3\nReferrals" for shape in first_fff.shapes)
