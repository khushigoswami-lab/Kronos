"""P5: theme-styled countdown timer (BASE_LAYOUT only)."""
import os
import subprocess
import sys

import pytest
from lxml import etree
from pptx import Presentation
from pptx.util import Inches

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme
import theme_runtime
import templates_weekly
from slide_templates import build_full_presentation
from theme import FFMPEG, THEME_PATH, generate_countdown_video, _generate_countdown_poster

NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main",
      "p": "http://schemas.openxmlformats.org/presentationml/2006/main"}
EMU = 914400


def _x(el, path):
    return etree._Element.xpath(el, path, namespaces=NS)


def _timer_theme(shape="snip-top-left", bg="#3B48AE", fg="#FFFFFF", font="Arial", **extra):
    t = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT",
         "timer": {"bgColor": bg, "textColor": fg, "shape": shape, "fontFamily": font}}
    t.update(extra)
    return t


class FakeFfmpeg:
    """Records every subprocess.run call made by theme.py and writes the output file."""

    def __init__(self):
        self.calls = []

    def __call__(self, cmd, **kwargs):
        if cmd and cmd[0] == "fc-match":          # font lookup, not a render
            return subprocess.CompletedProcess(cmd, 0, "", "")
        self.calls.append(list(cmd))
        out = cmd[-1]
        if out.endswith(".png"):
            from PIL import Image
            Image.new("RGB", (4, 4), "black").save(out, "PNG")
        elif out.endswith(".mp4"):
            with open(out, "wb") as fh:
                fh.write(b"fake-mp4")
        return subprocess.CompletedProcess(cmd, 0, "", "")

    def joined(self, index=-1):
        return " ".join(self.calls[index])


@pytest.fixture
def fake(monkeypatch, tmp_path):
    runner = FakeFfmpeg()
    monkeypatch.setattr(theme.subprocess, "run", runner)
    monkeypatch.setattr(theme, "ASSETS_DIR", str(tmp_path))
    theme.COUNTDOWN_CACHE.clear()
    theme_runtime._FONT_FILE_CACHE.clear()
    return runner


# ── style resolution ─────────────────────────────────────────────────────────

def test_no_style_outside_base_layout_or_without_timer_settings():
    slot = (Inches(1.3), Inches(1.0))
    for value in (None, {}, "x",
                  {"chromeMode": "LEGACY", "timer": {"bgColor": "#3B48AE"}},
                  {"chromeMode": "BASE_LAYOUT"},
                  {"chromeMode": "BASE_LAYOUT", "timer": None}):
        assert theme_runtime.countdown_style(value, *slot) is None


def test_colour_precedence_timer_then_palette_primary_then_black(monkeypatch):
    monkeypatch.setattr(theme_runtime, "resolve_bold_font_file", lambda family: None)
    slot = (Inches(1.3), Inches(1.0))
    explicit = theme_runtime.countdown_style(
        _timer_theme(bg="#112233", fg="#ABCDEF", palette={"primary": "#3B48AE"}), *slot)
    assert (explicit.bg, explicit.fg) == ("0x112233", "0xABCDEF")
    from_palette = theme_runtime.countdown_style(
        _timer_theme(bg=None, fg=None, palette={"primary": "#3B48AE"}), *slot)
    assert (from_palette.bg, from_palette.fg) == ("0x3B48AE", "0xFFFFFF")
    plain = theme_runtime.countdown_style(_timer_theme(bg=None, fg=None), *slot)
    assert (plain.bg, plain.fg) == ("0x000000", "0xFFFFFF")
    bad = theme_runtime.countdown_style(_timer_theme(bg="blue", fg="x"), *slot)
    assert (bad.bg, bad.fg) == ("0x000000", "0xFFFFFF")


@pytest.mark.parametrize("w_in, h_in, expected", [
    (1.323, 0.963, (330, 240)),        # wide slot
    (0.963, 1.323, (174, 240)),        # portrait slot (the LT20 snipped box as it is drawn)
    (1.0, 1.0, (240, 240)),
    (0.75, 0.65, (276, 240)),
])
def test_movie_is_rendered_at_the_slot_aspect_with_even_pixel_sizes(w_in, h_in, expected, monkeypatch):
    monkeypatch.setattr(theme_runtime, "resolve_bold_font_file", lambda family: None)
    style = theme_runtime.countdown_style(_timer_theme(shape="rect"), Inches(w_in), Inches(h_in))
    assert (style.width, style.height) == expected
    assert style.width % 2 == 0 and style.height % 2 == 0


