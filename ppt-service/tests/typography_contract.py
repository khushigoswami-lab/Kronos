"""Bounded historical transitions, measured without production fitting code.

Frozen reference data stays immutable. Only an independently overflowing frame
may change type size; every other XML property and shape dimension stays exact.
"""
from copy import deepcopy

from lxml import etree
from pptx.oxml.ns import qn
from pptx.shapes.autoshape import Shape
from pptx.oxml import parse_xml

from test_k2_all_template_guard import independent_frame_check


def clone_shape(shape):
    # Standalone parsing retains the native namespace declarations that
    # deepcopy otherwise drops when they were inherited from the slide.
    return Shape(parse_xml(shape._element.xml), shape._parent)


def fits(shape, family="Arial"):
    sample = clone_shape(shape)  # python-pptx font getters can mutate XML
    try:
        independent_frame_check(sample.text_frame, sample.width, sample.height,
                                sample.text, family)
    except AssertionError:
        return False
    return True


def assert_fit(shape, family="Arial"):
    sample = clone_shape(shape)
    independent_frame_check(sample.text_frame, sample.width, sample.height,
                            sample.text, family)


def _tree(element):
    # Ignore indentation only; preserve element order, text and every attribute.
    return (element.tag, dict(element.attrib), element.text if element.text and element.text.strip() else None,
            tuple(_tree(child) for child in element))


def _typography_values(element):
    return [(node, "sz", int(node.get("sz"))) for node in element.iter()
            if node.tag in (qn("a:rPr"), qn("a:defRPr"), qn("a:endParaRPr")) and node.get("sz") is not None]


def _scaled_shape(shape, scale):
    sample = clone_shape(shape)
    for node, attr, value in _typography_values(sample._element):
        node.set(attr, str(round(value * scale)))
    for node in sample._element.iter(qn("a:spcPts")):
        node.set("val", str(round(int(node.get("val")) * scale)))
    sample.text_frame.word_wrap = True
    return sample


def assert_typography_transition(before, after, family="Arial"):
    """Exact identity for fitting frames; minimal uniform shrink for overflow.

    The independent real-font oracle defines the upper fit bound. Half a point
    plus 1% permits the production half-point search and italic/glyph reserve,
    while rejecting gratuitous shrinking. No XML-wide normalization is used.
    """
    assert (before.left, before.top, before.width, before.height) == (
        after.left, after.top, after.width, after.height), "changed text geometry"
    assert before.text == after.text, "lost/reordered text"
    assert_fit(after, family)
    if fits(before, family):
        assert before._element.xml == after._element.xml, "unnecessary change to fitting text"
        return
    old, new = deepcopy(before._element), deepcopy(after._element)
    old_sizes, new_sizes = _typography_values(old), _typography_values(new)
    assert old_sizes and len(old_sizes) == len(new_sizes), "changed explicit font structure"
    ceiling = max(value for _, _, value in old_sizes) / 100
    ratios = [new_value / old_value for (_, _, old_value), (_, _, new_value) in zip(old_sizes, new_sizes)]
    scale = min(ratios)
    assert 0 < scale < 1
    for (_, _, old_value), (_, _, new_value) in zip(old_sizes, new_sizes):
        assert new_value >= 100, "zero/tiny hidden text"
        assert abs(new_value - old_value * scale) <= 2, "changed relative run sizes"
    for node, attr, _ in old_sizes + new_sizes:
        node.attrib.pop(attr)
    old_spacing, new_spacing = list(old.iter(qn("a:spcPts"))), list(new.iter(qn("a:spcPts")))
    assert len(old_spacing) == len(new_spacing)
    for a, b in zip(old_spacing, new_spacing):
        assert abs(int(b.get("val")) - int(a.get("val")) * scale) <= 2
        a.attrib.pop("val")
        b.attrib.pop("val")
    # Only overflow may turn wrapping on. Keep insets, alignment and auto-fit.
    old_body, new_body = old.find(qn("p:txBody") + "/" + qn("a:bodyPr")), new.find(qn("p:txBody") + "/" + qn("a:bodyPr"))
    assert new_body.get("wrap") in (old_body.get("wrap"), "square")
    old_body.attrib.pop("wrap", None)
    new_body.attrib.pop("wrap", None)
    assert _tree(old) == _tree(new), "changed rich meaning, artwork or native XML structure"
    # Find the independently measured maximum, without calling a production fitter.
    low, high = 0.01, 1.0
    for _ in range(22):
        middle = (low + high) / 2
        if fits(_scaled_shape(before, middle), family):
            low = middle
        else:
            high = middle
    assert ceiling * (low - scale) <= .5 + ceiling * .01, "excessive typography shrink"


