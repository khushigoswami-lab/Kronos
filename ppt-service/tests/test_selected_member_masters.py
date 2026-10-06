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
from pptx.enum.shapes import MSO_SHAPE, MSO_SHAPE_TYPE
from pptx.util import Inches, Pt
import pytest

PPT_SERVICE = Path(__file__).resolve().parents[1]
if str(PPT_SERVICE) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE))

from slide_templates import build_full_presentation
from full_generation import build_slides_config
from PIL import Image


@pytest.fixture(autouse=True)
def native_ffmpeg_path(monkeypatch):
    # Production supplies /usr/bin/ffmpeg. Local Windows rendering uses the
    # real bundled executable, with the same countdown/media generation.
    import theme
    if not Path(theme.FFMPEG).is_file():
        monkeypatch.setattr(theme, "FFMPEG", imageio_ffmpeg.get_ffmpeg_exe())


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


def test_lt20_referral_stats_keep_one_to_ones_and_its_value_in_the_left_slot():
    """Named LT20 slots retain their geometry while the first two stat pairs swap."""
    master = _member_master("referrals_testimonials")
    for slot_name, x in (("referrals", 5.104), ("one_to_ones", 6.927), ("ceus", 8.750)):
        next(slot for slot in master["slots"] if slot["name"] == slot_name)["bbox"].update(
            {"x": x, "y": 4.727, "w": 1.562, "h": .8}
        )
    deck = _deck("referrals_testimonials", {
        "name": "LT20 Stat Order", "photo": "", "business_type": "Software", "company": "Stat Co",
        "next_presenter": "", "referrals": "7", "one_to_ones": "3", "ceus": "2", "show_timer": False,
    }, master)
    slide = deck.slides[0]

    rendered = [
        shape for shape in slide.shapes
        if shape.has_text_frame and shape.text in {"3\n1-2-1s", "7\nReferrals", "2\nCEUs"}
    ]
    assert [shape.text for shape in sorted(rendered, key=lambda shape: shape.left)] == [
        "3\n1-2-1s", "7\nReferrals", "2\nCEUs",
    ]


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
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "lavfi", "-i", "color=c=0x203080:s=50x20:r=2:d=1",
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


def test_direct_portrait_video_path_is_contained_in_selected_weekly_media_slot(tmp_path):
    """The Weekly direct video fallback keeps its display aspect."""
    video = tmp_path / "portrait.mp4"
    result = subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "lavfi", "-i", "color=c=0x203080:s=108x192:r=2:d=1",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
    ], capture_output=True, text=True, timeout=30)
    assert result.returncode == 0

    slot = (8.9, 4.1, 3.0, 1.2)
    master = _member_master("weekly_presentation")
    master["slots"].append(_slot("member_intro_media", "photo_grid", slot))
    data = {
        "name": "Portrait Video", "photo": "", "business_type": "Software", "company": "Media Co",
        "next_presenter": "Next", "video_path": str(video), "show_timer": False,
    }
    slide = _deck("weekly_presentation", data, master).slides[0]
    movie = next(shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA)
    assert movie.width / movie.height == pytest.approx(108 / 192, rel=.01)
    assert _inches(movie) == (10.062, 4.1, .675, 1.2)
    assert any(_inches(shape) == slot for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.AUTO_SHAPE)


