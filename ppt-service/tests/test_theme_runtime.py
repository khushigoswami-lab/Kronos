"""P1: chapter_theme plumbing + the LEGACY golden (byte-identical decks).

`chapter_theme` travels from the payload to every build path. Absent key or
`chromeMode != "BASE_LAYOUT"` must leave the generated package byte-identical.
"""
import io
import os
import sys
import threading
import zipfile

import pytest

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_runtime
from slide_templates import build_full_presentation


# ── is_base_layout / accessor ────────────────────────────────────────────────

@pytest.mark.parametrize("value", [None, {}, [], "BASE_LAYOUT", 3,
                                   {"chromeMode": "LEGACY"},
                                   {"chromeMode": "base_layout"},
                                   {"chromeMode": None}, {"id": "x"}])
def test_is_base_layout_false_for_everything_but_the_exact_mode(value):
    assert theme_runtime.is_base_layout(value) is False


def test_is_base_layout_true_only_for_base_layout_mode():
    assert theme_runtime.is_base_layout({"chromeMode": "BASE_LAYOUT"}) is True


def test_current_theme_defaults_to_none_and_is_restored_after_the_build_context():
    assert theme_runtime.current_chapter_theme() is None
    theme = {"chromeMode": "BASE_LAYOUT", "id": "a", "name": "A"}
    with theme_runtime.theme_build_context(theme):
        assert theme_runtime.current_chapter_theme() is theme
        assert theme_runtime.is_base_layout(theme_runtime.current_chapter_theme())
    assert theme_runtime.current_chapter_theme() is None


def test_build_context_restores_even_when_the_build_raises():
    with pytest.raises(RuntimeError):
        with theme_runtime.theme_build_context({"chromeMode": "BASE_LAYOUT"}):
            raise RuntimeError("boom")
    assert theme_runtime.current_chapter_theme() is None


def test_non_base_layout_theme_is_not_exposed_as_the_build_theme():
    """LEGACY (and junk) never reach rendering code through the accessor."""
    with theme_runtime.theme_build_context({"chromeMode": "LEGACY", "id": "x", "name": "x"}):
        assert theme_runtime.current_chapter_theme() is None
    with theme_runtime.theme_build_context("nonsense"):
        assert theme_runtime.current_chapter_theme() is None


def test_two_builds_in_one_process_do_not_leak_into_each_other():
    """Concurrent builds (threads) each see only their own theme."""
    seen = {}
    ready = threading.Barrier(2)

    def run(name, mode):
        with theme_runtime.theme_build_context({"chromeMode": mode, "id": name, "name": name}):
            ready.wait(timeout=5)
            seen[name] = theme_runtime.current_chapter_theme()
            ready.wait(timeout=5)

    threads = [
        threading.Thread(target=run, args=("one", "BASE_LAYOUT")),
        threading.Thread(target=run, args=("two", "LEGACY")),
    ]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=10)
    assert seen["one"]["id"] == "one"
    assert seen["two"] is None
    assert theme_runtime.current_chapter_theme() is None


# ── plumbing: every entry point forwards chapter_theme ───────────────────────

THEME = {"id": "p1", "name": "LT20", "chromeMode": "BASE_LAYOUT"}


def test_generate_full_deck_forwards_chapter_theme(monkeypatch, tmp_path):
    import full_generation

    seen = {}

    class FakePresentation:
        slides = [object()]
        _origin_keys = ["a"]

    monkeypatch.setattr(full_generation, "MEETING_SLIDES",
                        [{"id": "a", "template": "title_only", "fields": [], "order": 1}])

    def fake_build(slides, output_path, **kwargs):
        seen.update(kwargs)
        return FakePresentation()

    monkeypatch.setattr(full_generation, "build_full_presentation", fake_build)
    full_generation.generate_full_deck(
        {"slides": {"a": {}}, "enabled": {"a": True}, "chapter_theme": THEME},
        str(tmp_path / "d.pptx"),
    )
    assert seen["chapter_theme"] == THEME


