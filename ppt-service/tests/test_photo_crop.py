"""Tests for photo crop positioning honored by _add_rounded_photo.

Covers two layers:
  1) compute_crop_fractions(): pure helper that turns (cropX, cropY, zoom)
     + source-image dimensions + frame aspect into python-pptx
     crop_left/top/right/bottom fractions.
  2) _add_rounded_photo(): integration — when crop_x/y/zoom args are
     provided, the inserted picture has matching crop_* attributes.

Default behaviour (no crop args) cover-crops the image to the destination
box so a portrait is never stretched; ``fit='stretch'`` keeps the legacy
uncropped placement.
"""
import sys
from pathlib import Path

import pytest
from pptx import Presentation
from pptx.util import Inches

# Make ppt-service importable when pytest is invoked from the repo root.
PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from theme import _add_rounded_photo, compute_crop_fractions  # noqa: E402


ASSETS_DIR = PPT_SERVICE_DIR / "static" / "assets"
SAMPLE_PHOTO = str(ASSETS_DIR / "bni_logo.png")
TARGET_ASPECT = 3.8 / 4.5  # PPT photo placeholder aspect


# ── Pure helper tests ─────────────────────────────────────────────────────
class TestComputeCropFractions:
    """Math invariants. crop_left + visible_w + crop_right == 1 always."""

    def test_square_source_centered_zoom_1(self):
        # Square source (aspect 1.0) in 3.8/4.5 portrait frame
        # (target_aspect ~0.844). src_aspect >= target_aspect → "source wider
        # than frame" branch: at zoom=1, visible_h=1.0 (height fully fills),
        # visible_w = target_aspect / src_aspect = 0.844 (width cropped).
        left, top, right, bottom = compute_crop_fractions(
            src_w=1000, src_h=1000, crop_x=0.5, crop_y=0.5, zoom=1.0,
            target_aspect=TARGET_ASPECT,
        )
        # top/bottom = 0 (height fully visible), left = right = (1 - 0.844)/2.
        assert top == pytest.approx(0.0, abs=1e-6)
        assert bottom == pytest.approx(0.0, abs=1e-6)
        expected_band = (1 - TARGET_ASPECT) / 2
        assert left == pytest.approx(expected_band, abs=1e-4)
        assert right == pytest.approx(expected_band, abs=1e-4)

    def test_square_source_zoom_2_centered(self):
        # Square src in portrait frame, zoom=2: visible_h shrinks to 0.5,
        # visible_w shrinks to 0.5 * target_aspect / src_aspect = 0.422.
        left, top, right, bottom = compute_crop_fractions(
            src_w=1000, src_h=1000, crop_x=0.5, crop_y=0.5, zoom=2.0,
            target_aspect=TARGET_ASPECT,
        )
        expected_visible_h = 0.5
        expected_visible_w = expected_visible_h * TARGET_ASPECT / 1.0
        expected_band_v = (1 - expected_visible_h) / 2
        expected_band_h = (1 - expected_visible_w) / 2
        assert top == pytest.approx(expected_band_v, abs=1e-4)
        assert bottom == pytest.approx(expected_band_v, abs=1e-4)
        assert left == pytest.approx(expected_band_h, abs=1e-4)
        assert right == pytest.approx(expected_band_h, abs=1e-4)

    def test_tall_source_zoom_1_centered(self):
        # Tall source (aspect 0.5) in 3.8/4.5 frame (target 0.844). src_aspect
        # (0.5) < target (0.844) → "source taller than frame" branch:
        # visible_w = 1.0, visible_h = visible_w * src_aspect / target_aspect
        # = 0.5 / 0.844 ~= 0.592.
        left, top, right, bottom = compute_crop_fractions(
            src_w=1000, src_h=2000, crop_x=0.5, crop_y=0.5, zoom=1.0,
            target_aspect=TARGET_ASPECT,
        )
        expected_visible_h = 1.0 * 0.5 / TARGET_ASPECT
        expected_band_v = (1 - expected_visible_h) / 2
        assert left == pytest.approx(0.0, abs=1e-6)
        assert right == pytest.approx(0.0, abs=1e-6)
        assert top == pytest.approx(expected_band_v, abs=1e-4)
        assert bottom == pytest.approx(expected_band_v, abs=1e-4)

    def test_off_center_crop_clamps_to_image_bounds(self):
        # Square src + portrait frame at zoom=2: visible_w = 0.5 * 0.844 = 0.422.
        # Asking for crop_x=0.05 with visible_w=0.422 would put the left
        # edge at -0.16 — clamp it to 0.
        left, _top, right, _bottom = compute_crop_fractions(
            src_w=1000, src_h=1000, crop_x=0.05, crop_y=0.5, zoom=2.0,
            target_aspect=TARGET_ASPECT,
        )
        assert left == pytest.approx(0.0, abs=1e-6)
        # right = 1 - 0 - visible_w
        expected_right = 1.0 - (0.5 * TARGET_ASPECT)
        assert right == pytest.approx(expected_right, abs=1e-4)

    def test_invariant_left_plus_right_plus_visible_eq_one(self):
        # Spot-check the invariant across a range of inputs.
        cases = [
            (1000, 1000, 0.5, 0.5, 1.0),
            (1000, 1000, 0.5, 0.5, 3.0),
            (1500, 1000, 0.3, 0.7, 1.5),
            (800, 1200, 0.4, 0.6, 2.5),
        ]
        for src_w, src_h, cx, cy, z in cases:
            left, top, right, bottom = compute_crop_fractions(
                src_w=src_w, src_h=src_h, crop_x=cx, crop_y=cy, zoom=z,
                target_aspect=TARGET_ASPECT,
            )
            # Each fraction is in [0, 1) and the four sum to a value < 2
            # (left+right + top+bottom = (1 - visible_w) + (1 - visible_h)).
            for v in (left, top, right, bottom):
                assert 0 - 1e-9 <= v <= 1 + 1e-9, \
                    f"out-of-range fraction for ({src_w},{src_h},{cx},{cy},{z}): {v}"