def test_complete_referral_master_ignores_approved_product_media_in_a_named_media_slot(tmp_path):
    product_photo = tmp_path / "product.png"
    Image.new("RGB", (320, 180), color="purple").save(product_photo)
    master = _member_master("referrals_testimonials")
    positions = {
        "photo": (.75, 1.65, 2.65, 3.1),
        "name": (3.65, 1.65, 2.65, .9),
        "business_type": (3.65, 2.78, 2.65, .75),
        "company": (3.65, 3.75, 2.65, 1.0),
        "referrals": (.75, 5.0, 1.68, 1.1),
        "one_to_ones": (2.62, 5.0, 1.68, 1.1),
        "ceus": (4.49, 5.0, 1.68, 1.1),
        "next_presenter": (6.75, 5.0, 5.833333333333333, .75),
        "timer": (10.2, 6.2, 1.3, 1.3),
    }
    for slot in master["slots"]:
        if slot["name"] in positions:
            slot["bbox"] = dict(zip(("x", "y", "w", "h"), positions[slot["name"]]))
    master["slots"].append(_slot("member_intro_media", "photo_grid", (6.75, 1.65, 5.833333333333333, 3.28125)))

    deck = _deck("referrals_testimonials", {
        "name": "Product Media Referral", "photo": "", "business_type": "Software", "company": "Product Co",
        "next_presenter": "Next Referral", "referrals": "5", "one_to_ones": "4", "ceus": "3",
        "productPhotos": [str(product_photo)], "show_timer": True,
    }, master)
    slide = deck.slides[0]

    assert _inches(_shape_with(slide, "Product Media Referral")) == (3.65, 1.65, 2.65, .9)
    assert _inches(_shape_with(slide, "Software")) == (3.65, 2.78, 2.65, .75)
    assert _inches(_shape_with(slide, "Product Co")) == (3.65, 3.75, 2.65, 1.0)
    assert _inches(_shape_with(slide, "4\n1-2-1s")) == (.75, 5.0, 1.68, 1.1)
    assert _inches(_shape_with(slide, "5\nReferrals")) == (2.62, 5.0, 1.68, 1.1)
    assert _inches(_shape_with(slide, "3\nCEUs")) == (4.49, 5.0, 1.68, 1.1)
    assert _inches(_shape_with(slide, "Next Presenter \u2013 Next Referral")) == (6.75, 5.0, 5.833, .75)

    media_boxes = {_inches(shape) for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA}
    assert (6.75, 1.65, 5.833, 3.281) not in media_boxes
    assert (10.2, 6.2, 1.3, 1.3) in media_boxes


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


def _shape_signature(slide):
    return sorted((str(shape.shape_type), _inches(shape), shape.text if shape.has_text_frame else "")
                  for shape in slide.shapes)


@pytest.mark.parametrize(
    "media",
    [
        {},
        {"productPhotos": [], "productServiceVideo": None},
        {"productPhotos": ["Z:/retired-upload/missing.png"], "video_path": "Z:/retired-upload/missing.mp4"},
    ],
    ids=["no-fields", "empty-fields", "unresolvable-uploads"],
)
def test_weekly_card_without_approved_media_is_the_plain_card_on_the_selected_master(media):
    """No window, black frame, poster or placeholder is drawn in the media slot."""
    with_slot = _member_master("weekly_presentation")
    with_slot["slots"].append(_slot("member_intro_media", "photo_grid", (8.9, 4.1, 3.0, 1.2)))
    without_slot = _member_master("weekly_presentation")
    data = {
        "name": "Plain Weekly", "photo": "", "business_type": "Software", "company": "Plain Co",
        "next_presenter": "Next", "show_timer": False, **media,
    }
    slide = _deck("weekly_presentation", data, with_slot).slides[0]
    plain = _deck("weekly_presentation", data, without_slot).slides[0]

    assert not [shape for shape in slide.shapes if shape.shape_type in (MSO_SHAPE_TYPE.MEDIA, MSO_SHAPE_TYPE.PICTURE)]
    assert (8.9, 4.1, 3.0, 1.2) not in {_inches(shape) for shape in slide.shapes}
    assert not [shape for shape in slide.shapes if shape.has_text_frame and "not found" in shape.text.lower()]
    assert _shape_signature(slide) == _shape_signature(plain)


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


def test_direct_member_master_without_media_slot_renders_video_payload_on_chosen_master(tmp_path):
    video = tmp_path / "member.mp4"
    result = subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "lavfi", "-i", "color=c=0x203080:s=64x36:r=2:d=1",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
    ], capture_output=True, text=True, timeout=30)
    assert result.returncode == 0

    master = _member_master("weekly_presentation")
    assert not any(slot["name"] in ("member_intro_media", "video_path") for slot in master["slots"])
    data = {
        "name": "Media No Slot Weekly", "photo": "", "business_type": "IT > Software",
        "company": "Media Co", "next_presenter": "Next Weekly",
        "video_path": str(video), "show_timer": True,
    }
    deck = _deck("weekly_presentation", data, master)
    slide = deck.slides[0]
    assert _inches(_shape_with(slide, data["name"])) == (4.55, 1.5, 4.15, .8)
    assert _inches(_shape_with(slide, "Software")) == (4.55, 2.45, 4.15, .7)
    assert _inches(_shape_with(slide, "Media Co")) == (4.55, 3.3, 4.15, .75)

    media_shapes = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.MEDIA]
    assert len(media_shapes) == 1
    assert _inches(media_shapes[0]) == (11.55, 6.0, .9, .9)
    texts = [s.text for s in slide.shapes if s.has_text_frame]
    assert "No Photo" in texts
    assert "Video unavailable" not in texts