def test_circle_keeps_the_square_fit(monkeypatch):
    monkeypatch.setattr(theme_runtime, "resolve_bold_font_file", lambda family: None)
    style = theme_runtime.countdown_style(_timer_theme(shape="circle"), Inches(1.5), Inches(1.0))
    assert (style.width, style.height) == (240, 240)


def test_font_file_comes_from_fc_match_bold_then_dejavu_then_none(monkeypatch, tmp_path):
    theme_runtime._FONT_FILE_CACHE.clear()
    font = tmp_path / "Arial-Bold.ttf"
    font.write_bytes(b"x")
    seen = []

    def fake_run(cmd, **kw):
        seen.append(cmd)
        return subprocess.CompletedProcess(cmd, 0, str(font) + "\n", "")

    monkeypatch.setattr(theme_runtime.subprocess, "run", fake_run)
    assert theme_runtime.resolve_bold_font_file("Arial") == str(font)
    assert seen[0] == ["fc-match", "-f", "%{file}", "Arial:bold"]
    assert theme_runtime.resolve_bold_font_file(None) == str(font)
    assert seen[1][-1] == "sans:bold"

    # fc-match fails or names a missing file -> DejaVu Sans Bold when present -> None
    theme_runtime._FONT_FILE_CACHE.clear()
    dejavu = tmp_path / "DejaVuSans-Bold.ttf"
    dejavu.write_bytes(b"x")
    monkeypatch.setattr(theme_runtime, "_DEJAVU_BOLD_FILE", str(dejavu))
    monkeypatch.setattr(theme_runtime.subprocess, "run",
                        lambda cmd, **kw: subprocess.CompletedProcess(cmd, 1, "", "boom"))
    assert theme_runtime.resolve_bold_font_file("Arial") == str(dejavu)
    theme_runtime._FONT_FILE_CACHE.clear()
    monkeypatch.setattr(theme_runtime, "_DEJAVU_BOLD_FILE", str(tmp_path / "missing.ttf"))
    assert theme_runtime.resolve_bold_font_file("Arial") is None

    def raising(cmd, **kw):
        raise FileNotFoundError("fc-match")

    theme_runtime._FONT_FILE_CACHE.clear()
    monkeypatch.setattr(theme_runtime.subprocess, "run", raising)
    assert theme_runtime.resolve_bold_font_file("Arial") is None


def test_timer_font_wins_over_deck_font_in_the_lookup(monkeypatch):
    asked = []
    monkeypatch.setattr(theme_runtime, "resolve_bold_font_file",
                        lambda family: asked.append(family) or None)
    slot = (Inches(1), Inches(1))
    theme_runtime.countdown_style(_timer_theme(font="Verdana", fontFamily="Arial"), *slot)
    theme_runtime.countdown_style(_timer_theme(font=None, fontFamily="Arial"), *slot)
    theme_runtime.countdown_style(_timer_theme(font=None), *slot)
    assert asked == ["Verdana", "Arial", None]


# ── ffmpeg commands ──────────────────────────────────────────────────────────

def test_legacy_countdown_command_is_unchanged(fake, tmp_path):
    path = generate_countdown_video(duration=15, size=240, output_dir=str(tmp_path),
                                    audio_mode="silent")
    assert os.path.basename(path) == "countdown_15s_240px_silent.mp4"
    cmd = fake.calls[-1]
    assert cmd[cmd.index("-i") + 1] == "color=c=0x000000:s=240x240:d=15:r=30"
    fc = cmd[cmd.index("-filter_complex") + 1]
    assert fc == ("[0:v]drawtext=text='%{eif\\:15-t\\:d}':fontsize=168:fontcolor=white:"
                  "x=(w-tw)/2:y=(h-th)/2[v]")
    assert "-an" in cmd and "fontfile" not in " ".join(cmd)


