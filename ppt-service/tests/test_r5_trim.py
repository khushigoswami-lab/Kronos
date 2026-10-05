"""R5 item 11: red frames baked into member photo pixels are trimmed in LT20 rect mode only.

Photos are synthetic (a smooth backdrop with a skin-tone head) so the tests need no binary fixtures; the real
deck photos are covered by the contact-sheet check recorded with the R5 trim lane.
"""
import sys
from pathlib import Path

import pytest
from PIL import Image, ImageDraw
from pptx import Presentation
from pptx.util import Inches

PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

import photo_trim  # noqa: E402
import theme_runtime  # noqa: E402
from theme import (  # noqa: E402
    THEME_PATH, _add_rounded_photo, compute_crop_fractions, compute_trimmed_crop_fractions, refit_portrait_crop,
)

RECT_THEME = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT", "photoShape": "rect", "keepOutZones": []}
BASE_THEME = {"id": "t", "name": "t", "chromeMode": "BASE_LAYOUT"}
LEGACY_THEME = {"id": "t", "name": "t", "chromeMode": "LEGACY"}
FRAME = (178, 18, 24)


def _portrait(size=(260, 346), backdrop=(200, 202, 205)):
    w, h = size
    im = Image.new("RGB", size, backdrop)
    d = ImageDraw.Draw(im)
    d.ellipse([w * 0.3, h * 0.2, w * 0.7, h * 0.55], fill=(205, 160, 130))
    d.rectangle([w * 0.2, h * 0.6, w * 0.8, h], fill=(40, 50, 70))
    return im


def _framed(size=(260, 346), width=None, radius=None, **kw):
    im = _portrait(size, **kw)
    mn = min(size)
    ImageDraw.Draw(im).rounded_rectangle(
        [0, 0, size[0] - 1, size[1] - 1], radius=radius or int(0.075 * mn), outline=FRAME,
        width=width or max(3, int(0.012 * mn)))
    return im


def _red_count(im):
    return photo_trim._red_mask(im).histogram()[255]


# --- detection: framed photos -----------------------------------------------------------------------

@pytest.mark.parametrize("size", [(256, 346), (253, 346), (130, 158), (740, 864), (1048, 1090)])
def test_full_frame_is_detected_and_trims_clean(size):
    im = _framed(size)
    inset = photo_trim.detect_frame_inset(im)
    assert inset > 0
    out = photo_trim.trim_image(im, inset)
    assert out.size == (size[0] - 2 * inset, size[1] - 2 * inset)
    assert _red_count(out) == 0
    assert photo_trim.detect_frame_inset(out) == 0           # idempotent
    assert inset <= 0.07 * min(size) + 4                      # conservative crop, never more than the arcs need


def test_full_frame_survives_jpeg_compression(tmp_path):
    path = tmp_path / "framed.jpg"
    _framed((279, 346)).save(path, quality=80)
    inset = photo_trim.baked_frame_inset(str(path))
    assert inset > 0
    with Image.open(path) as im:
        assert _red_count(photo_trim.trim_image(im.convert("RGB"), inset)) == 0


def test_frame_on_a_red_clothing_photo_is_still_trimmed_and_the_clothing_kept():
    im = _portrait((262, 347))
    ImageDraw.Draw(im).rectangle([0, 250, 262, 347], fill=(210, 60, 40))     # red outfit running into the bottom edge
    ImageDraw.Draw(im).rounded_rectangle([0, 0, 261, 346], radius=19, outline=FRAME, width=4)
    inset = photo_trim.detect_frame_inset(im)
    assert inset > 0
    out = photo_trim.trim_image(im, inset)
    assert _red_count(out) > 1000                              # the clothing stays
    mask = photo_trim._red_mask(out)
    w, h = mask.size
    assert mask.crop((0, 0, w, 1)).histogram()[255] == 0       # no frame band left along the top