def test_generate_full_deck_omits_chapter_theme_kwarg_when_payload_has_none(monkeypatch, tmp_path):
    """Legacy payloads keep the exact call shape existing callers/tests use."""
    import full_generation

    seen = {}

    class FakePresentation:
        slides = [object()]
        _origin_keys = ["a"]

    monkeypatch.setattr(full_generation, "MEETING_SLIDES",
                        [{"id": "a", "template": "title_only", "fields": [], "order": 1}])
    monkeypatch.setattr(full_generation, "build_full_presentation",
                        lambda slides, output_path, **kw: seen.update(kw) or FakePresentation())
    full_generation.generate_full_deck(
        {"slides": {"a": {}}, "enabled": {"a": True}}, str(tmp_path / "d.pptx"))
    assert "chapter_theme" not in seen


def _client():
    import app as app_module
    app_module.app.config["TESTING"] = True
    return app_module, app_module.app.test_client()


def test_generate_route_forwards_chapter_theme(monkeypatch):
    app_module, client = _client()
    seen = {}

    def fake_build(slides, output_path=None, **kwargs):
        seen.update(kwargs)

    monkeypatch.setattr(app_module, "build_full_presentation", fake_build)
    resp = client.post("/generate", json={
        "slides": [{"template": "title_only", "data": {"title": "x"}}],
        "chapter_theme": THEME,
    })
    assert resp.status_code == 200, resp.get_data(as_text=True)
    assert seen["chapter_theme"] == THEME


def test_generate_route_without_chapter_theme_keeps_the_legacy_call_shape(monkeypatch):
    app_module, client = _client()
    seen = {}
    monkeypatch.setattr(app_module, "build_full_presentation",
                        lambda slides, output_path=None, **kw: seen.update(kw))
    resp = client.post("/generate", json={
        "slides": [{"template": "title_only", "data": {"title": "x"}}]})
    assert resp.status_code == 200
    assert "chapter_theme" not in seen


def test_preview_slide_forwards_chapter_theme(monkeypatch):
    app_module, client = _client()
    calls = []

    def fake_build(slides, output_path=None, **kwargs):
        calls.append(kwargs)
        raise RuntimeError("stop before LibreOffice")

    monkeypatch.setattr(app_module, "build_full_presentation", fake_build)
    app_module._preview_cache.clear()
    body = {"slideKey": app_module.MEETING_SLIDES[0]["id"], "data": {}}
    client.post("/preview-slide", json={**body, "chapter_theme": THEME})
    assert calls and calls[0]["chapter_theme"] == THEME


def test_preview_slide_omits_chapter_theme_when_absent(monkeypatch):
    app_module, client = _client()
    calls = []

    def fake_build(slides, output_path=None, **kwargs):
        calls.append(kwargs)
        raise RuntimeError("stop before LibreOffice")

    monkeypatch.setattr(app_module, "build_full_presentation", fake_build)
    app_module._preview_cache.clear()
    client.post("/preview-slide", json={"slideKey": app_module.MEETING_SLIDES[0]["id"], "data": {}})
    assert calls and "chapter_theme" not in calls[0]


def test_preview_cache_key_includes_chapter_theme(monkeypatch):
    """A cached PNG for one theme must never answer a request for another."""
    app_module, client = _client()
    app_module._preview_cache.clear()
    built = []
    import subprocess

    def fake_run(cmd, **kw):
        outdir = cmd[cmd.index('--outdir') + 1]
        with open(os.path.join(outdir, "preview.png"), "wb") as fh:
            fh.write(b"\x89PNG-" + str(len(built)).encode())
        return subprocess.CompletedProcess(cmd, 0, "", "")

    def ok_build(slides, output_path=None, **kwargs):
        built.append(kwargs.get("chapter_theme"))

    monkeypatch.setattr(app_module, "build_full_presentation", ok_build)
    monkeypatch.setattr(subprocess, "run", fake_run)
    body = {"slideKey": app_module.MEETING_SLIDES[0]["id"], "data": {}}
    first = client.post("/preview-slide", json={**body, "chapter_theme": THEME})
    again = client.post("/preview-slide", json={**body, "chapter_theme": THEME})
    other = client.post("/preview-slide", json={**body, "chapter_theme": {**THEME, "id": "other"}})
    assert first.status_code == again.status_code == other.status_code == 200
    assert [t["id"] for t in built] == ["p1", "other"]   # same theme was served from cache