def test_styled_countdown_carries_colours_size_and_bold_font(fake, tmp_path):
    style = theme_runtime.CountdownStyle(width=330, height=240, bg="0x3B48AE", fg="0xFFFFFF",
                                         font_file="/fonts/Arial-Bold.ttf")
    path = generate_countdown_video(duration=15, size=240, output_dir=str(tmp_path),
                                    audio_mode="silent", style=style)
    cmd = fake.calls[-1]
    assert cmd[cmd.index("-i") + 1] == "color=c=0x3B48AE:s=330x240:d=15:r=30"
    fc = cmd[cmd.index("-filter_complex") + 1]
    assert "fontcolor=0xFFFFFF" in fc
    assert "fontsize=168" in fc                     # 0.7 x the short side (240)
    assert "fontfile='/fonts/Arial-Bold.ttf'" in fc
    assert "x=(w-tw)/2:y=(h-th)/2" in fc
    assert "-an" in cmd
    assert os.path.exists(path)


def test_styled_countdown_without_a_font_file_uses_the_ffmpeg_default(fake, tmp_path):
    style = theme_runtime.CountdownStyle(width=174, height=240, bg="0x3B48AE", fg="0xFFFFFF",
                                         font_file=None)
    generate_countdown_video(duration=30, size=240, output_dir=str(tmp_path),
                             audio_mode="silent", style=style)
    fc = fake.calls[-1][fake.calls[-1].index("-filter_complex") + 1]
    assert "fontfile" not in fc and "fontsize=121" in fc    # 0.7 x short side 174 = 121.8


def test_styled_countdown_escapes_font_paths(fake, tmp_path):
    style = theme_runtime.CountdownStyle(width=240, height=240, bg="0x000000", fg="0xFFFFFF",
                                         font_file="C:\\fonts\\it's:bold.ttf")
    generate_countdown_video(duration=15, size=240, output_dir=str(tmp_path),
                             audio_mode="silent", style=style)
    fc = fake.calls[-1][fake.calls[-1].index("-filter_complex") + 1]
    assert "fontfile='C\\:\\\\fonts\\\\it\\'s\\:bold.ttf'" in fc


def test_audio_behaviour_is_unchanged_in_styled_mode(fake, tmp_path):
    style = theme_runtime.CountdownStyle(width=240, height=240, bg="0x3B48AE", fg="0xFFFFFF",
                                         font_file=None)
    generate_countdown_video(duration=30, size=240, output_dir=str(tmp_path),
                             audio_mode="trailing", style=style)
    cmd = fake.calls[-1]
    fc = cmd[cmd.index("-filter_complex") + 1]
    assert "adelay=27700|27700" in fc and "adelay=29000|29000" in fc
    assert "alimiter=limit=0.355" in fc and "alimiter=limit=0.89" in fc
    assert "-an" not in cmd and "aac" in cmd

    tone = tmp_path / "tone.mp3"
    tone.write_bytes(b"audio")
    generate_countdown_video(duration=15, size=240, output_dir=str(tmp_path),
                             audio_mode="silent", audio_file=str(tone), style=style)
    mix = fake.calls[-1]
    assert "[1:a]atrim=0:15,apad=pad_dur=15[music]" in " ".join(mix)
    assert "-c:v" in mix and mix[mix.index("-c:v") + 1] == "copy"


def test_cache_key_varies_with_every_style_input(fake, tmp_path):
    def build(**kw):
        values = dict(width=240, height=240, bg="0x3B48AE", fg="0xFFFFFF", font_file="/f/a.ttf")
        values.update(kw)
        return generate_countdown_video(duration=15, size=240, output_dir=str(tmp_path),
                                        audio_mode="silent",
                                        style=theme_runtime.CountdownStyle(**values))

    base = build()
    assert build() == base                                     # same style: same file
    variants = {base, build(width=330), build(height=200), build(bg="0x000000"),
                build(fg="0x000000"), build(font_file="/f/b.ttf"), build(font_file=None)}
    assert len(variants) == 7
    legacy = generate_countdown_video(duration=15, size=240, output_dir=str(tmp_path),
                                      audio_mode="silent")
    assert legacy not in variants


def test_second_identical_styled_request_reuses_the_cached_movie(fake, tmp_path):
    style = theme_runtime.CountdownStyle(width=240, height=240, bg="0x3B48AE", fg="0xFFFFFF",
                                         font_file=None)
    generate_countdown_video(duration=15, size=240, output_dir=str(tmp_path), audio_mode="silent",
                             style=style)
    count = len(fake.calls)
    generate_countdown_video(duration=15, size=240, output_dir=str(tmp_path), audio_mode="silent",
                             style=style)
    assert len(fake.calls) == count


