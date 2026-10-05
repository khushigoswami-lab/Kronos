"""Member portraits are cropped for the frame they are finally drawn in.

A builder crops its picture for the builder's own frame. When a bound layout
(e.g. "Leadership - President Announcement") then moves/resizes that picture,
the crop must be recomputed for the final frame, otherwise the portrait is
stretched (round-3 R1: 3.62x4.87 builder frame resized to 3.80x4.50).
"""
import sys
from pathlib import Path

import pytest
from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.util import Inches

SERVICE = Path(__file__).resolve().parents[1]
if str(SERVICE) not in sys.path:
    sys.path.insert(0, str(SERVICE))

from linked_bindings import apply_bound_layout, get_bindings, register_shape  # noqa: E402
from theme import THEME_PATH, _add_rounded_photo  # noqa: E402
import templates_person as person  # noqa: E402
import templates_weekly as weekly  # noqa: E402
import templates_sponsor_card as sponsor_card  # noqa: E402
import templates_champions as champions  # noqa: E402

PHOTO_SIZE = (790, 1000)  # source aspect 0.79 (like a typical headshot)
PRESIDENT_SLOT = {"x": 0.55, "y": 1.5, "w": 3.8, "h": 4.5}


def _photo(tmp_path, size=PHOTO_SIZE, name="member.png"):
    path = tmp_path / name
    Image.new("RGB", size, "#2457A6").save(path)
    return str(path)


def distortion(pic):
    """|displayed aspect / visible-source aspect - 1| after srcRect."""
    src_w, src_h = pic.image.size
    vis_w = src_w * (1 - pic.crop_left - pic.crop_right)
    vis_h = src_h * (1 - pic.crop_top - pic.crop_bottom)
    return abs((pic.width / pic.height) / (vis_w / vis_h) - 1)


def member_pictures(slide, photo_path):
    with Image.open(photo_path) as src:
        size = src.size
    return [s for s in slide.shapes
            if s.shape_type == MSO_SHAPE_TYPE.PICTURE and s.image.size == size]


def test_president_announcement_portrait_not_stretched(tmp_path):
    photo = _photo(tmp_path)
    prs = Presentation(THEME_PATH)
    # Name-only data takes the legacy 3.62x4.87 builder frame.
    slide = person.build_single_person_slide(
        prs, {"title": "President Announcement", "name": "Test Member",
              "subtitle": "President", "photo": photo})
    (pic,) = member_pictures(slide, photo)
    assert distortion(pic) < 0.01  # builder frame is right before the bind
    apply_bound_layout(slide, {"slots": [{"name": "photo", "bbox": PRESIDENT_SLOT}]}, {})
    assert pic.width == Inches(3.8) and pic.height == Inches(4.5)
    assert distortion(pic) < 0.01


def test_resized_portrait_keeps_member_crop_centre_and_zoom(tmp_path):
    photo = _photo(tmp_path)
    prs = Presentation(THEME_PATH)
    slide = person.build_single_person_slide(
        prs, {"title": "T", "name": "N", "subtitle": "R", "photo": photo,
              "photo_crop_x": 0.5, "photo_crop_y": 0.2, "photo_crop_zoom": 2.0})
    (pic,) = member_pictures(slide, photo)
    before = (pic.crop_top, pic.crop_bottom)
    apply_bound_layout(slide, {"slots": [{"name": "photo", "bbox": PRESIDENT_SLOT}]}, {})
    assert distortion(pic) < 0.01
    # zoom 2 still shows about half the source, still biased towards the top
    visible_h = 1 - pic.crop_top - pic.crop_bottom
    assert visible_h < 0.6
    assert pic.crop_top < pic.crop_bottom
    assert before != (pic.crop_top, pic.crop_bottom)


def test_native_seed_geometry_is_not_refit(tmp_path):
    photo = _photo(tmp_path)
    prs = Presentation(THEME_PATH)
    slide = person.build_single_person_slide(
        prs, {"title": "T", "name": "N", "subtitle": "R", "photo": photo})
    (pic,) = member_pictures(slide, photo)
    before = (pic.crop_left, pic.crop_top, pic.crop_right, pic.crop_bottom)
    seed = {"x": pic.left / 914400, "y": pic.top / 914400,
            "w": pic.width / 914400, "h": pic.height / 914400}
    apply_bound_layout(slide, {"slots": [{"name": "photo", "bbox": dict(seed),
                                           "nativeGeometrySeed": dict(seed)}]}, {})
    assert (pic.crop_left, pic.crop_top, pic.crop_right, pic.crop_bottom) == before


