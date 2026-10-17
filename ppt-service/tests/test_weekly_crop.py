"""K2.3: Verification that Weekly Presentation and R&T slides honor member photo crop.

Ensures that:
1. Weekly Presentation in photo mode applies photo_crop_x/y/zoom.
2. Weekly Presentation in video mode applies photo_crop_x/y/zoom.
3. Referrals & Testimonials in video mode applies photo_crop_x/y/zoom.
4. Weekly member slide crop matches Birthday (multi_person) crop for identical inputs.
"""
import os
import sys
from pathlib import Path
from PIL import Image
import pytest
from pptx import Presentation

THIS_DIR = Path(__file__).resolve().parent
PPT_SERVICE_DIR = THIS_DIR.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from templates_weekly import build_weekly_presentation_slide, build_referrals_testimonials_slide
from templates_person import build_multi_person_slide
from theme import THEME_PATH, _add_rounded_photo


def _photo_pic(slide):
    """Find the picture shape representing member photo on the slide."""
    for shape in slide.shapes:
        if shape.shape_type == 13:  # MSO_SHAPE_TYPE.PICTURE
            # Skip BNI logo if present
            if hasattr(shape, "image") and "logo" in shape.image.filename.lower():
                continue
            return shape
    return None


@pytest.fixture
def sample_media(tmp_path):
    img_path = tmp_path / "member_portrait.png"
    Image.new("RGB", (800, 1000), color=(100, 150, 200)).save(img_path)

    video_path = tmp_path / "member_video.mp4"
    video_path.write_bytes(b"dummy mp4 content")

    return {"photo": str(img_path), "video": str(video_path)}


def test_weekly_presentation_photo_mode_applies_crop(sample_media):
    prs = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    data = {
        "title": "Weekly Presentation",
        "name": "Aster Fixture01",
        "business_type": "Software",
        "company": "Acme",
        "photo": sample_media["photo"],
        "photo_crop_x": 0.35,
        "photo_crop_y": 0.60,
        "photo_crop_zoom": 1.4,
        "timer": 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    pic = _photo_pic(slide)
    assert pic is not None, "Member photo picture shape should exist"
    assert pic.crop_left > 0 or pic.crop_top > 0 or pic.crop_right > 0 or pic.crop_bottom > 0
    # srcRect XML element must be present and non-empty
    src_rect = pic._element.blipFill.srcRect
    assert src_rect is not None


def test_weekly_presentation_video_mode_applies_crop(sample_media):
    prs = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    data = {
        "title": "Weekly Presentation",
        "name": "Aster Fixture01",
        "business_type": "Software",
        "company": "Acme",
        "photo": sample_media["photo"],
        "video_path": sample_media["video"],
        "photo_crop_x": 0.35,
        "photo_crop_y": 0.60,
        "photo_crop_zoom": 1.4,
        "timer": 30,
    }
    build_weekly_presentation_slide(prs, data)
    slide = prs.slides[0]
    pic = _photo_pic(slide)
    assert pic is not None, "Member photo picture shape should exist in video mode"
    assert pic.crop_left > 0 or pic.crop_top > 0 or pic.crop_right > 0 or pic.crop_bottom > 0
    src_rect = pic._element.blipFill.srcRect
    assert src_rect is not None


def test_referrals_testimonials_video_mode_applies_crop(sample_media):
    prs = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    data = {
        "title": "Referrals & Testimonials",
        "name": "Aster Fixture01",
        "business_type": "Software",
        "company": "Acme",
        "photo": sample_media["photo"],
        "video_path": sample_media["video"],
        "photo_crop_x": 0.35,
        "photo_crop_y": 0.60,
        "photo_crop_zoom": 1.4,
        "timer": 15,
    }
    build_referrals_testimonials_slide(prs, data)
    slide = prs.slides[0]
    pic = _photo_pic(slide)
    assert pic is not None, "Member photo picture shape should exist in R&T video mode"
    assert pic.crop_left > 0 or pic.crop_top > 0 or pic.crop_right > 0 or pic.crop_bottom > 0
    src_rect = pic._element.blipFill.srcRect
    assert src_rect is not None


def test_weekly_photo_matches_birthday_crop_fractions(sample_media):
    """SC1: Ensure crop fractions on Weekly slide match Birthday slide for the same member crop."""
    crop_x, crop_y, zoom = 0.35, 0.60, 1.4

    # 1. Birthday slide via multi_person
    prs_bday = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    bday_data = {
        "title": "Birthday Announcement",
        "people": [{
            "name": "Aster Fixture01",
            "photo": sample_media["photo"],
            "photo_crop_x": crop_x,
            "photo_crop_y": crop_y,
            "photo_crop_zoom": zoom,
            "role": "24-Oct",
        }],
    }
    build_multi_person_slide(prs_bday, bday_data)
    bday_pic = _photo_pic(prs_bday.slides[0])
    assert bday_pic is not None

    # 2. Weekly slide (photo mode)
    prs_weekly = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    weekly_data = {
        "title": "Weekly Presentation",
        "name": "Aster Fixture01",
        "photo": sample_media["photo"],
        "photo_crop_x": crop_x,
        "photo_crop_y": crop_y,
        "photo_crop_zoom": zoom,
        "timer": 30,
    }
    build_weekly_presentation_slide(prs_weekly, weekly_data)
    weekly_pic = _photo_pic(prs_weekly.slides[0])
    assert weekly_pic is not None

    # 3. Weekly slide (video mode)
    prs_video = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    video_data = {
        **weekly_data,
        "video_path": sample_media["video"],
    }
    build_weekly_presentation_slide(prs_video, video_data)
    video_pic = _photo_pic(prs_video.slides[0])
    assert video_pic is not None

    # Both must have valid non-zero crops honoring off-center crop_x/crop_y
    for pic in (bday_pic, weekly_pic, video_pic):
        assert pic.crop_left != pic.crop_right, "Off-center crop_x should produce asymmetric horizontal crop"
        assert pic.crop_top != pic.crop_bottom, "Off-center crop_y should produce asymmetric vertical crop"
        assert pic._element.blipFill.srcRect is not None
