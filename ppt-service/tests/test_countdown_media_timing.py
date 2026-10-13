"""One ``p:cMediaNode`` per movie: the countdown (and intro) must actually run.

python-pptx writes a default ``<p:video><p:cMediaNode vol="80000">`` into the
slide timing for every ``add_movie``.  The countdown then merged its own
``<p:cMediaNode showWhenStopped="1">`` for the SAME shape next to it, leaving
two media nodes for one movie, and the timer did not run in a slideshow.  These
tests build real Weekly and R&T member slides through the production paths
(``render_selected_member_master`` and ``build_full_presentation``), save them,
reopen them and assert the saved OOXML.
"""
from __future__ import annotations

import copy
import subprocess
import sys
from pathlib import Path

import pytest
from lxml import etree
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE
from pptx.oxml.ns import qn

PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent
if str(PPT_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(PPT_SERVICE_DIR))

import templates_weekly  # noqa: E402
from member_intro_media import FFMPEG  # noqa: E402
from slide_templates import build_full_presentation  # noqa: E402
from templates_weekly import _merge_slide_timing, render_selected_member_master  # noqa: E402
from theme import THEME_PATH, _set_video_autoplay  # noqa: E402

P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"
A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"


# ---------------------------------------------------------------- fixtures


def _slot(name, kind, x, y, w, h, **extra):
    return {"id": f"slot-{name}", "name": name, "kind": kind,
            "bbox": {"x": x, "y": y, "w": w, "h": h}, **extra}


def _master(template_key, with_media):
    """A complete selected member master (every slot the direct renderer needs)."""
    slots = [
        _slot("title", "title", 1.0, 0.5, 8.0, 0.6),
        _slot("photo", "photo_grid", 1.099, 2.198, 3.25, 3.979, photoShape="rect", borderWidth=0),
        _slot("name", "names", 5.1, 2.5, 6.0, 0.6),
        _slot("business_type", "body", 5.1, 3.2, 6.0, 0.5),
        _slot("company", "body", 5.1, 3.8, 6.0, 0.5),
        _slot("next_presenter", "body", 5.1, 6.3, 6.0, 0.5),
        _slot("timer", "body", 1.099, 6.177, 0.963, 1.323),
    ]
    if template_key == "referrals_testimonials":
        slots.extend([
            _slot("referrals", "body", 5.1, 5.0, 1.0, 0.4),
            _slot("one_to_ones", "body", 6.3, 5.0, 1.0, 0.4),
            _slot("ceus", "body", 7.5, 5.0, 1.0, 0.4),
        ])
    if with_media:
        slots.append(_slot("member_intro_media", "photo_grid", 6.0, 3.9, 6.0, 1.8,
                           photoShape="rect", mediaFit="contain"))
    return {"templateKey": template_key, "background": {"type": "color", "value": "#FFFFFF"},
            "elements": [], "slots": slots}


def _partial_weekly_document():
    """Named Weekly slots without timer/business_type: takes the linked-Weekly renderer."""
    slots = [
        _slot("title", "title", 0.5, 0.2, 12, 0.8),
        _slot("photo", "photo_grid", 0.8, 1.5, 4.2, 4.4, photoShape="rect"),
        _slot("name", "names", 5.4, 1.8, 7, 0.8),
        _slot("category", "body", 5.4, 2.7, 7, 0.7),
        _slot("company", "body", 5.4, 3.5, 7, 0.7),
        _slot("next_presenter", "body", 0.5, 6.2, 12.333, 0.6),
        _slot("product_media", "photo_grid", 6, 4, 6, 1.8, photoShape="rect", mediaFit="contain"),
    ]
    return {"version": 1, "templateKey": "weekly_presentation", "slots": slots,
            "background": {"type": "color", "value": "#FFFFFF"}, "elements": []}


@pytest.fixture
def media(tmp_path, monkeypatch):
    from PIL import Image

    monkeypatch.setattr(templates_weekly, "_INTRO_CACHE_DIR", str(tmp_path / "cache"))
    portrait = tmp_path / "portrait.png"
    Image.new("RGB", (80, 100), "green").save(portrait)
    video = tmp_path / "products.mp4"
    subprocess.run(
        [FFMPEG, "-y", "-f", "lavfi", "-i", "color=c=red:s=160x90:d=1:r=10",
         "-pix_fmt", "yuv420p", str(video)],
        check=True, capture_output=True,
    )
    return {"photo": str(portrait), "video": str(video)}


