"""Explicit master-document fidelity options and unsupported-template gate."""
import io
import zipfile
from pathlib import Path
import subprocess
import sys

import imageio_ffmpeg
from pptx.util import Inches
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_linked_layout import bbox, doc, media, render, slot, text_shape


def test_selected_unsupported_template_cannot_silently_export_legacy():
    with pytest.raises(ValueError, match="unsupported.*template"):
        render("blank", {}, doc("blank"))


def test_slot_text_frame_preserves_native_padding_and_wrap():
    layout = doc("title_only")
    layout["slots"][0]["textFrame"] = {"unit": "in", "marginLeft": .1, "marginTop": .05,
        "marginRight": .1, "marginBottom": .05, "wordWrap": False}
    _, prs = render("title_only", {"title": "Synthetic"}, layout)
    tf = text_shape(prs, "Synthetic").text_frame
    assert [tf.margin_left, tf.margin_top, tf.margin_right, tf.margin_bottom] == [Inches(.1), Inches(.05), Inches(.1), Inches(.05)]
    assert tf.word_wrap is False


@pytest.mark.parametrize("media_fit", ["stretch", "fill"])
def test_portrait_video_stretch_or_fill_is_contained_without_distortion(tmp_path, media_fit):
    """Videos never honour layout stretch/fill: the real anthem is portrait."""
    video = tmp_path / "national-anthem.mp4"
    subprocess.run([
        imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-f", "lavfi",
        "-i", "color=c=red:s=1024x1450:r=10", "-t", "0.2", "-pix_fmt",
        "yuv420p", "-y", str(video),
    ], check=True, capture_output=True, timeout=30)
    layout = doc("video")
    layout["slots"].append(slot("video_path", "photo_grid", {"x": 2, "y": 1.35, "w": 9.333, "h": 5},
        mediaFit=media_fit, mediaType="video", autoPlay=False))
    raw, prs = render("video", {"video_path": str(video)}, layout)
    movies = [s for s in prs.slides[0].shapes if s._element.xpath(".//a:videoFile")]
    assert len(movies) == 1
    movie = movies[0]
    assert (float(movie.width) / float(movie.height)) == pytest.approx(1024 / 1450, rel=.01)
    assert bbox(movie)[1] == pytest.approx(1.35)
    assert bbox(movie)[3] == pytest.approx(5)
    assert not prs.slides[0]._element.xpath('.//p:cond[@delay="0"]')
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        assert video.read_bytes() in [z.read(n) for n in z.namelist() if n.startswith("ppt/media/")]


def test_image_stretch_is_exact_bbox_without_crop(media):
    image, _ = media
    layout = doc("image_slide")
    layout["slots"].append(slot("image_path", "photo_grid", {"x": 2, "y": 2, "w": 3, "h": 3},
        mediaFit="stretch", mediaType="image"))
    _, prs = render("image_slide", {"image": str(image)}, layout)
    picture = next(s for s in prs.slides[0].shapes if s.shape_type == 13)
    assert bbox(picture) == (2, 2, 3, 3)
    assert picture.crop_left == picture.crop_right == picture.crop_top == picture.crop_bottom == 0


def test_solid_empty_state_has_exact_geometry_color_and_no_extra_label():
    layout = doc("video")
    layout["slots"].append(slot("video_path", "photo_grid", {"x": 2, "y": 1.35, "w": 9.333, "h": 5},
        mediaFit="stretch", mediaType="video", emptyState={"type": "solid", "color": "#000000"}))
    _, prs = render("video", {"title": "Synthetic"}, layout)
    shapes = list(prs.slides[0].shapes)
    assert len(shapes) == 3  # static band, dynamic title, solid empty video region
    assert bbox(shapes[-1]) == (2, 1.35, 9.333, 5)
    assert str(shapes[-1].fill.fore_color.rgb) == "000000"
    assert not shapes[-1].text


def test_explicit_media_type_video_on_image_slot_uses_actual_movie(media):
    _, video = media
    layout = doc("image_slide")
    layout["slots"].append(slot("image_path", "photo_grid", {"x": 2, "y": 2, "w": 4, "h": 2},
        mediaType="video", autoPlay=False))
    _, prs = render("image_slide", {"image": str(video)}, layout)
    assert len(prs.slides[0]._element.xpath(".//a:videoFile")) == 1


def test_canonical_image_name_controls_geometry_and_conflicting_legacy_alias_rejects(media):
    image, _ = media
    layout = doc("image_slide")
    layout["slots"].append(slot("image", "photo_grid", {"x": 3, "y": 2, "w": 4, "h": 2}))
    _, prs = render("image_slide", {"image": str(image)}, layout)
    picture = next(s for s in prs.slides[0].shapes if s.shape_type == 13)
    assert bbox(picture) == (3, 2, 4, 2)
    layout["slots"].append(slot("image_path", "photo_grid", {"x": 1, "y": 1, "w": 4, "h": 2}))
    with pytest.raises(ValueError, match="conflicting"):
        render("image_slide", {"image": str(image)}, layout)