def historical_caption_shape(actual, record):
    """Recover frozen paragraphs on the exact, asserted original frame."""
    old = clone_shape(actual)
    body = old.text_frame._txBody
    for paragraph in list(body.findall(qn("a:p"))):
        body.remove(paragraph)
    for paragraph in record["paragraphs"]:
        body.append(etree.fromstring(paragraph))
    old.text_frame.word_wrap = record["wrap"]
    return old


def assert_caption_snapshot(raw, actual, expected, *, sponsor_footer=False, final_output=True):
    """Preserve all frozen records; permit only bounded typography/known footer repair."""
    from pptx import Presentation
    prs = Presentation(raw)
    assert len(actual) == len(expected) == len(prs.slides)
    if not final_output:
        # This fixture deliberately saves the shared engine BEFORE theme/title
        # and final fitting passes. Preserve its exact historical stage contract;
        # final multi-person generation is independently exercised below.
        assert actual == expected
        return
    for slide, new_slide, old_slide in zip(prs.slides, actual, expected):
        assert len(slide.shapes) == len(new_slide) == len(old_slide)
        for shape, new, frozen in zip(slide.shapes, new_slide, old_slide):
            old = deepcopy(frozen)
            if sponsor_footer and new.get("box") != old.get("box"):
                # These exact legacy sponsor captions were below the 6.41in
                # footer. Move text alone into the free span beside the photo.
                transitions = {
                    (2286000, 5943600, 7619695, 457200): [7589520, 3840480, 4144975, 457200],
                    (2286000, 6309360, 7619695, 457200): [7589520, 4663440, 4144975, 457200],
                }
                assert old["type"] == 17 and old.get("text") in ("Alex Reed 1", "Acorn Studio")
                assert new["box"] == transitions[tuple(old["box"])]
                assert old["box"][1] >= 6.41 * 914400
                old["box"] = new["box"]
            assert {k: v for k, v in new.items() if k not in ("paragraphs", "wrap")} == {
                k: v for k, v in old.items() if k not in ("paragraphs", "wrap")}, "changed content/photo/frame"
            if shape.has_text_frame and shape.text:
                before = historical_caption_shape(shape, old)
                if new["paragraphs"] == old["paragraphs"]:
                    assert new["wrap"] == old["wrap"]
                    assert_fit(shape)
                else:
                    assert_typography_transition(before, shape)
                assert 0 <= shape.left and shape.left + shape.width <= prs.slide_width + 2
                assert 0 <= shape.top and shape.top + shape.height <= prs.slide_height + 2
                if final_output:
                    assert_final_footer_clear(slide, shape)
            else:
                assert new == old


def assert_final_footer_clear(slide, shape):
    """Measure the footer actually serialized in this final layout.

    BASE_LAYOUT fixtures with no chrome assets intentionally have plain-white
    layouts. Never borrow another deck's diagonal artwork. The standalone
    standard-engine snapshot is taken before final theme/chrome controls; its
    final-output coverage is supplied by the actual multi-person builder tests.
    """
    for owner in (slide, slide.slide_layout, slide.slide_layout.slide_master):
        for artwork in owner.shapes:
            if artwork.shape_type == 13 and artwork.left == 0 and artwork.top > 5 * 914400:
                if shape.left < artwork.left + artwork.width and shape.left + shape.width > artwork.left:
                    assert shape.top + shape.height <= artwork.top + 2, "actual footer collision"