def _member(media, *, intro, timer):
    data = {"member_id": "member-a", "name": "Sasha Patel", "business_type": "IT > Software",
            "company": "Acme", "photo": media["photo"], "timer": 2, "next_presenter": "Vipul P",
            "referrals": "3", "one_to_ones": "2", "ceus": "1"}
    if intro:
        data["productServiceVideo"] = media["video"]
    if timer:
        data["show_timer"] = True
    return data


# ---------------------------------------------------------------- assertions


NS = {"p": P_NS, "a": A_NS}


def _x(element, path):
    """XPath that works on python-pptx custom elements and plain lxml ones alike."""
    return etree._Element.xpath(element, path, namespaces=NS)


def _movies(slide):
    return [s for s in slide.shapes if s.shape_type == MSO_SHAPE_TYPE.MEDIA]


def _spids(timing, xpath):
    return sorted(_x(timing, xpath))


def _assert_one_node_per_movie(slide, expected_movies):
    """Exactly one media node and one auto-start playFrom(0) per movie shape."""
    movies = _movies(slide)
    assert len(movies) == expected_movies
    shape_ids = sorted(str(m.shape_id) for m in movies)
    timing = slide._element.find(qn("p:timing"))
    assert timing is not None
    # one cMediaNode per media shape, none pointing anywhere else
    assert _spids(timing, ".//p:cMediaNode/p:tgtEl/p:spTgt/@spid") == shape_ids
    # every playFrom(0) targets an existing movie, exactly once each
    commands = _x(timing, ".//p:cmd[@cmd='playFrom(0)']")
    assert sorted(_x(c, "./p:cBhvr/p:tgtEl/p:spTgt/@spid")[0] for c in commands) == shape_ids
    for command in commands:
        # still inside the main sequence and auto-started (delay 0, never a click)
        assert _x(command, "ancestor::p:cTn[@nodeType='mainSeq']")
        conds = _x(command, "ancestor::p:par/p:cTn/p:stCondLst/p:cond")
        assert conds and all(c.get("delay") == "0" and c.get("evt") is None for c in conds)
    # a hand-merged tree must still be a valid, uniquely numbered tree
    ids = _x(timing, ".//p:cTn/@id")
    assert len(ids) == len(set(ids))
    return movies, timing


def _assert_countdown_node(timing, movie):
    nodes = _x(timing, f".//p:cMediaNode[p:tgtEl/p:spTgt/@spid='{movie.shape_id}']")
    assert len(nodes) == 1
    assert nodes[0].get("showWhenStopped") == "1"
    assert nodes[0].get("vol") is None  # python-pptx's default vol=80000 node is gone


def _normalised(timing):
    """Canonical XML with ids and shape ids removed: structure only."""
    clone = copy.deepcopy(timing)
    for element in clone.iter():
        element.attrib.pop("id", None)
        if element.tag == qn("p:spTgt"):
            element.set("spid", "X")
    return etree.tostring(clone, method="c14n")


def _reference_single_movie_timing(media_video, tmp_path):
    """The established autoplay XML for one movie (what the July intro slides had)."""
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    movie = slide.shapes.add_movie(media_video, 0, 0, 914400, 914400, mime_type="video/mp4")
    _set_video_autoplay(slide, movie)
    reopened = _save_reopen(prs, tmp_path / "reference.pptx")  # same parser whitespace as the deck
    return reopened.slides[0]._element.find(qn("p:timing"))


def _save_reopen(prs, path):
    prs.save(path)
    return Presentation(path)


def _timer_movie(movies):
    return max(movies, key=lambda m: m.shape_id)  # the countdown is added after the intro


# ---------------------------------------------------------------- selected master


def test_selected_master_weekly_countdown_has_one_media_node(media, tmp_path):
    prs = Presentation(THEME_PATH)
    assert render_selected_member_master(prs, "weekly_presentation", _member(media, intro=False, timer=True),
                                         _master("weekly_presentation", False))
    slide = _save_reopen(prs, tmp_path / "w.pptx").slides[0]
    movies, timing = _assert_one_node_per_movie(slide, 1)
    _assert_countdown_node(timing, movies[0])


