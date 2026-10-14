"""
Tests for K2.4 (M04): photo-made product video uses the slide background colour for padding.
"""

from pathlib import Path
from PIL import Image
import pytest

from member_intro_media import (
    _fit_filter,
    _fingerprint,
    _normalise_photo,
    _hex_or_name_to_rgb,
    prepare_intro_media,
    prepare_intro_poster,
)
from templates_weekly import _resolve_intro_pad_color


def test_fit_filter_contains_pad_color():
    ff = _fit_filter(1280, 720, "contain", pad_color="#FFFFFF")
    assert "color=#FFFFFF" in ff

    ff_black = _fit_filter(1280, 720, "contain", pad_color="black")
    assert "color=black" in ff_black

    ff_custom = _fit_filter(640, 360, "contain", pad_color="#0F172A")
    assert "color=#0F172A" in ff_custom

    ff_0x = _fit_filter(640, 360, "contain", pad_color="0xFFFFFF")
    assert "color=#FFFFFF" in ff_0x


def test_fingerprint_changes_with_pad_color(tmp_path):
    p = tmp_path / "sample.png"
    im = Image.new("RGB", (100, 100), (255, 0, 0))
    im.save(str(p))

    fp1 = _fingerprint("m1", 30, "photos", None, [str(p)], 1280, 720, "contain", pad_color="black")
    fp2 = _fingerprint("m1", 30, "photos", None, [str(p)], 1280, 720, "contain", pad_color="#FFFFFF")
    fp3 = _fingerprint("m1", 30, "photos", None, [str(p)], 1280, 720, "contain", pad_color="#0F172A")

    assert fp1 != fp2
    assert fp2 != fp3
    assert fp1 != fp3


def test_hex_or_name_to_rgb():
    assert _hex_or_name_to_rgb("black") == (0, 0, 0)
    assert _hex_or_name_to_rgb("white") == (255, 255, 255)
    assert _hex_or_name_to_rgb("#FFFFFF") == (255, 255, 255)
    assert _hex_or_name_to_rgb("#000000") == (0, 0, 0)
    assert _hex_or_name_to_rgb("0xFF0000") == (255, 0, 0)


def test_normalise_photo_flattens_transparency_on_pad_color(tmp_path):
    src = tmp_path / "transparent.png"
    im = Image.new("RGBA", (50, 50), (0, 0, 0, 0))
    im.save(str(src))

    work_dir = str(tmp_path / "work")
    Path(work_dir).mkdir(parents=True, exist_ok=True)
    norm = _normalise_photo(str(src), work_dir, 0, pad_color="#FFFFFF")
    with Image.open(norm) as opened:
        assert opened.mode == "RGB"
        # Since original was 100% transparent, flattened pixel must be white
        assert opened.getpixel((10, 10)) == (255, 255, 255)


def test_resolve_intro_pad_color_precedence():
    # 1. mediaSlot mediaBackground wins
    slot = {"mediaBackground": "#123456"}
    doc = {"background": {"type": "color", "value": "#ABCDEF"}}
    assert _resolve_intro_pad_color(slot, doc) == "#123456"

    # 2. Document color background wins if no slot mediaBackground
    slot_no_bg = {}
    assert _resolve_intro_pad_color(slot_no_bg, doc) == "#ABCDEF"

    # 3. Default to black if neither exists
    assert _resolve_intro_pad_color({}, {}) == "black"


def test_prepare_intro_media_and_poster_with_pad_color(tmp_path):
    p = tmp_path / "photo.png"
    im = Image.new("RGB", (300, 600), (200, 50, 50))  # portrait aspect
    im.save(str(p))

    cache = str(tmp_path / "cache")
    out = prepare_intro_media(
        member_id="mem-1",
        product_service_video=None,
        product_photos=[str(p)],
        timer_seconds=1,
        cache_dir=cache,
        target_width=1280,
        target_height=720,
        fit="contain",
        pad_color="#FFFFFF",
    )
    assert out is not None
    assert out.is_file()
    assert out.stat().st_size > 0

    poster = prepare_intro_poster(out, cache)
    assert poster is not None
    assert poster.is_file()