def test_styled_poster_matches_the_movie_style_and_has_its_own_cache_key(fake, tmp_path):
    style = theme_runtime.CountdownStyle(width=330, height=240, bg="0x3B48AE", fg="0xFFFFFF",
                                         font_file="/fonts/Arial-Bold.ttf")
    other = theme_runtime.CountdownStyle(width=330, height=240, bg="0x3B48AE", fg="0xFFFFFF",
                                         font_file=None)
    poster = _generate_countdown_poster(duration=15, size=240, style=style)
    cmd = fake.calls[-1]
    assert cmd[cmd.index("-i") + 1] == "color=c=0x3B48AE:s=330x240:d=1:r=1"
    vf = cmd[cmd.index("-vf") + 1]
    assert "text='15'" in vf and "fontcolor=0xFFFFFF" in vf and "fontsize=168" in vf
    assert "fontfile='/fonts/Arial-Bold.ttf'" in vf
    assert _generate_countdown_poster(duration=15, size=240, style=other) != poster
    legacy = _generate_countdown_poster(duration=15, size=240)
    assert legacy not in (poster,)
    assert os.path.basename(legacy) == "countdown_poster_15s_240px.png"


# ── placement and shape on the slide ─────────────────────────────────────────

def _badge(theme_value, left, top, width, height, tmp_path=None):
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    with theme_runtime.theme_build_context(theme_value):
        templates_weekly._add_countdown_badge(slide, 15, left, top, width, height,
                                              audio_mode="silent")
    movies = [s for s in slide.shapes if s.shape_type == 16]    # MEDIA
    return slide, movies


def _geom(movie):
    spPr = movie._element.spPr
    return spPr, spPr.find("{%s}prstGeom" % NS["a"]), spPr.find("{%s}custGeom" % NS["a"])


def test_legacy_badge_is_the_square_fit_black_movie(fake):
    for legacy in (None, {**_timer_theme(), "id": "x", "name": "x", "chromeMode": "LEGACY"},
                   {"chromeMode": "BASE_LAYOUT", "timer": None}):
        fake.calls.clear()
        theme.COUNTDOWN_CACHE.clear()           # force a fresh ffmpeg call each time
        slide, movies = _badge(legacy, Inches(1), Inches(6), Inches(1.4), Inches(1.0))
        assert len(movies) == 1
        movie = movies[0]
        assert movie.width == movie.height == Inches(1.0)               # round-2 square fit
        assert movie.left == Inches(1) + (Inches(1.4) - Inches(1.0)) // 2
        spPr, prst, cust = _geom(movie)
        assert prst.get("prst") == "rect" and cust is None
        assert "color=c=0x000000:s=240x240" in fake.joined(0)


@pytest.mark.parametrize("shape, preset", [("rect", "rect"), ("rounded", "roundRect"),
                                           ("circle", "ellipse")])
def test_preset_shapes(shape, preset, fake):
    slide, movies = _badge(_timer_theme(shape=shape), Inches(1), Inches(6), Inches(1.4), Inches(1.0))
    movie = movies[0]
    spPr, prst, cust = _geom(movie)
    assert prst.get("prst") == preset and cust is None
    if shape == "circle":
        assert movie.width == movie.height == Inches(1.0)            # square fit, centred
        assert movie.left == Inches(1) + (Inches(1.4) - Inches(1.0)) // 2
        assert "s=240x240" in fake.joined(0)
    else:
        # fills the slot exactly - no letterboxing - at the slot's aspect
        assert (movie.left, movie.top, movie.width, movie.height) == (
            Inches(1), Inches(6), Inches(1.4), Inches(1.0))
        assert "s=336x240" in fake.joined(0)                          # 240 x 1.4 = 336