def test_generate_presentation_route_builds_inside_the_theme_context(monkeypatch, tmp_path):
    """The custom-export route builds its own deck: it must set the build theme."""
    app_module, client = _client()
    import master_layout

    seen = []
    monkeypatch.setattr(master_layout, "render_elements",
                        lambda slide, elements, lookup=None: seen.append(
                            theme_runtime.current_chapter_theme()))
    monkeypatch.setattr(app_module, "DOWNLOADS_DIR", str(tmp_path))
    element = {"type": "rect", "bbox": {"x": 1, "y": 1, "w": 1, "h": 1}}
    resp = client.post("/generate-presentation", json={
        "slides": [{"elements": [element]}], "chapter_theme": THEME})
    assert resp.status_code == 200, resp.get_data(as_text=True)
    resp = client.post("/generate-presentation", json={
        "slides": [{"elements": [element]}],
        "chapter_theme": {"id": "x", "name": "x", "chromeMode": "LEGACY"}})
    assert resp.status_code == 200
    assert seen == [THEME, None]
    assert theme_runtime.current_chapter_theme() is None


# ── LEGACY golden: byte-identical packages ───────────────────────────────────

BASE_ONLY_KEYS = {
    "background": {"assetId": "bg-1", "fit": "stretch"},
    "header": {"assetId": "hdr", "heightIn": 0.6, "opacity": 1},
    "footer": {"assetId": "ftr", "heightIn": 0.4, "opacity": 0.5},
    "logos": [{"assetId": "logo", "xIn": 1, "yIn": 1, "widthIn": 1, "opacity": 1}],
    "palette": {"primary": "#3B48AE", "text": "#25282B", "muted": "#5D6268",
                "accent": "#E7621B", "background": "#FFFFFF"},
    "fontFamily": "Arial",
    "pageNumber": {"xIn": 12, "yIn": 6.9, "widthIn": 0.6, "heightIn": 0.3, "fontSizePt": 20,
                   "color": "#FFFFFF", "bold": False, "align": "right", "minDigits": 2,
                   "icon": None},
    "timer": {"bgColor": "#3B48AE", "textColor": "#FFFFFF", "shape": "snip-top-left",
              "fontFamily": "Arial"},
}

_VOLATILE_PARTS = {"docProps/core.xml", "docProps/app.xml"}


def _package_parts(prs_or_buf):
    """Return {part name: bytes} for the saved package (volatile docProps dropped)."""
    if hasattr(prs_or_buf, "save"):
        buf = io.BytesIO()
        prs_or_buf.save(buf)
        buf.seek(0)
    else:
        buf = prs_or_buf
        buf.seek(0)
    with zipfile.ZipFile(buf) as zf:
        return {n: zf.read(n) for n in zf.namelist() if n not in _VOLATILE_PARTS}