def test_direct_member_master_without_media_slot_renders_product_photos_on_chosen_master(tmp_path):
    prod_photo = tmp_path / "product.png"
    Image.new("RGB", (64, 64), color="blue").save(prod_photo)

    master = _member_master("referrals_testimonials")
    assert not any(slot["name"] in ("member_intro_media", "video_path") for slot in master["slots"])
    data = {
        "name": "Photos No Slot Referral", "photo": "", "business_type": "IT > Software",
        "company": "Referral Co", "next_presenter": "Next Referral",
        "referrals": "5", "one_to_ones": "4", "ceus": "3",
        "productPhotos": [str(prod_photo)], "show_timer": True,
    }
    deck = _deck("referrals_testimonials", data, master)
    slide = deck.slides[0]
    assert _inches(_shape_with(slide, data["name"])) == (4.55, 1.5, 4.15, .8)
    assert _inches(_shape_with(slide, "Software")) == (4.55, 2.45, 4.15, .7)
    texts = [s.text for s in slide.shapes if s.has_text_frame]
    assert "5\nReferrals" in texts
    assert "Image not found" not in texts
    assert "No Photo" in texts
    media_shapes = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.MEDIA]
    assert len(media_shapes) == 1
    assert _inches(media_shapes[0]) == (11.55, 6.0, .9, .9)


def test_selected_timer_bbox_identical_across_media_variants_and_missing_portrait(tmp_path):
    portrait = tmp_path / "member_portrait.png"
    Image.new("RGB", (100, 100), color="green").save(portrait)
    prod_img = tmp_path / "prod.png"
    Image.new("RGB", (80, 80), color="yellow").save(prod_img)
    video = tmp_path / "sample.mp4"
    res = subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "lavfi", "-i", "color=c=0x102030:s=32x32:r=2:d=1",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
    ], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0

    master = _member_master("weekly_presentation")
    variants = [
        ("photo", {"name": "Photo Member", "photo": str(portrait), "business_type": "Software", "company": "Co", "show_timer": True}),
        ("no_photo", {"name": "No Photo Member", "photo": "", "business_type": "Software", "company": "Co", "show_timer": True}),
        ("missing_portrait_file", {"name": "Missing Portrait", "photo": str(tmp_path / "nonexistent.png"), "business_type": "Software", "company": "Co", "show_timer": True}),
        ("video_payload", {"name": "Video Member", "photo": str(portrait), "business_type": "Software", "company": "Co", "video_path": str(video), "show_timer": True}),
        ("photos_payload", {"name": "Photos Member", "photo": "", "business_type": "Software", "company": "Co", "productPhotos": [str(prod_img)], "show_timer": True}),
    ]

    expected_timer_box = (11.55, 6.0, .9, .9)
    for variant_name, data in variants:
        deck = _deck("weekly_presentation", data, master)
        slide = deck.slides[0]
        assert _inches(_shape_with(slide, data["name"])) == (4.55, 1.5, 4.15, .8), f"variant {variant_name} switched layout"
        media_shapes = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.MEDIA]
        assert len(media_shapes) == 1, f"variant {variant_name} should only have timer badge media"
        assert _inches(media_shapes[0]) == expected_timer_box, f"variant {variant_name} timer bbox mismatch"
        if variant_name in ("no_photo", "missing_portrait_file", "photos_payload"):
            texts = [s.text for s in slide.shapes if s.has_text_frame]
            assert "No Photo" in texts, f"variant {variant_name} missing honest no-photo fallback"


