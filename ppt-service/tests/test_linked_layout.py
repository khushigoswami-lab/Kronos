"""Selected layouts change actual PPTX geometry; implicit defaults stay legacy."""
import copy
import hashlib
import inspect
import io
from pathlib import Path
import subprocess
import sys
import zipfile

import imageio_ffmpeg
from PIL import Image
from pptx import Presentation
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from slide_templates import build_full_presentation


def slot(name, kind, bbox, size=23, **extra):
    return {"id": name, "name": name, "kind": kind, "bbox": bbox,
            "defaultFont": {"family": "Arial", "size": size, "weight": 700,
                            "color": "#123456"}, "align": "left", **extra}


def doc(template):
    return {"version": 1, "templateKey": template,
            "background": {"type": "solid", "color": "#EEEEEE"},
            "slots": [slot("title", "title", {"x": 1, "y": .4, "w": 6, "h": .7})],
            "elements": [{"id": "static-band", "type": "rect",
                          "bbox": {"x": 0, "y": 0, "w": 13.333, "h": 7.5},
                          "fill": {"type": "solid", "color": "#EEEEEE"}}]}


def render(template, data, layout, selected=True, keys=None, lookup=None):
    kwargs = {"resolved_layouts": {"origin": layout}, "asset_lookup": lookup or {}}
    # RED runs through the existing builder instead of failing only on a new keyword.
    if "linked_layout_keys" in inspect.signature(build_full_presentation).parameters:
        kwargs["linked_layout_keys"] = (["origin"] if selected else []) if keys is None else keys
    result = build_full_presentation(
        [{"template": template, "data": copy.deepcopy(data), "_origin_id": "origin"}], **kwargs)
    return result.getvalue(), Presentation(io.BytesIO(result.getvalue()))


def bbox(shape):
    return tuple(round(float(v) / 914400, 5) for v in
                 [shape.left, shape.top, shape.width, shape.height])


def text_shape(prs, text):
    return next(s for s in prs.slides[0].shapes if s.has_text_frame and s.text == text)


@pytest.fixture
def media(tmp_path):
    image = tmp_path / "synthetic.png"
    Image.new("RGB", (160, 80), "blue").save(image)
    video = tmp_path / "synthetic.mp4"
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-f", "lavfi",
                    "-i", "color=c=red:s=160x80:r=10", "-t", "0.4", "-pix_fmt",
                    "yuv420p", "-y", str(video)], check=True, capture_output=True, timeout=20)
    return image, video


@pytest.mark.parametrize("template", ["video", "title_only", "image_slide"])
def test_selected_title_geometry_font_and_chrome_order(template):
    layout = doc(template)
    _, prs = render(template, {"title": "Synthetic title"}, layout)
    title = text_shape(prs, "Synthetic title")
    assert bbox(title) == (1, .4, 6, .7)
    assert title.text_frame.paragraphs[0].font.size.pt == 23
    assert title.text_frame.paragraphs[0].font.name == "Arial"
    assert str(title.text_frame.paragraphs[0].font.color.rgb) == "123456"
    assert prs.slides[0].shapes.index(title) > 0
    changed = copy.deepcopy(layout)
    changed["slots"][0]["bbox"]["x"] = 3
    _, second = render(template, {"title": "Synthetic title"}, changed)
    assert bbox(text_shape(second, "Synthetic title"))[0] == 3


def test_no_selected_signal_keeps_existing_geometry():
    layout = doc("video")
    _, prs = render("video", {"title": "Synthetic title"}, layout, selected=False)
    assert bbox(text_shape(prs, "Synthetic title")) == (.5, .15, 12.333, .9)


def test_linked_image_contains_or_crops_without_modifying_source(media):
    image, _ = media
    layout = doc("image_slide")
    layout["slots"].append(slot("image_path", "photo_grid", {"x": 2, "y": 2, "w": 4, "h": 4}, mediaFit="contain"))
    raw, prs = render("image_slide", {"title": "Synthetic", "image": str(image)}, layout)
    picture = next(s for s in prs.slides[0].shapes if s.shape_type == 13)
    assert bbox(picture) == (2, 3, 4, 2)
    assert hashlib.sha256(picture.image.blob).digest() == hashlib.sha256(image.read_bytes()).digest()
    layout["slots"][1]["mediaFit"] = "cover"
    _, prs = render("image_slide", {"image": str(image)}, layout)
    picture = next(s for s in prs.slides[0].shapes if s.shape_type == 13)
    assert bbox(picture) == (2, 2, 4, 4)
    assert picture.crop_left == pytest.approx(.25)
    assert picture.crop_right == pytest.approx(.25)


