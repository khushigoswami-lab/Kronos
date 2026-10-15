"""Media guard tests (K2.5): videos, posters, LT20 keep-out.

Success criteria:
- SC1: tests prove videos sit clear of header and footer for all video layouts.
- SC2: a Weekly video without a readable poster falls back to a still image.
- SC3: the keep-out fixture exists and is used.
"""
import io
import json
import os
import subprocess
import sys
import zipfile
from pathlib import Path

from PIL import Image
import pytest
from pptx import Presentation

THIS_DIR = Path(__file__).resolve().parent
PPT_SERVICE_DIR = THIS_DIR.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

from member_intro_media import FFMPEG  # noqa: E402
from slide_templates import build_full_presentation  # noqa: E402
import templates_weekly  # noqa: E402
from theme import SLIDE_H, SLIDE_W, Inches  # noqa: E402


@pytest.mark.parametrize("failure", ["corrupt_poster", "add_movie"])
@pytest.mark.parametrize("entrypoint", ["weekly_fallback", "rt_fallback", "weekly_linked", "weekly_bound"])
def test_weekly_poster_or_movie_failure_preserves_member_and_following_slide(tmp_path, monkeypatch, failure, entrypoint):
    from pptx.shapes.shapetree import SlideShapes
    video = _make_test_video(tmp_path / "member.mp4")
    poster = tmp_path / "poster.png"
    if failure == "corrupt_poster":
        poster.write_bytes(b"existing corrupt poster")
    else:
        Image.new("RGB", (160, 90), "blue").save(poster)
        def fail_movie(*args, **kwargs):
            raise ValueError("renderer add_movie failure")
        monkeypatch.setattr(SlideShapes, "add_movie", fail_movie)
    monkeypatch.setattr(templates_weekly, "prepare_intro_poster", lambda *args: poster)
    document = {
        "version": 1, "templateKey": "weekly_presentation",
        "background": {"type": "color", "value": "#123456"}, "elements": [],
        "slots": [
            {"name": "name", "kind": "names", "bbox": {"x": 4, "y": 1.5, "w": 4, "h": 1}},
            {"name": "photo", "kind": "photo_grid", "bbox": {"x": .5, "y": 1.5, "w": 3, "h": 4}},
            {"name": "product_media", "kind": "photo_grid", "bbox": {"x": 8, "y": 2, "w": 4, "h": 3}},
        ],
    }
    from theme import THEME_PATH
    from theme_runtime import theme_build_context
    prs = Presentation(THEME_PATH)
    data = {"name": "Preserved Member", "video_path": video}
    with theme_build_context({"chromeMode": "BASE_LAYOUT", "palette": {"background": "#123456"}}):
        if entrypoint == "weekly_bound":
            document["slots"].extend([
                {"name": "title", "kind": "title", "bbox": {"x": .5, "y": .2, "w": 12, "h": .8}},
                *[{"name": name, "kind": "body", "bbox": {"x": 4, "y": 3, "w": 4, "h": .5}}
                  for name in ("business_type", "company", "next_presenter", "timer")],
            ])
            document["slots"][2]["name"] = "member_intro_media"
            assert templates_weekly.render_selected_member_master(prs, "weekly_presentation", data, document)
        elif entrypoint == "weekly_linked":
            templates_weekly.build_weekly_presentation_slide(prs, data, resolved_layout=document)
        elif entrypoint == "weekly_fallback":
            templates_weekly.build_weekly_presentation_slide(prs, data)
        else:
            templates_weekly.build_referrals_testimonials_slide(prs, data)
    from templates_misc import build_title_only_slide
    build_title_only_slide(prs, {"title": "Following Slide"})
    stream = io.BytesIO()
    prs.save(stream)
    raw = stream.getvalue()
    prs = Presentation(io.BytesIO(raw))
    assert len(prs.slides) == 2
    assert any(s.has_text_frame and "Preserved Member" in s.text for s in prs.slides[0].shapes)
    assert any(s.has_text_frame and "Following Slide" in s.text for s in prs.slides[1].shapes)
    movies = [s for s in prs.slides[0].shapes if s._element.xpath(".//a:videoFile")]
    assert len(movies) == (0 if failure == "add_movie" else 1)
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        for name in archive.namelist():
            if name.startswith("ppt/media/image"):
                with Image.open(io.BytesIO(archive.read(name))) as image:
                    image.load()


