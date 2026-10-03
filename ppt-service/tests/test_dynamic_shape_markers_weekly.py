from pathlib import Path

import imageio_ffmpeg
from PIL import Image
from pptx import Presentation

import templates_weekly
from linked_bindings import get_bindings
from templates_weekly import build_referrals_testimonials_slide, build_weekly_presentation_slide
from theme import THEME_PATH


def _image(tmp_path, name):
    path = Path(tmp_path) / name
    Image.new("RGB", (32, 24), (100, 40, 200)).save(path)
    return str(path)


def _video(tmp_path, name):
    path = Path(tmp_path) / name
    result = __import__("subprocess").run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-f", "lavfi", "-i", "color=c=0x203080:s=32x24:r=2:d=1",
        "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", str(path),
    ], capture_output=True, text=True, timeout=30)
    assert result.returncode == 0
    return str(path)


def _assert_direct_slide_shapes(slide, bindings):
    owned = {id(shape._element) for shape in slide.shapes}
    claimed = []
    for shapes in bindings.values():
        for shape in shapes:
            assert id(shape._element) in owned
            claimed.append(id(shape._element))
    assert len(claimed) == len(set(claimed))


def _member_card_data(tmp_path, **extra):
    data = {
        "title": "Marker Weekly",
        "name": "Marker Member",
        "business_type": "Marker Category",
        "company": "Marker Company",
        "next_presenter": "Marker Next",
        "photo": _image(tmp_path, "member.png"),
        "show_timer": False,
    }
    data.update(extra)
    return data


def test_weekly_photo_and_video_branches_register_only_their_source_constructed_groups(tmp_path):
    prs = Presentation(THEME_PATH)
    photo_slide = build_weekly_presentation_slide(prs, _member_card_data(tmp_path))
    video_slide = build_weekly_presentation_slide(prs, _member_card_data(
        tmp_path,
        company_logo=_image(tmp_path, "company-logo.png"),
        video_path=_video(tmp_path, "weekly.mp4"),
    ))

    photo = get_bindings(photo_slide)
    video = get_bindings(video_slide)

    assert set(photo) == {"title", "photo", "name", "business_type", "company", "next_presenter"}
    assert "video_path" not in photo
    assert set(video) == {"photo", "company_logo", "name", "business_type", "next_presenter", "video_path"}
    assert "member_intro_media" not in video
    _assert_direct_slide_shapes(photo_slide, photo)
    _assert_direct_slide_shapes(video_slide, video)


def test_weekly_member_intro_registers_derived_media_not_fallback_video(tmp_path, monkeypatch):
    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(Path(tmp_path) / "intro-cache"))
    prs = Presentation(THEME_PATH)
    slide = build_weekly_presentation_slide(prs, _member_card_data(
        tmp_path,
        productServiceVideo=_video(tmp_path, "member-intro.mp4"),
        video_path=_video(tmp_path, "fallback.mp4"),
    ))

    bindings = get_bindings(slide)

    assert "member_intro_media" in bindings
    assert "video_path" not in bindings
    assert len(bindings["member_intro_media"]) >= 1
    _assert_direct_slide_shapes(slide, bindings)


def test_referrals_video_and_member_intro_bind_the_exact_media_source_branch(tmp_path, monkeypatch):
    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(Path(tmp_path) / "intro-cache"))
    prs = Presentation(THEME_PATH)
    direct = build_referrals_testimonials_slide(prs, _member_card_data(
        tmp_path,
        referrals="9",
        one_to_ones="8",
        ceus="7",
        video_path=_video(tmp_path, "referrals-direct.mp4"),
    ))
    derived = build_referrals_testimonials_slide(prs, _member_card_data(
        tmp_path,
        referrals="9",
        one_to_ones="8",
        ceus="7",
        productServiceVideo=_video(tmp_path, "referrals-intro.mp4"),
        video_path=_video(tmp_path, "referrals-fallback.mp4"),
    ))

    direct_bindings = get_bindings(direct)
    derived_bindings = get_bindings(derived)

    assert "video_path" in direct_bindings
    assert "member_intro_media" not in direct_bindings
    assert "member_intro_media" in derived_bindings
    assert "video_path" not in derived_bindings
    _assert_direct_slide_shapes(direct, direct_bindings)
    _assert_direct_slide_shapes(derived, derived_bindings)


def test_referrals_register_photo_mode_fields_and_keep_fff_media_timer_suppressed(tmp_path):
    prs = Presentation(THEME_PATH)
    normal = build_referrals_testimonials_slide(prs, _member_card_data(
        tmp_path,
        title="Marker Referrals",
        referrals="9",
        one_to_ones="8",
        ceus="7",
    ))
    fff = build_referrals_testimonials_slide(prs, _member_card_data(
        tmp_path,
        __unit="fff",
        video_path=_video(tmp_path, "fff.mp4"),
        show_timer=True,
        referrals="9",
        one_to_ones="8",
        ceus="7",
    ))

    normal_bindings = get_bindings(normal)
    fff_bindings = get_bindings(fff)

    assert set(normal_bindings) == {"title", "photo", "name", "business_type", "company", "next_presenter", "referrals", "one_to_ones", "ceus"}
    assert set(fff_bindings) == {"title", "photo", "name", "next_presenter"}
    assert not {"video_path", "member_intro_media", "timer", "business_type", "company", "referrals", "one_to_ones", "ceus"} & set(fff_bindings)
    _assert_direct_slide_shapes(normal, normal_bindings)
    _assert_direct_slide_shapes(fff, fff_bindings)


def test_referrals_timer_group_captures_exact_new_timer_shapes_without_rebuilding_text(tmp_path, monkeypatch):
    def source_timer_badge(slide, *_args, **_kwargs):
        return slide.shapes.add_shape(9, 0, 0, 1000, 1000)

    monkeypatch.setattr(templates_weekly, "_add_countdown_badge", source_timer_badge)
    prs = Presentation(THEME_PATH)
    slide = build_referrals_testimonials_slide(prs, _member_card_data(
        tmp_path,
        referrals="3",
        one_to_ones="2",
        ceus="1",
        show_timer=True,
    ))

    bindings = get_bindings(slide)

    assert "timer" in bindings
    assert len(bindings["timer"]) == 1
    _assert_direct_slide_shapes(slide, bindings)