def test_corner_slivers_of_a_cropped_frame_are_trimmed():
    framed = _framed((400, 500), width=5, radius=34)
    cropped = framed.crop((6, 6, 394, 494))                    # the straight bands are gone, only the arcs remain
    assert _red_count(cropped) > 0
    inset = photo_trim.detect_frame_inset(cropped)
    assert inset > 0
    out = photo_trim.trim_image(cropped, inset)
    assert _red_count(out) == 0


# --- detection: untouched photos --------------------------------------------------------------------

def _untouched_cases():
    cases = {"plain": _portrait()}
    clothing = _portrait()
    ImageDraw.Draw(clothing).rectangle([30, 220, 230, 346], fill=(200, 40, 40))
    cases["red_clothing_bottom"] = clothing
    cases["red_background"] = _portrait(backdrop=(190, 30, 35))
    cases["all_red"] = Image.new("RGB", (260, 346), (200, 30, 30))
    lanyard = _portrait()
    ImageDraw.Draw(lanyard).polygon([(0, 0), (40, 0), (0, 40)], fill=(200, 30, 30))
    cases["red_corner_blob"] = lanyard
    bars = _portrait()
    d = ImageDraw.Draw(bars)
    d.rectangle([0, 0, 3, 346], fill=FRAME)
    d.rectangle([256, 0, 260, 346], fill=FRAME)
    cases["red_left_right_bars"] = bars
    one_side = _portrait()
    ImageDraw.Draw(one_side).rectangle([0, 0, 260, 3], fill=FRAME)
    cases["red_top_edge_only"] = one_side
    three = _portrait()
    d = ImageDraw.Draw(three)
    d.rectangle([0, 0, 260, 3], fill=FRAME)
    d.rectangle([0, 0, 3, 346], fill=FRAME)
    d.rectangle([256, 0, 260, 346], fill=FRAME)
    cases["red_three_sides"] = three
    textured = _portrait()
    d = ImageDraw.Draw(textured)
    for x in range(0, 20, 4):                                   # hands / lanyard texture in a corner
        for y in range(0, 20, 3):
            if (x + y) % 5:
                d.rectangle([x, y, x + 2, y + 1], fill=(190, 30, 30))
    cases["red_texture_corner"] = textured
    cases["tiny"] = Image.new("RGB", (30, 30), (200, 30, 30))
    cases["rgba_transparent"] = Image.new("RGBA", (260, 346), (200, 30, 30, 0))
    inner = _portrait()
    ImageDraw.Draw(inner).rounded_rectangle([40, 40, 220, 300], radius=20, outline=FRAME, width=4)
    cases["inner_red_ring"] = inner
    return cases


@pytest.mark.parametrize("name", sorted(_untouched_cases()))
def test_photo_without_a_frame_is_untouched(name):
    im = _untouched_cases()[name]
    assert photo_trim.detect_frame_inset(im) == 0
    assert photo_trim.trim_image(im) is im


def test_unreadable_or_missing_file_is_untouched(tmp_path):
    assert photo_trim.baked_frame_inset(str(tmp_path / "missing.jpg")) == 0
    bad = tmp_path / "bad.jpg"
    bad.write_bytes(b"not an image")
    assert photo_trim.baked_frame_inset(str(bad)) == 0


def test_stored_file_is_never_modified(tmp_path):
    path = tmp_path / "framed.png"
    _framed().save(path)
    before = path.read_bytes()
    assert photo_trim.baked_frame_inset(str(path)) > 0
    assert path.read_bytes() == before


# --- crop maths -------------------------------------------------------------------------------------

def test_trimmed_crop_with_no_inset_is_the_original_crop():
    args = (260, 346, 0.5, 0.35, 1.0, 0.9)
    assert compute_trimmed_crop_fractions(*args, inset=0) == compute_crop_fractions(*args)


@pytest.mark.parametrize("aspect", [0.7, 0.9, 1.3])
@pytest.mark.parametrize("zoom", [1.0, 2.5])
def test_trimmed_crop_stays_inside_the_frame_and_keeps_the_aspect(aspect, zoom):
    w, h, inset = 260, 346, 12
    l, t, r, b = compute_trimmed_crop_fractions(w, h, 0.1, 0.9, zoom, aspect, inset=inset)
    assert l >= inset / w - 1e-9 and t >= inset / h - 1e-9
    assert r >= inset / w - 1e-9 and b >= inset / h - 1e-9
    vis_w, vis_h = w * (1 - l - r), h * (1 - t - b)
    assert abs(vis_w / vis_h / aspect - 1) < 1e-6


