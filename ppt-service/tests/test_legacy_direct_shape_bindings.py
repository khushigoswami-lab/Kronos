"""Creation-time direct-family bindings leave legacy drawing/package bytes intact."""
import io
from pathlib import Path
import subprocess
import sys
import types
import zipfile

from pptx import Presentation
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from linked_bindings import get_bindings
from test_linked_layout import media
from templates_content import build_video_slide
from templates_misc import build_title_only_slide, build_image_slide
from theme import THEME_PATH


@pytest.mark.parametrize("full_bleed", [False, True])
@pytest.mark.parametrize("has_video", [False, True])
def test_video_source_marks_exact_title_and_black_frame_movie_objects(media, full_bleed, has_video):
    _, video = media
    prs = Presentation(THEME_PATH)
    slide = build_video_slide(prs, {"title": "Synthetic", "full_bleed": full_bleed,
                                  "video_path": str(video) if has_video else ""})
    groups = get_bindings(slide)
    assert set(groups) == ({"video_path"} if full_bleed else {"title", "video_path"})
    assert len(groups["video_path"]) == (2 if has_video else 1)
    assert str(groups["video_path"][0].fill.fore_color.rgb) == "000000"
    if has_video:
        assert groups["video_path"][1]._element.xpath(".//a:videoFile")
        assert slide._element.xpath('.//p:cond[@delay="0"]')
    if not full_bleed:
        assert groups["title"][0].text == "Synthetic"
    assert {id(s._element) for group in groups.values() for s in group} == {
        id(s._element) for s in slide.shapes}


def test_title_only_existing_source_bindings_remain_distinct():
    prs = Presentation(THEME_PATH)
    slide = build_title_only_slide(prs, {"title": "Synthetic title", "subtitle": "Synthetic subtitle"})
    groups = get_bindings(slide)
    assert set(groups) == {"title", "subtitle"}
    assert groups["title"][0].text == "Synthetic title"
    assert groups["subtitle"][0].text == "Synthetic subtitle"
    assert groups["title"][0]._element is not groups["subtitle"][0]._element


def _baseline(filename):
    service = Path(__file__).resolve().parents[1]
    code = subprocess.check_output(["git", "show",
        "1cb10e2edda38d9016beb4df82618ce8bc78cd77:ppt-service/" + filename], cwd=service.parent)
    module = types.ModuleType("frozen_" + filename[:-3])
    exec(compile(code, filename, "exec"), module.__dict__)
    return module


@pytest.mark.parametrize("kind", ["empty_video", "real_video", "full_bleed_video", "image", "title_only"])
def test_legacy_direct_every_package_part_is_identical_to_frozen_source(media, kind):
    image, video = media
    if kind == "image":
        old = _baseline("templates_misc.py").build_image_slide
        current = build_image_slide
        data = {"image": str(image), "title": "Synthetic"}
    elif kind == "title_only":
        old = _baseline("templates_misc.py").build_title_only_slide
        current = build_title_only_slide
        data = {"title": "Synthetic", "subtitle": "Synthetic subtitle"}
    else:
        old = _baseline("templates_content.py").build_video_slide
        current = build_video_slide
        data = {"title": "Synthetic", "video_path": "" if kind == "empty_video" else str(video),
                "full_bleed": kind == "full_bleed_video"}
    packages = []
    for builder in (old, current):
        prs = Presentation(THEME_PATH); builder(prs, data)
        stream = io.BytesIO(); prs.save(stream); stream.seek(0)
        with zipfile.ZipFile(stream) as archive:
            packages.append({name: archive.read(name) for name in archive.namelist()})
    assert packages[0] == packages[1]
    if kind in ("real_video", "full_bleed_video"):
        assert video.read_bytes() in packages[1].values()
    elif kind == "image":
        assert image.read_bytes() in packages[1].values()