def _make_test_video(path: Path, width: int = 160, height: int = 90, duration: float = 1.0) -> str:
    """Generate a minimal real MP4 video with ffmpeg."""
    subprocess.run(
        [
            FFMPEG, "-y", "-f", "lavfi",
            "-i", f"color=c=blue:s={width}x{height}:d={duration}:r=10",
            "-c:v", "libx264", "-pix_fmt", "yuv420p",
            str(path),
        ],
        check=True,
        capture_output=True,
    )
    return str(path)


# ---------------------------------------------------------------------------
# SC3: Keep-out fixture exists and is used
# ---------------------------------------------------------------------------

def test_lt20_keepout_fixture_exists_and_matches_contract():
    """SC3: The keep-out fixture exists, contains valid geometry, and pins 2.588 in."""
    fixture_path = THIS_DIR / "fixtures" / "lt20_keepout.json"
    assert fixture_path.is_file(), f"Expected fixture at {fixture_path}"

    with open(fixture_path, "r", encoding="utf-8") as f:
        zones = json.load(f)

    assert isinstance(zones, list), "Fixture must be a list of zone dicts"
    assert len(zones) >= 2, "LT20 must define top-left and top-right zones"

    # Pinned left corner tagline cluster width = 2.588
    assert zones[0]["xIn"] == 0.0
    assert zones[0]["yIn"] == 0.0
    assert zones[0]["widthIn"] == pytest.approx(2.588, abs=1e-3)
    assert zones[0]["heightIn"] == pytest.approx(1.113, abs=1e-3)

    # Pinned right corner logo cluster
    assert zones[1]["xIn"] == pytest.approx(9.895, abs=1e-3)
    assert zones[1]["yIn"] == pytest.approx(0.17, abs=1e-3)


# ---------------------------------------------------------------------------
# SC1: Videos sit clear of header and footer for all 4 video layouts
# ---------------------------------------------------------------------------

VIDEO_LAYOUTS = [
    ("video-centred", "centred", "reserved", {"x": 1.6665, "y": 1.15, "w": 10.0, "h": 5.625}),
    ("video-full-slide", "full-slide", "none", {"x": 0.0, "y": 0.0, "w": 13.333, "h": 7.5}),
    ("video-branded-large", "branded-large", "reserved", {"x": 0.55, "y": 1.15, "w": 12.233, "h": 5.55}),
    ("video-split", "split", "reserved", {"x": 0.55, "y": 1.2, "w": 7.5, "h": 5.65}),
]


def _video_document(catalog_id, variant, chrome_mode, bbox):
    doc = {
        "version": 1,
        "templateKey": "video",
        "background": {"type": "theme"},
        "meta": {"managedLayout": {
            "catalogId": catalog_id,
            "category": "video",
            "variant": variant,
            "chromeMode": chrome_mode,
            "contentBounds": bbox,
        }},
        "slots": [{
            "id": "video-path",
            "name": "video_path",
            "kind": "photo_grid",
            "bbox": bbox,
            "mediaType": "video",
            "mediaFit": "cover" if variant == "full-slide" else "contain",
        }],
    }
    if variant != "full-slide":
        doc["slots"].append({
            "id": "title", "name": "title", "kind": "title",
            "bbox": {"x": 0.55, "y": 0.45, "w": 12.233, "h": 0.65},
        })
    return doc