def test_stretch_fit_pictures_are_left_alone(tmp_path):
    photo = _photo(tmp_path)
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    pic = _add_rounded_photo(slide, photo, Inches(1), Inches(1), Inches(2), Inches(2), fit="stretch")
    register_shape(slide, "photo", pic)
    apply_bound_layout(slide, {"slots": [{"name": "photo", "bbox": {"x": 1, "y": 1, "w": 4, "h": 2}}]}, {})
    assert (pic.crop_left, pic.crop_top, pic.crop_right, pic.crop_bottom) == (0, 0, 0, 0)


# -- deck-level: every people template, builder frame and a re-framed bind --

def _builders(photo):
    people = [{"name": f"Member {i}", "photo": photo, "category": "Cat", "company": "Co"}
              for i in range(3)]
    return {
        "single_person_legacy": lambda prs: person.build_single_person_slide(
            prs, {"title": "T", "name": "N", "subtitle": "R", "photo": photo}),
        "single_person_top": lambda prs: person.build_single_person_slide(
            prs, {"title": "T", "name": "N", "role": "R", "category": "C",
                  "company": "Co", "photo": photo}),
        "side_by_side": lambda prs: person.build_side_by_side_slide(
            prs, {"title": "T", "name": "N", "subtitle": "R", "photo": photo}),
        "presenter_card": lambda prs: person.build_presenter_card_slide(
            prs, {"title": "T", "name": "N", "company": "Co", "category": "C", "photo": photo}),
        "multi_person": lambda prs: person.build_multi_person_slide(
            prs, {"title": "T", "people": people}),
        "weekly_presentation": lambda prs: weekly.build_weekly_presentation_slide(
            prs, {"title": "T", "name": "N", "company": "Co", "business_type": "B", "photo": photo}),
        "referrals_testimonials": lambda prs: weekly.build_referrals_testimonials_slide(
            prs, {"title": "T", "name": "N", "company": "Co", "business_type": "B", "photo": photo}),
        "sponsor_card": lambda prs: sponsor_card.build_sponsor_card_slide(
            prs, {"title": "T", "name": "N", "subtitle": "S", "photo": photo}),
        "champions_single": lambda prs: champions.build_champions_auto_slide(
            prs, {"title": "T", "members": [{"name": "N", "photo": photo}], "subtitle": "S"}),
        "champions_grid": lambda prs: champions.build_champions_auto_slide(
            prs, {"title": "T", "members": [{"name": f"N{i}", "photo": photo} for i in range(4)],
                  "subtitle": "S"}),
    }


BUILDER_NAMES = ["single_person_legacy", "single_person_top", "side_by_side", "presenter_card",
                 "multi_person", "weekly_presentation", "referrals_testimonials",
                 "sponsor_card", "champions_single", "champions_grid"]


@pytest.mark.parametrize("name", BUILDER_NAMES)
@pytest.mark.parametrize("size", [(790, 1000), (1000, 750), (500, 500)])
def test_no_member_portrait_is_distorted(tmp_path, name, size):
    photo = _photo(tmp_path, size)
    prs = Presentation(THEME_PATH)
    slide = _builders(photo)[name](prs)
    pics = member_pictures(slide, photo)
    assert pics, f"{name}: no member portrait found"
    for pic in pics:
        assert distortion(pic) < 0.01, f"{name} builder frame"
    # Re-frame whichever binding group holds the portraits into a different
    # aspect; the final frame must be the one the crop is computed for.
    bindings = get_bindings(slide)
    for group in ("photo", "photos"):
        if group not in bindings:
            continue
        apply_bound_layout(slide, {"slots": [{"name": group, "bbox": {
            "x": 0.5, "y": 1.5, "w": 6.0 if group == "photos" else 3.8,
            "h": 4.5}}]}, {})
        for pic in member_pictures(slide, photo):
            assert distortion(pic) < 0.01, f"{name} after bind into {group} slot"
