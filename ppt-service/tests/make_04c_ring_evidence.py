"""Build labelled local fixtures with real movies; never opens PowerPoint.

The central render_slides.py alone may export this deck under its mutex.
This is fixture evidence, not a real-master or staging acceptance deck.
"""
import hashlib
import io
import json
import sys
from pathlib import Path

import imageio_ffmpeg
from PIL import Image
from pptx import Presentation
from pptx.oxml.ns import qn

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_weekly_ring_clearance import (ACCENTS, PHOTO, RECT_THEME, TIMER,
    _document, _geometry, _gap, assets)
import templates_weekly as weekly
import theme
from theme_runtime import theme_build_context


def build(output):
    output = Path(output).resolve()
    output.mkdir(parents=True, exist_ok=False)
    fixture_assets = assets.__wrapped__(output)
    theme.FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
    theme.ASSETS_DIR = str(output)
    styled = {**RECT_THEME, "fontFamily": "Arial",
              "timer": {"shape": "snip-top-left", "bgColor": "#3B48AE", "textColor": "#FFFFFF"}}
    prs = Presentation(theme.THEME_PATH)
    records = []
    for family in ("weekly_presentation", "referrals_testimonials"):
        for colour, missing, video, next_name in (
                ("#FF9800", False, False, "Fixture Next"),
                ("#4CAF50", False, False, "Fixture Next"),
                ("#F44336", False, False, "Fixture Next"),
                ("#5D6268", False, False, "Fixture Next"),
                ("#FF9800", True, False, "Fixture Next"),
                ("#FF9800", False, True, "Fixture Next"),
                ("#FF9800", False, False, "")):
            doc = _document(family)
            raw = json.dumps(doc, separators=(",", ":")).encode()
            path = output / f"input-{len(records)+1:02d}.json"
            path.write_bytes(raw)
            data = {"name": "Fixture Member", "company": "Fixture Company", "business_type": "Category",
                    "next_presenter": next_name, "photo": "" if missing else fixture_assets["portrait"],
                    "photo_ring_color": colour, "photo_crop_x": .45, "photo_crop_y": .4,
                    "photo_crop_zoom": 1.2, "show_timer": True,
                    "referrals": "3", "one_to_ones": "2", "ceus": "1"}
            if video:
                data["video_path"] = theme.generate_countdown_video(1, audio_mode="silent")
            with theme_build_context(styled):
                assert weekly.render_selected_member_master(prs, family, data, doc, fixture_assets)
            assert path.read_bytes() == raw == json.dumps(doc, separators=(",", ":")).encode()
            slide = prs.slides[-1]
            photo = next(s for s in slide.shapes if _geometry(s) == PHOTO)
            movie = slide.shapes[-1]
            assert movie._element.tag == qn("p:pic") and movie._element.xpath(".//a:videoFile")
            assert photo.line.width == 76200
            assert _geometry(movie) == TIMER
            gaps = {"timer": _gap(photo, movie), **{f"accent-{i}": _gap(photo, slide.shapes[i]) for i in range(2)}}
            assert all(gaps[f"accent-{i}"] > 0 for i in range(2))
            # Timer overlaps the ring bottom by owner-approved reference design.
            # A movie viewport is geometry, not a bound on its painted pixels.
            poster_id = movie._element.xpath(".//a:blip")[0].get(qn("r:embed"))
            poster = Image.open(io.BytesIO(slide.part.related_part(poster_id).blob))
            alpha = poster.convert("RGBA").getchannel("A")
            paint = alpha.getbbox()
            # Comparison uses the original renderer's 12pt portrait arguments;
            # no package or stored master is edited to obtain a passing result.
            control = Presentation(theme.THEME_PATH)
            with theme_build_context(styled):
                baseline = theme._add_rounded_photo(control.slides.add_slide(control.slide_layouts[11]),
                    data["photo"], *PHOTO, ring_color_hex=colour, ring_pt=12,
                    crop_x=.45, crop_y=.4, crop_zoom=1.2)
            crop = None if missing else photo._element.blipFill.srcRect.xml
            assert missing or crop == baseline._element.blipFill.srcRect.xml
            records.append({"slide": len(records)+1, "family": family, "status": colour,
                "no_photo": missing, "video_requested": video, "next_presenter": bool(next_name),
                "photo_off_ext": _geometry(photo), "photo_crop_xml": crop,
                "crop_equal_to_original_12pt_call": True, "ring_emu": photo.line.width,
                "gaps_emu": gaps, "timer_off_ext": _geometry(movie),
                "timer_poster": {"size": poster.size, "mode": poster.mode,
                    "alpha_extrema": alpha.getextrema(), "nontransparent_bounds_px": paint,
                    "note": "Poster alpha only; actual slide paint also depends on movie clipping. Native PNG measurement required."},
                "accent_off_ext": [_geometry(slide.shapes[i]) for i in range(2)],
                "input_sha256_before": hashlib.sha256(raw).hexdigest(),
                "input_sha256_after": hashlib.sha256(path.read_bytes()).hexdigest()})
    prs.save(output / "local-fixture.pptx")
    (output / "facts.json").write_text(json.dumps({"kind": "LOCAL FIXTURE ONLY",
        "master_document": "reconstructed from captured frame facts; not a database capture",
        "native_pixel_proof": "NOT PROVEN until central locked export and measurement",
        "staging_acceptance": "NOT PROVEN", "slides": records}, indent=2), encoding="utf-8")
    print({"fixture_slides": len(records), "minimum_artwork_geometry_gap_emu": min(
        min(r["gaps_emu"][f"accent-{i}"] for i in range(2)) for r in records)})


if __name__ == "__main__":
    build(sys.argv[1])
