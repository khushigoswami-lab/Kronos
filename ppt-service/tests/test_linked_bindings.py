"""Source-defined shape bindings never infer identity from text or XML labels."""
import copy
from pathlib import Path
import sys

from pptx import Presentation
from pptx.util import Inches, Pt
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def api():
    import linked_bindings
    return linked_bindings


def slide():
    prs = Presentation()
    return prs, prs.slides.add_slide(prs.slide_layouts[6])


def text(s, x=1, y=1, w=2, h=1):
    return s.shapes.add_textbox(*[Inches(n) for n in (x, y, w, h)])


def test_registration_preserves_shapes_and_serialized_xml():
    _, s = slide()
    first, second = text(s), text(s, y=3)
    before = s._element.xml
    sequence = [first, second]
    assert api().register_shapes(s, "names", sequence) is sequence
    assert api().bound_shapes(s, "names") == (first, second)
    assert api().get_bindings(s) == {"names": (first, second)}
    assert api().bound_shapes(s, "absent") == ()
    assert s._element.xml == before


def test_registration_rejects_cross_slide_and_duplicate_atomically():
    prs, s = slide()
    other = prs.slides.add_slide(prs.slide_layouts[6])
    first, foreign = text(s), text(other)
    with pytest.raises(ValueError, match="slide"):
        api().register_shapes(s, "names", [first, foreign])
    assert api().get_bindings(s) == {}
    assert api().register_shape(s, "name", first) is first
    with pytest.raises(ValueError, match="registered"):
        api().register_shape(s, "body", first)
    assert api().get_bindings(s) == {"name": (first,)}


def test_bind_new_shapes_returns_exact_new_objects_empty_is_noop():
    _, s = slide()
    text(s)
    start = len(s.shapes)
    a, b = text(s, y=2), text(s, y=3)
    assert api().bind_new_shapes(s, "body", start) == (a, b)
    assert api().bind_new_shapes(s, "empty", len(s.shapes)) == ()
    assert "empty" not in api().get_bindings(s)
    with pytest.raises(ValueError):
        api().bind_new_shapes(s, "invalid", -1)


def test_group_geometry_transform_preserves_rich_runs_when_font_absent():
    _, s = slide()
    a, b = text(s, x=1, y=1, w=2, h=1), text(s, x=1, y=3, w=2, h=1)
    p = a.text_frame.paragraphs[0]
    r = p.add_run(); r.text = "Synthetic name"; r.font.size = Pt(31); r.font.bold = True
    r2 = p.add_run(); r2.text = " / category"; r2.font.size = Pt(19); r2.font.italic = True
    original_text_xml = a.text_frame._txBody.xml
    api().register_shapes(s, "names", [a, b])
    api().apply_bound_layout(s, {"slots": [{"name": "names", "kind": "body",
        "bbox": {"x": 3, "y": 2, "w": 4, "h": 6}}]}, {})
    assert tuple(v / 914400 for v in (a.left, a.top, a.width, a.height)) == (3, 2, 4, 2)
    assert tuple(v / 914400 for v in (b.left, b.top, b.width, b.height)) == (3, 6, 4, 2)
    assert a.text_frame._txBody.xml == original_text_xml


def test_zero_group_and_duplicate_slot_fail_before_geometry_mutation():
    _, s = slide()
    a = text(s, w=0)
    api().register_shape(s, "body", a)
    before = s._element.xml
    slot = {"name": "body", "bbox": {"x": 2, "y": 2, "w": 3, "h": 3}}
    with pytest.raises(ValueError, match="geometry"):
        api().apply_bound_layout(s, {"slots": [slot]}, {})
    assert s._element.xml == before
    with pytest.raises(ValueError, match="duplicate"):
        api().apply_bound_layout(s, {"slots": [slot, copy.deepcopy(slot)]}, {})


def test_optional_font_properties_do_not_flatten_other_run_styles():
    _, s = slide()
    a = text(s)
    p = a.text_frame.paragraphs[0]
    r = p.add_run(); r.text = "Synthetic"; r.font.bold = True; r.font.italic = True
    api().register_shape(s, "name", a)
    api().apply_bound_layout(s, {"slots": [{"name": "name", "bbox": {"x": 1, "y": 1, "w": 2, "h": 1},
        "defaultFont": {"size": 17.5}}]}, {})
    assert r.font.size.pt == 17.5
    assert r.font.bold is True and r.font.italic is True


def test_picture_bytes_crop_and_relationships_survive_transform(tmp_path):
    from PIL import Image
    path = tmp_path / "synthetic.png"
    Image.new("RGB", (100, 100), "blue").save(path)
    _, s = slide()
    picture = s.shapes.add_picture(str(path), Inches(1), Inches(1), Inches(2), Inches(2))
    picture.crop_left = .1
    before_image = picture.image.blob
    before_rels = s.part.rels.xml
    api().register_shape(s, "photo", picture)
    api().apply_bound_layout(s, {"slots": [{"name": "photo", "bbox": {"x": 3, "y": 3, "w": 4, "h": 4}}]}, {})
    assert picture.image.blob == before_image
    assert picture.crop_left == .1
    assert s.part.rels.xml == before_rels


def test_movie_timing_bytes_and_relationships_survive_transform(tmp_path):
    import subprocess
    import imageio_ffmpeg
    from PIL import Image
    from theme import _set_video_autoplay
    video, poster = tmp_path / "synthetic.mp4", tmp_path / "poster.png"
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-f", "lavfi",
        "-i", "color=c=blue:s=64x64:r=10", "-t", "0.2", "-pix_fmt", "yuv420p",
        "-y", str(video)], check=True, capture_output=True, timeout=20)
    Image.new("RGB", (64, 64), "black").save(poster)
    _, s = slide()
    movie = s.shapes.add_movie(str(video), Inches(1), Inches(1), Inches(2), Inches(2),
                              poster_frame_image=str(poster), mime_type="video/mp4")
    _set_video_autoplay(s, movie)
    before_rels = s.part.rels.xml
    timing = s._element.xpath(".//p:timing")[0].xml
    parts = {rel.target_part.partname: rel.target_part.blob for rel in s.part.rels.values() if "media" in rel.reltype or "video" in rel.reltype}
    api().register_shape(s, "video_path", movie)
    api().apply_bound_layout(s, {"slots": [{"name": "video_path", "bbox": {"x": 3, "y": 2, "w": 4, "h": 3}}]}, {})
    assert s.part.rels.xml == before_rels
    assert s._element.xpath(".//p:timing")[0].xml == timing
    assert {rel.target_part.partname: rel.target_part.blob for rel in s.part.rels.values() if "media" in rel.reltype or "video" in rel.reltype} == parts
