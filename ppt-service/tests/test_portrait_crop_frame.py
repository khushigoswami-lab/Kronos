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
from linked_chrome import BOUND_TEMPLATE_CAPABILITIES  # noqa: E402
from slide_templates import TEMPLATE_MAP, build_full_presentation  # noqa: E402
from theme import THEME_PATH, _add_rounded_photo  # noqa: E402
import templates_person as person  # noqa: E402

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


# -- deck-level: every registered photo-bearing people template --

_PHOTO_SLOT_KINDS = {"title": "title", "photo": "photo_grid", "photos": "photo_grid", "name": "names", "names": "names"}


def _slot(name, index):
    """One resolved-layout slot; photo slots deliberately change aspect."""
    kind = _PHOTO_SLOT_KINDS.get(name, "body")
    if name == "photo":
        bbox = {"x": .55, "y": 1.25, "w": 3.8, "h": 4.5}
    elif name == "photos":
        bbox = {"x": .55, "y": 1.25, "w": 6.0, "h": 4.5}
    else:
        bbox = {"x": 4.6, "y": .35 + index * .26, "w": 7.5, "h": .24}
    return {"name": name, "kind": kind, "bbox": bbox}


def _resolved_people_layout(template):
    """A complete, saved-master shaped document for the actual deck route."""
    # ``member_cards`` opts multi-person into a separate atomic-card renderer;
    # omitting that optional slot deliberately exercises the existing bound
    # photo-grid path whose final frames this regression protects.
    names = [name for name in BOUND_TEMPLATE_CAPABILITIES[template] if name != "member_cards"]
    slots = [_slot(name, index) for index, name in enumerate(names)]
    if template in {"weekly_presentation", "referrals_testimonials"}:
        # These two render directly from their selected master, whose complete
        # contract includes slots that have no visible test payload.
        required = ["title", "photo", "name", "business_type", "company", "next_presenter", "timer"]
        if template == "referrals_testimonials":
            required.extend(["referrals", "one_to_ones", "ceus"])
        slots = [_slot(name, index) for index, name in enumerate(required)]
    return {
        "templateKey": template,
        "meta": {"sourceStaticMode": "replace"},
        "background": {"type": "color", "value": "#FFFFFF"},
        "slots": slots,
        "elements": [],
    }


def _people_template_data(photo):
    members = [{"name": f"Member {index}", "role": "Role", "category": "Category", "company": "Company", "photo": photo}
               for index in range(1, 4)]
    return {
        "single_person": {"title": "T", "name": "Member", "role": "Role", "category": "Category", "company": "Company", "photo": photo},
        "side_by_side": {"title": "T", "name": "Member", "role": "Role", "photo": photo},
        "multi_person": {"title": "T", "people": members},
        "presenter_card": {"title": "T", "name": "Member", "category": "Category", "company": "Company", "photo": photo},
        "person_stats": {"title": "T", "photo": photo, "stats": [{"value": "1", "label": "Stat"}]},
        "weekly_presentation": {"title": "T", "name": "Member", "business_type": "Category", "company": "Company", "photo": photo, "show_timer": False},
        "referrals_testimonials": {"title": "T", "name": "Member", "business_type": "Category", "company": "Company", "photo": photo, "show_timer": False, "referrals": "1", "one_to_ones": "1", "ceus": "1"},
        "sponsor": {"title": "T", "sponsor_name": "Member", "company_name": "Company", "photo": photo},
        "champion": {"title": "T", "name": "Member", "achievement": "Achievement", "photo": photo},
        "champions_auto": {"title": "T", "members": members},
        "sponsor_card": {"title": "T", "name": "Member", "subtitle": "Role", "photo": photo},
    }


def _photo_bound_templates():
    return {
        name for name, groups in BOUND_TEMPLATE_CAPABILITIES.items()
        if {"photo", "photos"}.intersection(groups) and name in TEMPLATE_MAP
    }


@pytest.mark.parametrize("size", [(790, 1000), (1000, 750), (500, 500)])
def test_no_member_portrait_is_distorted_in_each_resolved_people_template_deck(tmp_path, size):
    """The saved deck's final member ``p:pic`` frames preserve source aspect."""
    photo = _photo(tmp_path, size)
    cases = _people_template_data(photo)
    assert set(cases) == _photo_bound_templates(), "register new photo templates in this deck fixture"

    layouts = {name: _resolved_people_layout(name) for name in cases}
    items = [
        {"template": name, "data": data, "_origin_id": name}
        for name, data in cases.items()
    ]
    deck = Presentation(build_full_presentation(
        items, chapter_id="other-chapter", kronos_chapter_id="kronos",
        resolved_layouts=layouts, linked_layout_keys=layouts.keys(),
    ))
    pictures = [
        pic for slide in deck.slides for pic in member_pictures(slide, photo)
        if pic._element.tag.endswith("}pic")
    ]
    assert pictures, "deck fixture must emit member p:pic frames"
    assert len(pictures) >= len(cases), "every people template must emit its member portrait"
    for pic in pictures:
        assert distortion(pic) < .01