# --- renderer integration ---------------------------------------------------------------------------

def _slide():
    prs = Presentation(THEME_PATH)
    return prs.slides.add_slide(prs.slide_layouts[11])


def _make(tmp_path):
    path = tmp_path / "framed.png"
    _framed((256, 346)).save(path)
    return path


def _picture(tmp_path, theme, **kwargs):
    path = _make(tmp_path)
    slide = _slide()
    with theme_runtime.theme_build_context(theme):
        pic = _add_rounded_photo(slide, str(path), Inches(1), Inches(1), Inches(2), Inches(2.5), **kwargs)
    return slide, pic


def _crops(pic):
    return pic.crop_left, pic.crop_top, pic.crop_right, pic.crop_bottom


def test_rect_mode_crops_inside_the_frame(tmp_path):
    inset = photo_trim.baked_frame_inset(str(_make(tmp_path)))
    assert inset > 0
    for kwargs in ({}, {"crop_x": 0.5, "crop_y": 0.35, "crop_zoom": 1.0}, {"crop_x": 0.0, "crop_y": 1.0, "crop_zoom": 1.0}):
        _, pic = _picture(tmp_path, RECT_THEME, **kwargs)
        l, t, r, b = _crops(pic)
        assert l >= inset / 256 - 2e-5 and r >= inset / 256 - 2e-5
        assert t >= inset / 346 - 2e-5 and b >= inset / 346 - 2e-5


def test_rect_mode_stretch_fit_is_trimmed_by_the_inset(tmp_path):
    inset = photo_trim.baked_frame_inset(str(_make(tmp_path)))
    _, pic = _picture(tmp_path, RECT_THEME, fit="stretch")
    assert abs(pic.crop_left - inset / 256) < 2e-5 and abs(pic.crop_top - inset / 346) < 2e-5


@pytest.mark.parametrize("theme", [None, LEGACY_THEME, BASE_THEME])
def test_outside_rect_mode_the_crop_is_unchanged(tmp_path, theme):
    _, pic = _picture(tmp_path, theme)
    expected = compute_crop_fractions(256, 346, 0.5, 0.35, 1.0, pic.width / pic.height)
    assert _crops(pic) == pytest.approx(expected, abs=2e-5)
    slide, pic2 = _picture(tmp_path, theme, crop_x=0.4, crop_y=0.3, crop_zoom=1.5)
    assert _crops(pic2) == pytest.approx(compute_crop_fractions(256, 346, 0.4, 0.3, 1.5, pic2.width / pic2.height), abs=2e-5)
    assert not hasattr(slide, "_portrait_trim_inset")


def test_rect_mode_unframed_photo_has_the_original_crop(tmp_path):
    path = tmp_path / "plain.png"
    _portrait((256, 346)).save(path)
    slide = _slide()
    with theme_runtime.theme_build_context(RECT_THEME):
        pic = _add_rounded_photo(slide, str(path), Inches(1), Inches(1), Inches(2), Inches(2.5))
    assert _crops(pic) == pytest.approx(compute_crop_fractions(256, 346, 0.5, 0.35, 1.0, pic.width / pic.height), abs=2e-5)


def test_refit_after_a_resize_keeps_trimming(tmp_path):
    slide, pic = _picture(tmp_path, RECT_THEME)
    inset = photo_trim.baked_frame_inset(str(_make(tmp_path)))
    pic.width, pic.height = Inches(3), Inches(2)
    assert refit_portrait_crop(slide, pic)
    l, t, r, b = _crops(pic)
    assert min(l, r) >= inset / 256 - 2e-5 and min(t, b) >= inset / 346 - 2e-5
    vis = (256 * (1 - l - r)) / (346 * (1 - t - b))
    assert abs(vis / (pic.width / pic.height) - 1) < 1e-4