def test_selected_master_rnt_countdown_has_one_media_node(media, tmp_path):
    prs = Presentation(THEME_PATH)
    assert render_selected_member_master(prs, "referrals_testimonials", _member(media, intro=False, timer=True),
                                         _master("referrals_testimonials", False))
    slide = _save_reopen(prs, tmp_path / "r.pptx").slides[0]
    movies, timing = _assert_one_node_per_movie(slide, 1)
    _assert_countdown_node(timing, movies[0])


def test_selected_master_weekly_intro_and_countdown_have_one_node_each(media, tmp_path):
    prs = Presentation(THEME_PATH)
    assert render_selected_member_master(prs, "weekly_presentation", _member(media, intro=True, timer=True),
                                         _master("weekly_presentation", True))
    slide = _save_reopen(prs, tmp_path / "wi.pptx").slides[0]
    movies, timing = _assert_one_node_per_movie(slide, 2)
    countdown = _timer_movie(movies)
    intro = next(m for m in movies if m is not countdown)
    _assert_countdown_node(timing, countdown)
    # the intro keeps the established autoplay media node, unchanged by the dedupe
    intro_node = _x(timing, f".//p:cMediaNode[p:tgtEl/p:spTgt/@spid='{intro.shape_id}']")[0]
    assert intro_node.get("showWhenStopped") is None and intro_node.get("vol") is None
    assert _x(intro_node, "./p:cTn/p:stCondLst/p:cond/@delay") == ["0"]
    # one main sequence: intro first, countdown second, both auto-started
    sequences = _x(timing, ".//p:seq")
    assert len(sequences) == 1
    order = _x(sequences[0], ".//p:cmd[@cmd='playFrom(0)']/p:cBhvr/p:tgtEl/p:spTgt/@spid")
    assert order == [str(intro.shape_id), str(countdown.shape_id)]


def test_selected_master_weekly_intro_only_timing_is_the_established_autoplay_xml(media, tmp_path):
    """Apart from python-pptx's duplicate default node, intro timing is as before."""
    prs = Presentation(THEME_PATH)
    assert render_selected_member_master(prs, "weekly_presentation", _member(media, intro=True, timer=False),
                                         _master("weekly_presentation", True))
    slide = _save_reopen(prs, tmp_path / "wio.pptx").slides[0]
    _movies_, timing = _assert_one_node_per_movie(slide, 1)
    assert _normalised(timing) == _normalised(_reference_single_movie_timing(media["video"], tmp_path))


# ---------------------------------------------------------------- build_full_presentation


def _deck(template, data, layout, tmp_path):
    output = tmp_path / "deck.pptx"
    kwargs = {} if layout is None else {"resolved_layouts": {"origin": layout}}
    build_full_presentation(
        [{"template": template, "data": data, "_origin_id": "origin"}],
        output_path=str(output),
        chapter_id="chapter-a", kronos_chapter_id="reference-chapter", **kwargs,
    )
    return Presentation(str(output))


@pytest.mark.parametrize("layout_kind", ["selected-master", "linked-weekly", "legacy"])
@pytest.mark.parametrize("intro", [False, True], ids=["countdown-only", "intro-and-countdown"])
def test_full_presentation_weekly_has_one_media_node_per_movie(media, tmp_path, layout_kind, intro):
    layout = {"selected-master": lambda: _master("weekly_presentation", True),
              "linked-weekly": _partial_weekly_document,
              "legacy": lambda: None}[layout_kind]()
    data = _member(media, intro=intro, timer=True)
    if layout_kind == "legacy" and intro:
        data["video_path"] = media["video"]
    deck = _deck("weekly_presentation", data, layout, tmp_path)
    slide = deck.slides[0]
    expected = 2 if intro else 1
    movies, timing = _assert_one_node_per_movie(slide, expected)
    _assert_countdown_node(timing, _timer_movie(movies))
    if intro:
        order = _x(timing, ".//p:seq//p:cmd[@cmd='playFrom(0)']/p:cBhvr/p:tgtEl/p:spTgt/@spid")
        assert order == [str(m.shape_id) for m in sorted(movies, key=lambda m: m.shape_id)]


@pytest.mark.parametrize("layout_kind", ["selected-master", "legacy"])
def test_full_presentation_rnt_has_one_media_node(media, tmp_path, layout_kind):
    layout = _master("referrals_testimonials", False) if layout_kind == "selected-master" else None
    deck = _deck("referrals_testimonials", _member(media, intro=False, timer=True), layout, tmp_path)
    movies, timing = _assert_one_node_per_movie(deck.slides[0], 1)
    _assert_countdown_node(timing, movies[0])