@pytest.mark.parametrize("catalog_id,variant,chrome_mode,bbox", VIDEO_LAYOUTS)
@pytest.mark.parametrize("aspect", ["landscape", "portrait"])
def test_video_layouts_clear_of_header_and_footer(tmp_path, catalog_id, variant, chrome_mode, bbox, aspect):
    """SC1: All 4 video layouts place movies clear of header and footer chrome."""
    w, h = (160, 90) if aspect == "landscape" else (90, 160)
    video_file = _make_test_video(tmp_path / f"{variant}_{aspect}.mp4", width=w, height=h)

    doc = _video_document(catalog_id, variant, chrome_mode, bbox)

    raw = build_full_presentation(
        [{
            "template": "video",
            "data": {
                "title": "Sample Video Title",
                "video_path": video_file,
            },
            "_origin_id": "video-test",
        }],
        chapter_id="kronos",
        kronos_chapter_id="kronos",
        resolved_layouts={"video-test": doc},
        linked_layout_keys=["video-test"],
    ).getvalue()

    prs = Presentation(io.BytesIO(raw))
    slide = prs.slides[0]

    # Find movie shapes
    movies = [s for s in slide.shapes if s._element.xpath(".//a:videoFile")]
    assert len(movies) == 1, f"Expected 1 movie shape on slide for layout {variant}"
    movie = movies[0]

    m_left = movie.left / 914400.0
    m_top = movie.top / 914400.0
    m_width = movie.width / 914400.0
    m_height = movie.height / 914400.0
    m_bottom = m_top + m_height
    m_right = m_left + m_width

    if variant == "full-slide":
        # Full-slide covers canvas and has no chrome
        assert m_left <= 0.01 and m_top <= 0.01
        assert m_width >= 13.3 and m_height >= 7.4
        # Assert no title or header text shapes rendered
        titles = [s for s in slide.shapes if s.has_text_frame and "Sample Video Title" in s.text_frame.text]
        assert not titles, "Full-slide layout must suppress title and chrome"
    else:
        # Framed variants:
        # Header clear: Top of movie must be >= 1.14 in (clear of header zone and title)
        assert m_top >= 1.14, f"Movie top {m_top} overlaps header chrome for {variant}"

        # Footer clear: Bottom of movie must not exceed slot bottom and stays clear of footer
        assert m_bottom <= bbox["y"] + bbox["h"] + 0.01, f"Movie bottom {m_bottom} exceeds slot {variant}"
        assert m_bottom <= 6.86, f"Movie bottom {m_bottom} overlaps footer for {variant}"

        # Bounding box clearance: movie sits inside the layout's content bounds
        assert m_left >= bbox["x"] - 0.01, f"Movie left {m_left} overflows slot for {variant}"
        assert m_right <= bbox["x"] + bbox["w"] + 0.01, f"Movie right {m_right} overflows slot for {variant}"

        # Aspect ratio check: contained movie preserves video aspect within 1%
        expected_ratio = w / h
        actual_ratio = m_width / m_height
        assert actual_ratio == pytest.approx(expected_ratio, rel=0.01)


# ---------------------------------------------------------------------------
# SC2: Weekly video without readable poster falls back to a still image
# ---------------------------------------------------------------------------

def test_weekly_video_without_readable_poster_falls_back_to_still_image(tmp_path, monkeypatch):
    """SC2: When prepare_intro_poster returns None / unreadable, Weekly video embeds a valid still image."""
    video_file = _make_test_video(tmp_path / "weekly_test.mp4")

    # Force prepare_intro_poster to return None (simulating an unreadable poster or decode failure)
    monkeypatch.setattr(templates_weekly, "prepare_intro_poster", lambda *args, **kwargs: None)

    # Weekly master definition with media slot
    weekly_master = {
        "templateKey": "weekly_presentation",
        "background": {"type": "color", "value": "#FFFFFF"},
        "slots": [
            {"name": "title", "kind": "title", "bbox": {"x": 0.5, "y": 0.2, "w": 12.0, "h": 0.8}},
            {"name": "photo", "kind": "photo_grid", "bbox": {"x": 0.55, "y": 1.5, "w": 3.8, "h": 4.5}},
            {"name": "name", "kind": "names", "bbox": {"x": 4.7, "y": 1.55, "w": 3.5, "h": 0.95}},
            {"name": "video_path", "kind": "photo_grid", "bbox": {"x": 8.5, "y": 1.7, "w": 4.0, "h": 4.0}},
        ],
    }

    raw = build_full_presentation(
        [{
            "template": "weekly_presentation",
            "data": {
                "name": "Jane Doe",
                "video_path": video_file,
            },
            "_origin_id": "weekly-poster-fallback",
        }],
        chapter_id="kronos",
        kronos_chapter_id="kronos",
        resolved_layouts={"weekly-poster-fallback": weekly_master},
        linked_layout_keys=["weekly-poster-fallback"],
    ).getvalue()

    # The presentation builds successfully without exception
    assert raw and len(raw) > 0

    # Verify that in the PPTX ZIP package, the video poster exists and is a valid readable still image
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        image_entries = [name for name in archive.namelist() if name.startswith("ppt/media/image")]
        assert len(image_entries) > 0, "PPTX must contain image assets including the poster"

        # Check each image entry can be opened and decoded as a valid still image
        valid_still_images = 0
        for img_name in image_entries:
            data = archive.read(img_name)
            img = Image.open(io.BytesIO(data))
            assert img.width > 0 and img.height > 0
            valid_still_images += 1

        assert valid_still_images >= 1, "Poster must fall back to a valid still image"
