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


@pytest.mark.parametrize("entrypoint", ["weekly_fallback", "rt_fallback", "weekly_linked", "weekly_bound"])
def test_every_photo_video_entrypoint_uses_nonblack_theme(tmp_path, monkeypatch, entrypoint):
    import io
    import subprocess
    import zipfile
    import templates_weekly
    from member_intro_media import FFMPEG

    photo = tmp_path / "portrait.png"
    Image.new("RGB", (60, 120), "red").save(photo)
    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(tmp_path / "cache"))
    template = "referrals_testimonials" if entrypoint == "rt_fallback" else "weekly_presentation"
    document = {
        "version": 1, "templateKey": template,
        "background": {"type": "theme"}, "elements": [],
        "slots": [
            {"name": name, "kind": kind, "bbox": box}
            for name, kind, box in [
                ("title", "title", {"x": .5, "y": .2, "w": 12, "h": .8}),
                ("photo", "photo_grid", {"x": .8, "y": 1.5, "w": 3, "h": 3}),
                ("name", "names", {"x": 4, "y": 1.5, "w": 4, "h": .8}),
                ("product_media", "photo_grid", {"x": 8, "y": 2, "w": 4, "h": 3}),
            ]
        ],
    }
    from pptx import Presentation
    from theme import THEME_PATH
    from theme_runtime import theme_build_context
    data = {"name": "Theme Member", "productPhotos": [str(photo)], "timer": 1}
    theme = {"chromeMode": "BASE_LAYOUT", "palette": {"background": "#123456"}}
    prs = Presentation(THEME_PATH)
    with theme_build_context(theme):
        if entrypoint == "weekly_bound":
            document["slots"].extend([
                {"name": name, "kind": "body", "bbox": {"x": 4, "y": 3, "w": 4, "h": .5}}
                for name in ("business_type", "company", "next_presenter", "timer")
            ])
            document["slots"][3]["name"] = "member_intro_media"
            assert templates_weekly.render_selected_member_master(prs, template, data, document)
        elif entrypoint == "weekly_linked":
            templates_weekly.build_weekly_presentation_slide(prs, data, resolved_layout=document)
        elif entrypoint == "weekly_fallback":
            templates_weekly.build_weekly_presentation_slide(prs, data)
        else:
            templates_weekly.build_referrals_testimonials_slide(prs, data)
    stream = io.BytesIO()
    prs.save(stream)
    raw = stream.getvalue()
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        clips = [n for n in archive.namelist() if n.startswith("ppt/media/") and n.endswith(".mp4")]
        assert len(clips) == 1
        clip = tmp_path / "embedded.mp4"
        clip.write_bytes(archive.read(clips[0]))
    frame = tmp_path / "frame.png"
    subprocess.run([FFMPEG, "-y", "-i", str(clip), "-frames:v", "1", str(frame)], check=True, capture_output=True)
    with Image.open(frame) as decoded:
        pixel = decoded.convert("RGB").getpixel((5, decoded.height // 2))
    assert pixel == pytest.approx((18, 52, 86), abs=5)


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