def test_direct_member_master_no_unrelated_member_leakage(tmp_path):
    video = tmp_path / "vid.mp4"
    res = subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "lavfi", "-i", "color=c=0x401020:s=32x32:r=2:d=1",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(video),
    ], capture_output=True, text=True, timeout=30)
    assert res.returncode == 0
    prod = tmp_path / "prod.png"
    Image.new("RGB", (50, 50), "red").save(prod)

    cards = [
        {"name": "Alice Video", "photo": "", "business_type": "Security", "company": "Alice Co",
         "video_path": str(video), "next_presenter": "Bob Photos", "show_timer": True},
        {"name": "Bob Photos", "photo": "", "business_type": "Accounting", "company": "Bob Co",
         "productPhotos": [str(prod)], "next_presenter": "Charlie Plain", "show_timer": True},
        {"name": "Charlie Plain", "photo": "", "business_type": "Design", "company": "Charlie Co",
         "next_presenter": "", "show_timer": True},
    ]

    master = _member_master("weekly_presentation")
    items = [{"template": "weekly_presentation", "data": card, "_origin_id": "weekly"} for card in cards]
    deck = Presentation(build_full_presentation(
        items, chapter_id="kronos", kronos_chapter_id="kronos",
        resolved_layouts={"weekly": master}, linked_layout_keys=["weekly"],
    ))
    assert len(deck.slides) == 3

    slide1, slide2, slide3 = deck.slides
    texts1 = {s.text for s in slide1.shapes if s.has_text_frame}
    texts2 = {s.text for s in slide2.shapes if s.has_text_frame}
    texts3 = {s.text for s in slide3.shapes if s.has_text_frame}

    assert "Alice Video" in texts1
    assert "Bob Photos" not in texts1
    assert "Next Presenter \u2013 Bob Photos" in texts1
    assert "Charlie Plain" not in texts1

    assert "Bob Photos" in texts2
    assert "Alice Video" not in texts2
    assert "Next Presenter \u2013 Charlie Plain" in texts2
    assert "Charlie Plain" not in texts2

    assert "Charlie Plain" in texts3
    assert "Alice Video" not in texts3
    assert "Bob Photos" not in texts3
    assert not any(t.startswith("Next Presenter") for t in texts3)

    for i, slide in enumerate((slide1, slide2, slide3), start=1):
        media_shapes = [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.MEDIA]
        assert len(media_shapes) == 1, f"slide {i} media count mismatch"
        assert _inches(media_shapes[0]) == (11.55, 6.0, .9, .9), f"slide {i} timer bbox mismatch"


def _timer_slot_media(template, bbox):
    master = _member_master(template)
    next(slot for slot in master["slots"] if slot["name"] == "timer")["bbox"] = dict(
        zip(("x", "y", "w", "h"), bbox)
    )
    data = {
        "name": "Timer Member", "photo": "", "business_type": "Software", "company": "Timer Co",
        "next_presenter": "Next", "show_timer": True, "timer": 3,
    }
    if template == "referrals_testimonials":
        data.update({"referrals": "1", "one_to_ones": "1", "ceus": "1"})
    deck = _deck(template, data, master)
    return [shape for shape in deck.slides[0].shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA]


@pytest.mark.parametrize("template", ["weekly_presentation", "referrals_testimonials"])
def test_timer_is_square_and_centred_inside_a_non_square_slot(template):
    media = _timer_slot_media(template, (10.2, 5.973, 1.3, 1.127))
    assert len(media) == 1
    movie = media[0]
    slot_left, slot_top = Inches(10.2), Inches(5.973)
    slot_w, slot_h = Inches(1.3), Inches(1.127)
    # The countdown asset is square: it must fit the short side, never stretch.
    assert abs(movie.width - slot_h) <= 2
    assert abs(movie.height - slot_h) <= 2
    assert abs(movie.left - (slot_left + (slot_w - movie.width) // 2)) <= 2
    assert abs(movie.top - slot_top) <= 2


@pytest.mark.parametrize("template", ["weekly_presentation", "referrals_testimonials"])
def test_timer_uses_the_exact_slot_when_it_is_already_square(template):
    media = _timer_slot_media(template, (10.2, 6.2, 1.3, 1.3))
    assert len(media) == 1
    assert _inches(media[0]) == (10.2, 6.2, 1.3, 1.3)


def _master_with_photo_shape(template, shape):
    master = _member_master(template)
    next(slot for slot in master["slots"] if slot["name"] == "photo")["photoShape"] = shape
    return master


def _portrait_geometry(slide):
    from pptx.oxml.ns import qn
    picture = next(shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.PICTURE)
    geom = picture._element.spPr.find(qn("a:prstGeom"))
    adjustments = [(gd.get("name"), gd.get("fmla")) for gd in geom.iter(qn("a:gd"))]
    return geom.get("prst"), adjustments


@pytest.mark.parametrize("template", ["weekly_presentation", "referrals_testimonials"])
@pytest.mark.parametrize(
    "shape_name, prst, adjustments",
    [("rect", "rect", []), ("circle", "ellipse", []), ("pill", "roundRect", [("adj", "val 50000")])],
)
def test_selected_member_master_honours_the_photo_shape(tmp_path, template, shape_name, prst, adjustments):
    photo = tmp_path / "member.png"
    Image.new("RGB", (400, 500), color="teal").save(photo)
    data = {"name": "Shape Member", "photo": str(photo), "business_type": "Software", "company": "Shape Co",
            "next_presenter": "", "show_timer": False}
    if template == "referrals_testimonials":
        data.update({"referrals": "1", "one_to_ones": "1", "ceus": "1"})
    deck = _deck(template, data, _master_with_photo_shape(template, shape_name))
    assert _portrait_geometry(deck.slides[0]) == (prst, adjustments)


def test_apply_photo_shape_maps_every_supported_master_shape():
    from master_layout import apply_photo_shape
    from pptx.oxml.ns import qn
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[5])
    expected = {"pill": "roundRect", "rect": "rect", "circle": "ellipse", "rounded_rect": "roundRect",
                "hexagon": "hexagon", "octagon": "octagon", "diamond": "diamond", "arch": "arc", "star": "star5"}
    for name, prst in expected.items():
        shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(2), Inches(2))
        apply_photo_shape(shape, name)
        assert shape._element.spPr.find(qn("a:prstGeom")).get("prst") == prst, name