def test_snip_top_left_is_a_custom_geometry_cutting_only_the_top_left_corner(fake):
    slide, movies = _badge(_timer_theme(shape="snip-top-left"),
                           Inches(1.099), Inches(6.177), Inches(0.963), Inches(1.323))
    movie = movies[0]
    assert (movie.left, movie.top, movie.width, movie.height) == (
        Inches(1.099), Inches(6.177), Inches(0.963), Inches(1.323))
    spPr, prst, cust = _geom(movie)
    assert prst is None and cust is not None
    path = _x(cust, ".//a:path")[0]
    w, h = int(path.get("w")), int(path.get("h"))
    assert (w, h) == (movie.width, movie.height)
    points = [(int(p.get("x")), int(p.get("y"))) for p in _x(path, ".//a:pt")]
    snip = round(min(w, h) * theme_runtime.SNIP_TOP_LEFT_RATIO)
    assert points == [(snip, 0), (w, 0), (w, h), (0, h), (0, snip)]
    assert [etree.QName(c).localname for c in path] == [
        "moveTo", "lnTo", "lnTo", "lnTo", "lnTo", "close"]
    # not a flip: the video must not be mirrored
    assert _x(spPr, "./a:xfrm/@flipH") == [] and _x(spPr, "./a:xfrm/@flipV") == []
    assert "s=174x240" in fake.joined(0)


def test_snip_ratio_is_the_one_used_by_the_lt20_sample():
    # "Rectangle: Single Corner Snipped" on slide 10 of BNI PPT_05_OCT.pptx:
    # snip1Rect adj = 40466 applied to the short side.
    assert theme_runtime.SNIP_TOP_LEFT_RATIO == pytest.approx(0.40466)


def test_poster_frame_is_styled_too(fake):
    slide, movies = _badge(_timer_theme(), Inches(1), Inches(6), Inches(1.4), Inches(1.0))
    poster_cmds = [c for c in fake.calls if c[-1].endswith(".png")]
    assert poster_cmds
    assert "color=c=0x3B48AE:s=336x240" in " ".join(poster_cmds[0])


def test_failure_falls_back_to_a_styled_badge_never_a_failed_deck(monkeypatch, fake):
    def boom(cmd, **kw):
        return subprocess.CompletedProcess(cmd, 1, "", "ffmpeg exploded")

    monkeypatch.setattr(theme.subprocess, "run", boom)
    slide, movies = _badge(_timer_theme(), Inches(1), Inches(6), Inches(1.4), Inches(1.0))
    assert movies == []
    fallback = [s for s in slide.shapes if s.has_text_frame and s.text_frame.text == "15"]
    assert len(fallback) == 1
    xml = etree.tostring(fallback[0]._element).decode()
    assert "3B48AE" in xml


def test_full_weekly_build_uses_the_theme_timer(fake):
    cfg = [{"template": "weekly_presentation", "_origin_id": "w",
            "data": {"title": "Weekly Presentation", "name": "A B", "business_type": "Loans",
                     "company": "Co", "timer": 30, "next_presenter": "C D",
                     "show_timer": True}}]
    buf = build_full_presentation(cfg, chapter_id="k", kronos_chapter_id="k",
                                  chapter_theme=_timer_theme(shape="rect"))
    prs = Presentation(buf)
    assert [s for s in prs.slides[0].shapes if s.shape_type == 16]
    assert any("0x3B48AE" in " ".join(c) for c in fake.calls)

    fake.calls.clear()
    legacy = build_full_presentation(cfg, chapter_id="k", kronos_chapter_id="k")
    assert not any("0x3B48AE" in " ".join(c) for c in fake.calls)
    assert [s for s in Presentation(legacy).slides[0].shapes if s.shape_type == 16]


# ── real ffmpeg ──────────────────────────────────────────────────────────────

needs_ffmpeg = pytest.mark.skipif(not os.path.exists(FFMPEG), reason="ffmpeg not installed")


@needs_ffmpeg
def test_real_ffmpeg_renders_the_styled_movie_at_the_slot_aspect(tmp_path):
    style = theme_runtime.CountdownStyle(
        width=174, height=240, bg="0x3B48AE", fg="0xFFFFFF",
        font_file=theme_runtime.resolve_bold_font_file("Arial"))
    path = generate_countdown_video(duration=3, size=240, output_dir=str(tmp_path),
                                    audio_mode="silent", style=style)
    info = subprocess.run([FFMPEG, "-i", path], capture_output=True, text=True).stderr
    assert "174x240" in info
    frame = subprocess.run(
        [FFMPEG, "-v", "error", "-i", path, "-frames:v", "1", "-vf", "crop=2:2:0:0",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    r, g, b = frame[0], frame[1], frame[2]
    assert abs(r - 0x3B) <= 8 and abs(g - 0x48) <= 8 and abs(b - 0xAE) <= 8
    poster = _generate_countdown_poster(duration=3, size=240, style=style)
    assert os.path.getsize(poster) > 0