def _representative_config():
    people = [{"name": "Asha Shah", "role": "President"}, {"name": "Ravi Mehta", "role": "VP"}]
    weekly = {"title": "Weekly Presentation", "name": "Stavan Pandya",
              "business_type": "Retail Loan", "company": "Moneymine Pvt Ltd",
              "timer": 30, "next_presenter": "Vipul Prajapati"}
    rnt = {"title": "Referrals & Testimonials", "name": "Stavan Pandya",
           "business_type": "Retail Loan", "company": "Moneymine Pvt Ltd",
           "timer": 15, "next_presenter": "Vipul Prajapati",
           "stats": [{"value": "12", "label": "Referrals"}]}
    return [
        {"template": "welcome", "data": {"title": "Welcome"}, "_origin_id": "s_welcome"},
        {"template": "title_only", "data": {"title": "Chapter Agenda"}, "_origin_id": "s_title"},
        {"template": "multi_person", "data": {"title": "Team", "people": people}, "_origin_id": "s_team"},
        {"template": "weekly_presentation", "data": dict(weekly), "_origin_id": "s_weekly"},
        {"template": "referrals_testimonials", "data": dict(rnt), "_origin_id": "s_rnt"},
        {"template": "text_content", "data": {"title": "Notes", "body": "Hello world"},
         "_origin_id": "s_text"},
    ]


def _layouts():
    return {"s_title": {"version": 1, "templateKey": "title_only",
                        "background": {"type": "theme"}, "slots": [],
                        "elements": [{"id": "r", "type": "rect",
                                      "bbox": {"x": 1, "y": 1, "w": 2, "h": 1},
                                      "fill": {"type": "solid", "color": "#C8102E"}}]}}


def _build(chapter_theme, **extra):
    kwargs = dict(chapter_id="kronos", kronos_chapter_id="kronos",
                  resolved_layouts=_layouts(), asset_lookup={}, **extra)
    if chapter_theme is not None:
        kwargs["chapter_theme"] = chapter_theme
    return build_full_presentation(_representative_config(), **kwargs)


@pytest.fixture(scope="module")
def golden_parts():
    # First build warms any countdown/poster caches so later builds compare like for like.
    _build(None)
    return _package_parts(_build(None))


def _assert_identical(reference, candidate):
    assert sorted(reference) == sorted(candidate)
    for name in sorted(reference):
        assert reference[name] == candidate[name], f"{name} differs"


def test_build_is_deterministic_so_the_golden_is_meaningful(golden_parts):
    _assert_identical(golden_parts, _package_parts(_build(None)))


def test_deck_has_the_representative_slide_families(golden_parts):
    slides = [n for n in golden_parts if n.startswith("ppt/slides/slide") and n.endswith(".xml")]
    assert len(slides) >= 6
    assert "ppt/theme/theme1.xml" in golden_parts
    assert any(n.startswith("ppt/slideLayouts/slideLayout") for n in golden_parts)


def test_legacy_mode_is_byte_identical_to_no_chapter_theme(golden_parts):
    legacy = {"id": "chapter-theme", "name": "LT19", "chromeMode": "LEGACY"}
    _assert_identical(golden_parts, _package_parts(_build(legacy)))


def test_legacy_mode_ignores_base_layout_only_keys(golden_parts):
    legacy = {"id": "p", "name": "LT19", "chromeMode": "LEGACY", **BASE_ONLY_KEYS}
    _assert_identical(golden_parts, _package_parts(_build(legacy)))


def test_junk_chapter_theme_values_do_not_change_the_deck(golden_parts):
    for junk in ({}, {"chromeMode": None}, {"chromeMode": "legacy"}, "BASE_LAYOUT", []):
        _assert_identical(golden_parts, _package_parts(_build(junk)))


def test_build_does_not_leak_theme_state_between_builds():
    _build({"id": "x", "name": "x", "chromeMode": "BASE_LAYOUT"})
    assert theme_runtime.current_chapter_theme() is None


def test_job_asset_validation_passes_chapter_theme_through_untouched(tmp_path):
    """The queued-job path validates renderer paths; the theme payload must survive it."""
    from ppt_jobs.assets import validate_renderer_asset_paths

    asset = tmp_path / "bg.png"
    asset.write_bytes(b"x")
    payload = {
        "chapter_theme": {**THEME, **BASE_ONLY_KEYS},
        "asset_lookup": {"bg-1": str(asset), "hdr": str(asset)},
        "slides": {},
    }
    assert validate_renderer_asset_paths(payload, [tmp_path]) == payload
