"""End-to-end weekly media check through the real deck builder.

Three photos (one EXIF-rotated) and a 40 s video with audio must each embed an
mp4 of exactly the 30 s timer; the rotated photo is upright, the video keeps
its sound, and a member without media gets no media part at all.
"""

import io
import re
import subprocess
import sys
import zipfile
from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import member_intro_media as mim
from slide_templates import build_full_presentation

MEDIA_BOX = (6.0, 4.0, 6.0, 1.8)  # inches; 1280x384 clip


def _slot(name, kind, box, **kwargs):
    return {"id": f"slot-{name}", "name": name, "kind": kind, "bbox": dict(zip(("x", "y", "w", "h"), box)), **kwargs}


def _document():
    return {
        "version": 1,
        "templateKey": "weekly_presentation",
        "slots": [
            _slot("title", "title", (0.5, 0.2, 12, 0.8)),
            _slot("photo", "photo_grid", (0.8, 1.5, 4.2, 2.4), photoShape="rect"),
            _slot("name", "names", (5.4, 1.8, 7, 0.8)),
            _slot("category", "body", (5.4, 2.7, 7, 0.7)),
            _slot("company", "body", (5.4, 3.5, 7, 0.7)),
            _slot("next_presenter", "body", (0.5, 6.2, 12.333, 0.6)),
            _slot("product_media", "photo_grid", MEDIA_BOX, photoShape="rect", mediaFit="contain"),
        ],
        "background": {"type": "color", "value": "#FFFFFF"},
        "elements": [],
    }


def _deck(tmp_path, monkeypatch, **media):
    import templates_weekly

    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(tmp_path / "cache"))
    portrait = tmp_path / "member.png"
    Image.new("RGB", (80, 100), "green").save(portrait)
    data = {
        "member_id": "member-e2e", "name": "Sasha Patel", "business_type": "IT > Software",
        "company": "Acme", "photo": str(portrait), "timer": 30, "next_presenter": "Vipul P",
        "show_timer": False, **media,
    }
    pptx = build_full_presentation(
        [{"template": "weekly_presentation", "data": data, "_origin_id": "weekly"}],
        chapter_id="chapter-a", kronos_chapter_id="reference-chapter",
        resolved_layouts={"weekly": _document()},
    )
    return pptx.getvalue()


def _embedded_mp4s(pptx_bytes, tmp_path, label):
    out = []
    with zipfile.ZipFile(io.BytesIO(pptx_bytes)) as archive:
        for name in archive.namelist():
            if name.startswith("ppt/media/") and name.endswith(".mp4"):
                target = tmp_path / f"{label}-{Path(name).name}"
                target.write_bytes(archive.read(name))
                out.append(target)
    return out


def _probe(path):
    result = subprocess.run([mim.FFMPEG, "-hide_banner", "-i", str(path)], capture_output=True, text=True)
    match = re.search(r"Duration: (\d+):(\d+):([\d.]+)", result.stderr)
    assert match, result.stderr
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds), "Audio:" in result.stderr


def _rotated_photo(path):
    image = Image.new("RGB", (60, 40), (128, 128, 128))
    image.paste((255, 0, 0), (0, 0, 20, 20))  # stored top-left; EXIF 6 shows it top-right
    exif = Image.Exif()
    exif[0x0112] = 6
    image.save(path, "JPEG", quality=95, exif=exif)
    return str(path)


def _plain_photo(path, colour):
    Image.new("RGB", (64, 48), colour).save(path)
    return str(path)


def test_weekly_cards_embed_timer_length_media_with_correct_orientation_and_sound(tmp_path, monkeypatch):
    # 3 photos, one EXIF-rotated -> a 30 s slideshow
    photos = [
        _plain_photo(tmp_path / "a.png", (40, 90, 160)),
        _rotated_photo(tmp_path / "rot.jpg"),
        _plain_photo(tmp_path / "c.png", (160, 90, 40)),
    ]
    photo_deck = _deck(tmp_path, monkeypatch, productPhotos=photos)
    clips = _embedded_mp4s(photo_deck, tmp_path, "photos")
    assert len(clips) == 1
    duration, has_audio = _probe(clips[0])
    assert abs(duration - 30.0) <= 0.1 and not has_audio
    slide = Presentation(io.BytesIO(photo_deck)).slides[0]
    movie = next(shape for shape in slide.shapes if shape.shape_type == MSO_SHAPE_TYPE.MEDIA)
    assert tuple(round(v / 914400, 3) for v in (movie.left, movie.top, movie.width, movie.height)) == MEDIA_BOX

    # the rotated photo is the middle third (10-20 s): sample its frame
    frame_path = tmp_path / "mid.png"
    subprocess.run([mim.FFMPEG, "-y", "-ss", "15", "-i", str(clips[0]), "-frames:v", "1", str(frame_path)],
                   check=True, capture_output=True)
    frame = Image.open(frame_path).convert("RGB")
    assert frame.size == (1280, 384)
    red = [(x, y) for x in range(0, 1280, 4) for y in range(0, 384, 4)
           if (lambda p: p[0] > 170 and p[1] < 90 and p[2] < 90)(frame.getpixel((x, y)))]
    assert red, "rotated photo marker not visible"
    mean_x = sum(p[0] for p in red) / len(red)
    mean_y = sum(p[1] for p in red) / len(red)
    # Upright portrait is centred (x 400-880): marker in its top-right.
    assert 640 < mean_x < 880 and mean_y < 192, (mean_x, mean_y)
    assert min(frame.getpixel((20, 192))) > 235, "portrait photo must match slide background colour"

    # 40 s video with an audio track -> cut to the first 30 s, sound kept
    video = tmp_path / "long.mp4"
    subprocess.run(
        [mim.FFMPEG, "-y", "-f", "lavfi", "-i", "testsrc=s=320x180:r=10:d=40",
         "-f", "lavfi", "-i", "sine=frequency=440:d=40",
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(video)],
        check=True, capture_output=True,
    )
    assert abs(_probe(video)[0] - 40.0) <= 0.2
    video_deck = _deck(tmp_path, monkeypatch, productServiceVideo=str(video))
    clips = _embedded_mp4s(video_deck, tmp_path, "video")
    assert len(clips) == 1
    duration, has_audio = _probe(clips[0])
    assert abs(duration - 30.0) <= 0.1
    assert has_audio, "the member's video must keep its sound"

    # no approved media -> no media part in the package, no media shape
    plain_deck = _deck(tmp_path, monkeypatch)
    assert _embedded_mp4s(plain_deck, tmp_path, "plain") == []
    plain_slide = Presentation(io.BytesIO(plain_deck)).slides[0]
    assert not [s for s in plain_slide.shapes if s.shape_type == MSO_SHAPE_TYPE.MEDIA]