def _set_slot(master, name, **fields):
    slot = next(slot for slot in master["slots"] if slot["name"] == name)
    slot.update(fields)
    return slot


def _first_run(shape, paragraph=0):
    return shape.text_frame.paragraphs[paragraph].runs[0]


def test_master_text_styles_are_applied_to_the_runs_not_only_paragraph_defaults():
    from pptx.enum.dml import MSO_COLOR_TYPE
    master = _member_master("weekly_presentation")
    _set_slot(master, "name", defaultFont={"family": "Georgia", "size": 31, "weight": 700, "color": "#123456"})
    _set_slot(master, "company", defaultFont={"family": "Verdana", "size": 19, "weight": 400, "color": "#654321",
                                              "italic": True})
    deck = _deck("weekly_presentation", {
        "name": "Styled Name", "photo": "", "business_type": "Software", "company": "Styled Co",
        "next_presenter": "", "show_timer": False,
    }, master)
    slide = deck.slides[0]
    run = _first_run(_shape_with(slide, "Styled Name"))
    assert run.font.name == "Georgia"
    assert run.font.size == Pt(31)
    assert run.font.bold is True
    assert run.font.color.type == MSO_COLOR_TYPE.RGB and str(run.font.color.rgb) == "123456"
    company = _first_run(_shape_with(slide, "Styled Co"))
    assert (company.font.name, company.font.size, company.font.bold, company.font.italic) == (
        "Verdana", Pt(19), False, True)
    assert str(company.font.color.rgb) == "654321"


def test_stat_slot_renders_value_and_label_with_their_own_fonts_and_frame():
    from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
    master = _member_master("referrals_testimonials")
    _set_slot(
        master, "referrals",
        defaultFont={"family": "Georgia", "size": 40, "weight": 700, "color": "#AA0000"},
        labelFont={"family": "Arial", "size": 13, "weight": 400, "color": "#333333"},
        align="center", verticalAlign="top",
        textFrame={"marginLeft": 0.1, "marginRight": 0.1, "marginTop": 0.05, "marginBottom": 0.02, "unit": "in"},
    )
    deck = _deck("referrals_testimonials", {
        "name": "Stat Member", "photo": "", "business_type": "Software", "company": "Stat Co",
        "next_presenter": "", "referrals": "7", "one_to_ones": "2", "ceus": "1", "show_timer": False,
    }, master)
    shape = _shape_with(deck.slides[0], "2\n1-2-1s")
    assert _inches(shape) == (9.2, 1.5, 2.5, .8)
    frame = shape.text_frame
    assert [p.text for p in frame.paragraphs] == ["2", "1-2-1s"]
    value, label = _first_run(shape, 0), _first_run(shape, 1)
    assert (value.font.name, value.font.size, value.font.bold, str(value.font.color.rgb)) == (
        "Georgia", Pt(40), True, "AA0000")
    assert (label.font.name, label.font.size, label.font.bold, str(label.font.color.rgb)) == (
        "Arial", Pt(13), False, "333333")
    assert all(p.alignment == PP_ALIGN.CENTER for p in frame.paragraphs)
    assert frame.vertical_anchor == MSO_ANCHOR.TOP
    assert (frame.margin_left, frame.margin_top, frame.margin_bottom) == (Inches(.1), Inches(.05), Inches(.02))