def test_linked_video_uses_a_real_aspect_matched_poster_and_autoplay(media):
    _, video = media
    layout = doc("video")
    layout["slots"].append(slot("video_path", "photo_grid", {"x": 2, "y": 2, "w": 4, "h": 2}, mediaFit="contain"))
    layout["elements"].append({"id": "video-frame", "type": "media", "assetId": "video.mp4",
                               "bbox": {"x": 2, "y": 1.3, "w": 9.333, "h": 5.25}})
    raw, prs = render("video", {"title": "Synthetic", "video_path": str(video)}, layout)
    slide = prs.slides[0]
    movies = [s for s in slide.shapes if s._element.xpath(".//a:videoFile")]
    assert len(movies) == 1
    assert bbox(movies[0]) == (2, 2, 4, 2)
    assert not any(s.has_text_frame and "not found" in s.text for s in slide.shapes)
    assert slide.shapes[-1] == movies[0]
    assert slide._element.xpath('.//p:cond[@delay="0"]')
    from pptx.oxml.ns import qn
    poster_rid = movies[0]._element.xpath(".//a:blip")[0].get(qn("r:embed"))
    poster_bytes = slide.part.related_part(poster_rid).blob
    with Image.open(io.BytesIO(poster_bytes)) as poster:
        poster = poster.convert("RGB")
        assert poster.width / poster.height == pytest.approx(4 / 2, rel=.01)
        assert poster.getpixel((poster.width // 2, poster.height // 2))[0] > 100
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        blobs = [z.read(n) for n in z.namelist() if n.startswith("ppt/media/")]
        assert video.read_bytes() in blobs


def test_missing_video_honest_fallback_in_saved_region():
    layout = doc("video")
    layout["slots"].append(slot("video_path", "photo_grid", {"x": 2, "y": 2, "w": 4, "h": 2}))
    _, prs = render("video", {"title": "Synthetic"}, layout)
    assert any(s.has_text_frame and s.text == "Video unavailable" for s in prs.slides[0].shapes)
    assert any(bbox(s) == (2, 2, 4, 2) for s in prs.slides[0].shapes)
    assert not prs.slides[0]._element.xpath(".//a:videoFile")


def test_foreign_origin_signal_does_not_select_layout():
    _, prs = render("video", {"title": "Synthetic"}, doc("video"), keys=["other-origin"])
    assert bbox(text_shape(prs, "Synthetic")) == (.5, .15, 12.333, .9)


def test_runtime_template_mismatch_fails_before_rendering():
    with pytest.raises(ValueError, match="template"):
        render("video", {"title": "Synthetic"}, doc("image_slide"))


def test_incompatible_external_presentation_layout_keeps_builtin_slide(caplog):
    _, prs = render("external_pptx", {"title": "Presentation"}, doc("title_only"))

    assert len(prs.slides) == 1
    assert text_shape(prs, "Presentation")
    assert "keeping the builder's own output" in caplog.text


def test_explicit_selection_without_document_is_not_silent_legacy():
    with pytest.raises(ValueError, match="document"):
        render("video", {"title": "Synthetic"}, None)


def test_video_cover_changes_playback_aspect_without_changing_duration(media, tmp_path):
    _, video = media
    layout = doc("video")
    layout["slots"].append(slot("video_path", "photo_grid", {"x": 2, "y": 2, "w": 3, "h": 3}, mediaFit="cover"))
    raw, prs = render("video", {"video_path": str(video)}, layout)
    movies = [s for s in prs.slides[0].shapes if s._element.xpath(".//a:videoFile")]
    assert len(movies) == 1
    assert bbox(movies[0]) == (2, 2, 3, 3)
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        name = next(n for n in z.namelist() if n.startswith("ppt/media/") and n.endswith(".mp4"))
        output = tmp_path / "embedded.mp4"
        output.write_bytes(z.read(name))
    reader = imageio_ffmpeg.read_frames(str(output))
    try:
        metadata = next(reader)
    finally:
        reader.close()
    assert metadata["size"][0] == metadata["size"][1]
    assert metadata["duration"] == pytest.approx(.4, abs=.11)
    assert video.read_bytes() != output.read_bytes()


def test_named_image_asset_lookup_and_other_static_image_preserved(media):
    image, _ = media
    layout = doc("image_slide")
    layout["slots"].append(slot("image_path", "photo_grid", {"x": 2, "y": 2, "w": 4, "h": 2}))
    layout["elements"].append({"id": "retained-image", "type": "image", "assetId": "static-id",
                               "bbox": {"x": .2, "y": .2, "w": .5, "h": .5}})
    _, prs = render("image_slide", {"image": "dynamic-id"}, layout,
                    lookup={"dynamic-id": str(image), "static-id": str(image)})
    pictures = [s for s in prs.slides[0].shapes if s.shape_type == 13]
    assert [bbox(s) for s in pictures] == [(.2, .2, .5, .5), (2, 2, 4, 2)]


def test_missing_image_uses_saved_media_region():
    layout = doc("image_slide")
    layout["slots"].append(slot("image_path", "photo_grid", {"x": 2, "y": 2, "w": 4, "h": 2}))
    _, prs = render("image_slide", {"image": "/nonexistent/synthetic.png"}, layout)
    assert bbox(text_shape(prs, "Image unavailable")) == (2, 2, 4, 2)


def test_unselected_no_document_matches_legacy_reference_output():
    configs = [{"template": "video", "data": {"title": "Synthetic"}, "_origin_id": "origin"}]
    legacy = build_full_presentation(copy.deepcopy(configs), chapter_id="reference", kronos_chapter_id="reference")
    selected_contract = build_full_presentation(copy.deepcopy(configs), chapter_id="reference",
        kronos_chapter_id="reference", resolved_layouts={}, linked_layout_keys=[])
    with zipfile.ZipFile(legacy) as first, zipfile.ZipFile(selected_contract) as second:
        assert first.namelist() == second.namelist()
        assert all(first.read(name) == second.read(name) for name in first.namelist())