def test_full_presentation_weekly_without_timer_or_intro_has_no_media_timing(media, tmp_path):
    deck = _deck("weekly_presentation", _member(media, intro=False, timer=False),
                 _master("weekly_presentation", False), tmp_path)
    slide = deck.slides[0]
    assert not _movies(slide)
    assert not _x(slide._element, ".//p:cMediaNode")


# ---------------------------------------------------------------- merge unit tests


def _slide_with_default_media_node(spid):
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    slide._element.append(etree.fromstring(f"""
<p:timing xmlns:p="{P_NS}"><p:tnLst><p:par>
  <p:cTn id="1" dur="indefinite" nodeType="tmRoot"><p:childTnLst>
    <p:video><p:cMediaNode vol="80000"><p:cTn id="2" fill="hold" display="0">
      <p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>
      <p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cMediaNode></p:video>
  </p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>"""))
    return slide


def _countdown_timing(spid):
    return etree.fromstring(f"""
<p:timing xmlns:p="{P_NS}"><p:tnLst><p:par>
  <p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>
    <p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>
      <p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>
        <p:par><p:cTn id="4" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>
          <p:cmd type="call" cmd="playFrom(0)"><p:cBhvr><p:cTn id="5" dur="1" fill="hold"/>
            <p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:cmd>
        </p:childTnLst></p:cTn></p:par>
      </p:childTnLst></p:cTn></p:par>
    </p:childTnLst></p:cTn></p:seq>
    <p:video><p:cMediaNode showWhenStopped="1"><p:cTn id="6" fill="hold" display="0">
      <p:stCondLst><p:cond delay="indefinite"/></p:stCondLst></p:cTn>
      <p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cMediaNode></p:video>
  </p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>""")


def test_merge_keeps_our_show_when_stopped_node_and_drops_the_default():
    slide = _slide_with_default_media_node(7)
    _merge_slide_timing(slide, _countdown_timing(7))
    timing = slide._element.find(qn("p:timing"))
    nodes = _x(timing, ".//p:cMediaNode")
    assert len(nodes) == 1 and nodes[0].get("showWhenStopped") == "1" and nodes[0].get("vol") is None
    assert len(_x(timing, ".//p:cmd[@cmd='playFrom(0)']")) == 1


def test_merge_is_idempotent():
    slide = _slide_with_default_media_node(7)
    _merge_slide_timing(slide, _countdown_timing(7))
    once = _normalised(slide._element.find(qn("p:timing")))
    _merge_slide_timing(slide, _countdown_timing(7))
    timing = slide._element.find(qn("p:timing"))
    assert _normalised(timing) == once
    assert len(_x(timing, ".//p:cMediaNode")) == 1
    assert len(_x(timing, ".//p:cmd[@cmd='playFrom(0)']")) == 1
    ids = _x(timing, ".//p:cTn/@id")
    assert len(ids) == len(set(ids))


def test_merge_leaves_other_movies_untouched():
    slide = _slide_with_default_media_node(5)
    _merge_slide_timing(slide, _countdown_timing(9))
    timing = slide._element.find(qn("p:timing"))
    by_spid = {_x(n, "./p:tgtEl/p:spTgt/@spid")[0]: n for n in _x(timing, ".//p:cMediaNode")}
    assert sorted(by_spid) == ["5", "9"]
    assert by_spid["5"].get("vol") == "80000" and by_spid["9"].get("showWhenStopped") == "1"


def test_dedupe_media_nodes_is_idempotent_and_prefers_show_when_stopped():
    slide = _slide_with_default_media_node(7)
    timing = slide._element.find(qn("p:timing"))
    ours = _x(_countdown_timing(7), ".//p:video")[0]
    _x(timing, ".//p:childTnLst")[0].append(ours)
    templates_weekly._dedupe_media_nodes(timing)
    first = etree.tostring(timing)
    templates_weekly._dedupe_media_nodes(timing)
    assert etree.tostring(timing) == first
    nodes = _x(timing, ".//p:cMediaNode")
    assert len(nodes) == 1 and nodes[0].get("showWhenStopped") == "1"