def test_stat_slot_without_fonts_keeps_the_existing_fallback_for_both_lines():
    deck = _deck("referrals_testimonials", {
        "name": "Plain Stat", "photo": "", "business_type": "Software", "company": "Plain Co",
        "next_presenter": "", "referrals": "3", "one_to_ones": "2", "ceus": "1", "show_timer": False,
    }, _member_master("referrals_testimonials"))
    shape = _shape_with(deck.slides[0], "3\nReferrals")
    for index in (0, 1):
        run = _first_run(shape, index)
        assert (run.font.name, run.font.size) == ("Calibri", Pt(24))


def _lt19_weekly_master(name_pt=44):
    master = _member_master("weekly_presentation")
    _set_slot(master, "name", bbox={"x": 4.7, "y": 1.55, "w": 8.3, "h": .95},
              defaultFont={"family": "Calibri", "size": name_pt, "weight": 700, "color": "#C8102E"})
    for name, y, h in (("business_type", 2.6, 1.1), ("company", 3.75, 1.3), ("next_presenter", 5.1, .85)):
        _set_slot(master, name, bbox={"x": 4.7, "y": y, "w": 8.3, "h": h})
    return master


def _name_run_size(data_name, master):
    deck = _deck("weekly_presentation", {
        "name": data_name, "photo": "", "business_type": "Software", "company": "Fit Co",
        "next_presenter": "", "show_timer": False,
    }, master)
    return _first_run(_shape_with(deck.slides[0], data_name)).font.size


def test_long_member_name_uses_measured_width_and_short_names_keep_the_slot_size():
    long_name = "Abhishek Mandhania Venkataraman Subramaniam Narayan Iyer Rao"
    assert len(long_name) == 60
    # Calibri Bold advances: 20 pt is the largest size whose summed advance fits the 8.3 in
    # slot. Native PowerPoint keeps 21 pt on one line through pair kerning, which the model
    # does not claim, so it stays one point under.
    assert _name_run_size(long_name, _lt19_weekly_master()) == Pt(20)
    assert _name_run_size("Ravi Rao", _lt19_weekly_master()) == Pt(44)


def test_member_text_measurement_scales_with_the_slot_font_size():
    from templates_weekly import _fit_member_size
    long_name = "x" * 60
    # 60 x 0.5 em (Arial "x") fit 8.3 in up to 19 pt, which native PowerPoint agrees with
    # (the earlier approximate table said 21 pt and wrapped).
    assert _fit_member_size(long_name, 22, 8.3, "name", "weekly_presentation") == 19
    assert _fit_member_size("Ravi Rao", 22, 8.3, "name", "weekly_presentation") == 22


def test_member_text_measurement_scales_with_the_slot_width():
    from templates_weekly import _fit_member_size
    # 14 x 0.5 em (Arial "x") fit 4.0 in up to 41 pt in PowerPoint; the 1 % width safety margin (R5 item 13)
    # keeps it one point clear of that limit, so it is 40 pt.
    assert _fit_member_size("x" * 14, 44, 4.0, "name", "referrals_testimonials") == 40
    # The same text in the 8.3 in Weekly column still fits at the cap.
    assert _fit_member_size("x" * 14, 44, 8.3, "name", "weekly_presentation") == 44
    # A slot narrower than the reference column must shrink sooner.
    assert _fit_member_size("x" * 14, 44, 2.0, "name", "weekly_presentation") < 44


def test_long_company_category_and_next_presenter_shrink_on_selected_masters():
    # Title-cased words so the renderer's own casing leaves the text unchanged.
    category = " ".join(["Alpha"] * 10)       # 59 chars
    company = " ".join(["Alpha"] * 13)        # 77 chars
    next_presenter = " ".join(["Alpha"] * 11)  # 65 chars (+17 for the prefix = 82)
    deck = _deck("weekly_presentation", {
        "name": "Fit Member", "photo": "", "business_type": category,
        "company": company, "next_presenter": next_presenter, "show_timer": False,
    }, _lt19_weekly_master())
    slide = deck.slides[0]
    category_pt = _first_run(_shape_with(slide, category)).font.size
    company_pt = _first_run(_shape_with(slide, company)).font.size
    next_pt = _first_run(_shape_with(slide, "Next Presenter – " + next_presenter)).font.size
    # Slots without a font fall back to the existing 24 pt body size. Their
    # measured glyph widths, rather than raw length, choose the largest fit. The
    # Calibri Regular advances give 23, 18 and 17 pt, native PowerPoint's own one-line
    # limits for these strings; the 1 % width safety margin (R5 item 13) keeps the
    # company and next-presenter lines one point clear of that limit.
    assert category_pt == Pt(23)
    assert company_pt == Pt(17)
    assert next_pt == Pt(16)