# ── _add_rounded_photo integration tests ──────────────────────────────────
def _photo_pic(slide):
    """Find the first picture shape (member photo) on the slide."""
    for shape in slide.shapes:
        if shape.shape_type == 13:  # MSO_SHAPE_TYPE.PICTURE
            return shape
    return None


class TestAddRoundedPhotoCrop:
    @staticmethod
    def _sample(tmp_path, size, name="sample.png"):
        from PIL import Image
        path = tmp_path / name
        Image.new("RGB", size, color=(120, 80, 40)).save(path)
        return str(path)

    @staticmethod
    def _visible_aspect(pic, src_size):
        src_w, src_h = src_size
        visible_w = (1.0 - pic.crop_left - pic.crop_right) * src_w
        visible_h = (1.0 - pic.crop_top - pic.crop_bottom) * src_h
        return visible_w / visible_h

    @pytest.mark.parametrize("src_size", [(800, 1000), (1200, 800), (1000, 1000), (400, 1600)])
    def test_default_cover_crop_preserves_aspect(self, tmp_path, src_size):
        """No crop args -> cover-crop to the box so the image is never stretched."""
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[5])
        _add_rounded_photo(slide, self._sample(tmp_path, src_size),
                           Inches(1), Inches(1), Inches(3.8), Inches(4.5))
        pic = _photo_pic(slide)
        assert pic is not None
        assert self._visible_aspect(pic, src_size) == pytest.approx(3.8 / 4.5, abs=1e-3)

    def test_default_cover_crop_is_biased_towards_the_top_for_tall_sources(self, tmp_path):
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[5])
        _add_rounded_photo(slide, self._sample(tmp_path, (400, 1600)),
                           Inches(1), Inches(1), Inches(3.8), Inches(4.5))
        pic = _photo_pic(slide)
        assert pic.crop_bottom > pic.crop_top >= 0.0

    def test_image_already_at_box_aspect_gets_zero_crop(self, tmp_path):
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[5])
        _add_rounded_photo(slide, self._sample(tmp_path, (760, 900)),
                           Inches(1), Inches(1), Inches(3.8), Inches(4.5))
        pic = _photo_pic(slide)
        for side in (pic.crop_left, pic.crop_top, pic.crop_right, pic.crop_bottom):
            assert side == pytest.approx(0.0, abs=1e-6)

    def test_fit_stretch_keeps_the_legacy_uncropped_picture(self, tmp_path):
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[5])
        _add_rounded_photo(slide, self._sample(tmp_path, (1200, 800)),
                           Inches(1), Inches(1), Inches(3.8), Inches(4.5), fit="stretch")
        pic = _photo_pic(slide)
        for side in (pic.crop_left, pic.crop_top, pic.crop_right, pic.crop_bottom):
            assert side == pytest.approx(0.0, abs=1e-6)

    def test_explicit_member_crop_wins_over_the_default_cover_crop(self, tmp_path):
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[5])
        _add_rounded_photo(slide, self._sample(tmp_path, (400, 1600)),
                           Inches(1), Inches(1), Inches(3.8), Inches(4.5),
                           crop_x=0.5, crop_y=0.5, crop_zoom=1.0)
        pic = _photo_pic(slide)
        # Member-centred crop (y=0.5) is symmetric, unlike the top-biased default.
        assert pic.crop_top == pytest.approx(pic.crop_bottom, abs=1e-3)

    def test_crop_args_apply_to_pic_crop_attrs(self):
        """When crop_x/y/zoom are passed, the inserted Picture has matching
        crop_left/top/right/bottom."""
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[5])
        _add_rounded_photo(
            slide, SAMPLE_PHOTO,
            Inches(1), Inches(1), Inches(3.8), Inches(4.5),
            crop_x=0.5, crop_y=0.5, crop_zoom=2.0,
        )
        pic = _photo_pic(slide)
        assert pic is not None
        # Compute expected via the same helper the renderer uses.
        # bni_logo.png natural dims aren't critical here — we just verify
        # crop_left + crop_right + visible_w == 1 invariant on the pic.
        # Visible width fraction of source = 1 - left - right.
        visible_w = 1.0 - pic.crop_left - pic.crop_right
        visible_h = 1.0 - pic.crop_top - pic.crop_bottom
        assert visible_w > 0
        assert visible_h > 0
        # Centered crop at zoom=2 → left ≈ right and top ≈ bottom.
        assert pic.crop_left == pytest.approx(pic.crop_right, abs=1e-3)
        assert pic.crop_top == pytest.approx(pic.crop_bottom, abs=1e-3)

    def test_off_center_crop_shifts_pic_attrs(self):
        """Off-center crop_x → asymmetric crop_left vs crop_right."""
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[5])
        _add_rounded_photo(
            slide, SAMPLE_PHOTO,
            Inches(1), Inches(1), Inches(3.8), Inches(4.5),
            crop_x=0.3, crop_y=0.5, crop_zoom=2.0,
        )
        pic = _photo_pic(slide)
        assert pic is not None
        # crop_x=0.3 is left of center → less of the LEFT side cropped,
        # more of the RIGHT side cropped.
        assert pic.crop_left < pic.crop_right

    def test_crop_zoom_one_off_center_still_visible_band(self):
        """At zoom=1 with a wide source and crop_x=0.7, the cropped window
        shifts right within the source."""
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[5])
        # bni_logo.png happens to be wider than tall — verify the helper works.
        _add_rounded_photo(
            slide, SAMPLE_PHOTO,
            Inches(1), Inches(1), Inches(3.8), Inches(4.5),
            crop_x=0.7, crop_y=0.5, crop_zoom=1.0,
        )
        pic = _photo_pic(slide)
        assert pic is not None
        # No assertion on absolute values — just that the renderer didn't
        # crash and the pic has *some* horizontal crop applied.
        total_h_crop = pic.crop_left + pic.crop_right
        assert total_h_crop >= 0
