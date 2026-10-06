"""Compatibility rendering for legacy saved weekly media elements."""

import io
import sys
import zipfile
from pathlib import Path

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.util import Inches

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from master_layout import render_elements


BBOX = {"x": 8.7963, "y": 3.0471, "w": 4.0, "h": 3.0}


def _new_slide():
    prs = Presentation()
    return prs, prs.slides.add_slide(prs.slide_layouts[6])


def test_legacy_mp4_saved_as_image_embeds_autoplay_movie_at_saved_bbox(tmp_path):
    video = tmp_path / "legacy-static-image.MP4"
    video.write_bytes(b"\x00\x00\x00\x14ftypisom\x00\x00\x00\x00isom")
    prs, slide = _new_slide()

    render_elements(
        slide,
        [{"id": "asset-40a9", "type": "image", "bbox": BBOX, "assetId": "asset"}],
        {"asset": str(video)},
    )

    movies = [shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA]
    assert len(movies) == 1
    assert (movies[0].left, movies[0].top, movies[0].width, movies[0].height) == tuple(
        Inches(BBOX[key]) for key in ("x", "y", "w", "h")
    )
    delay = slide._element.xpath(".//p:video/p:cMediaNode/p:cTn/p:stCondLst/p:cond")[0].get("delay")
    assert delay == "0"
    output = io.BytesIO()
    prs.save(output)
    with zipfile.ZipFile(output) as deck:
        assert video.read_bytes() in [deck.read(name) for name in deck.namelist() if name.endswith(".MP4")]


def test_corrupt_image_renders_placeholder_and_keeps_following_content(tmp_path, caplog):
    image = tmp_path / "corrupt.jpg"
    image.write_bytes(b"not an image")
    prs, slide = _new_slide()

    render_elements(
        slide,
        [
            {"id": "corrupt", "type": "image", "bbox": BBOX, "assetId": "asset"},
            {"id": "following", "type": "text", "bbox": BBOX, "text": "Healthy content"},
        ],
        {"asset": str(image)},
    )

    assert any(shape.has_text_frame and "Image not found" in shape.text for shape in slide.shapes)
    assert any(shape.has_text_frame and shape.text == "Healthy content" for shape in slide.shapes)
    assert "could not render image asset" in caplog.text
    prs.save(io.BytesIO())
