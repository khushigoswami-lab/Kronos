"""SYNTHETIC parser-span regression; no private presentation input."""
import io
import sys
from pathlib import Path
from zipfile import ZipFile

import pytest
from lxml import etree
from pptx import Presentation
from pptx.oxml import parse_xml
from pptx.util import Inches

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from rnt_swap import A_TEXT, _patch_text_xml, swap_rnt_numbers

SOURCE = Path(__file__).resolve().parents[2] / "tests/fixtures/k4/synthetic-rnt.pptx"


def _input(variant):
    if variant == "benign":
        return SOURCE.read_bytes()
    deck = Presentation(SOURCE)
    empty = deck.slides[0].shapes.add_textbox(Inches(1), Inches(6), Inches(1), Inches(.3))
    empty.text_frame.paragraphs[0].add_run().text = ""
    stream = io.BytesIO()
    deck.save(stream)
    output = io.BytesIO()
    with ZipFile(stream) as source, ZipFile(output, "w") as target:
        for info in source.infolist():
            raw = source.read(info)
            if info.filename == "ppt/slides/slide1.xml":
                raw = raw.replace(b"<a:t></a:t>", b"<a:t/>")
                assert b"<a:t/>" in raw
                if variant == "combined":
                    raw = raw.replace(b"<a:t>QA Synthetic 01", b"<!--<a:t>inert comment</a:t>--><a:t>QA Synthetic 01", 1)
                elif variant == "cdata":
                    raw = raw.replace(b"<a:t>1</a:t>", b"<a:t><![CDATA[1]]></a:t>", 1)
                elif variant == "attribute":
                    raw = raw.replace(b"<a:t>1</a:t>", b'<a:t xml:space="preserve" data-synthetic="x>y">1</a:t>', 1)
                elif variant == "prefix":
                    raw = raw.replace(b"xmlns:a=", b"xmlns:drawing=").replace(b"<a:", b"<drawing:").replace(b"</a:", b"</drawing:")
                elif variant == "utf8-bom":
                    raw = b"\xef\xbb\xbf" + raw
                elif variant == "indented-timer":
                    assert b"<p:timing" not in raw
                    raw = raw.replace(b"</p:sld>", b'''<p:timing>
  <p:tnLst>
    <p:par>
      <p:cTn id="100" dur="15000"/>
    </p:par>
  </p:tnLst>
</p:timing></p:sld>''', 1)
            target.writestr(info, raw)
    return output.getvalue()


@pytest.mark.parametrize("variant", ["combined", "benign", "cdata", "attribute", "prefix", "utf8-bom", "indented-timer"])
def test_actual_deck_preserves_names_labels_media_and_only_patches_metrics(tmp_path, variant):
    raw = _input(variant)
    output = tmp_path / f"synthetic-{variant}.pptx"
    result = swap_rnt_numbers(io.BytesIO(raw), {"QA Synthetic 01": {"oneToOnes": 10, "referrals": 20, "ceus": 30}}, output)
    assert result["swapped"] == ["QA Synthetic 01"]
    with ZipFile(io.BytesIO(raw)) as before, ZipFile(output) as after:
        assert before.namelist() == after.namelist()
        assert before.comment == after.comment
        for name in before.namelist():
            a, b = before.read(name), after.read(name)
            for attr in ("date_time", "compress_type", "external_attr", "internal_attr", "create_system", "extra", "comment"):
                assert getattr(before.getinfo(name), attr) == getattr(after.getinfo(name), attr)
            if name != "ppt/slides/slide1.xml":
                assert a == b, name
                continue
            x, y = etree.fromstring(a), etree.fromstring(b)
            old, new = list(x.iter(A_TEXT)), list(y.iter(A_TEXT))
            assert len(old) == len(new)
            changes = [(u, v) for u, v in zip(old, new) if u.text != v.text]
            assert [(u.text, v.text) for u, v in changes] == [("1", "10"), ("2", "20"), ("3", "30")]
            assert "QA Synthetic 01" in [n.text for n in new]
            assert {"1-2-1s", "Referrals", "CEUs"} <= {n.text for n in new}
            # Independently construct the expected byte delta from these known
            # synthetic fixtures; even unused namespace/whitespace bytes stay.
            prefix = b"drawing" if variant == "prefix" else b"a"
            expected = a
            for value, target in [(b"1", b"10"), (b"2", b"20"), (b"3", b"30")]:
                if value == b"1" and variant == "cdata":
                    expected = expected.replace(b"<![CDATA[1]]>", b"10", 1)
                elif value == b"1" and variant == "attribute":
                    expected = expected.replace(b'data-synthetic="x>y">1</a:t>', b'data-synthetic="x>y">10</a:t>', 1)
                else:
                    expected = expected.replace(b"<" + prefix + b":t>" + value + b"</" + prefix + b":t>", b"<" + prefix + b":t>" + target + b"</" + prefix + b":t>", 1)
            assert b == expected, "Only the three intended numeric byte spans may change"
            for u, v in changes:
                v.text = u.text
            assert etree.tostring(x, method="c14n") == etree.tostring(y, method="c14n")


def test_patch_verifies_whole_intended_tree_before_returning_success():
    raw = b'<r xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:t>1</a:t></r>'
    intended = etree.fromstring(raw)
    intended[0].text = "10"
    intended.set("unexpected", "structural edit")
    with pytest.raises(ValueError, match="intended|structure|tree"):
        _patch_text_xml(raw, intended)


@pytest.mark.parametrize("encoding", ["UTF-16", "ISO-8859-1"])
def test_unsupported_encoding_fails_closed(encoding):
    raw = f'<?xml version="1.0" encoding="{encoding}"?><r xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:t>1</a:t></r>'.encode(encoding)
    intended = etree.fromstring(raw)
    intended[0].text = "10"
    with pytest.raises(ValueError, match="encoding|UTF"):
        _patch_text_xml(raw, intended)


def test_empty_text_can_be_expanded_without_changing_neighbors():
    raw = b'<r xmlns:d="http://schemas.openxmlformats.org/drawingml/2006/main"><!--<d:t>comment</d:t>--><d:t data-synthetic="x>y"/><d:t>keep</d:t></r>'
    intended = etree.fromstring(raw)
    list(intended.iter(A_TEXT))[0].text = "10 & 20"
    patched = _patch_text_xml(raw, intended)
    assert b'<!--<d:t>comment</d:t>-->' in patched
    assert b'<d:t>keep</d:t>' in patched
    assert etree.tostring(etree.fromstring(patched), method="c14n") == etree.tostring(intended, method="c14n")


INDENTED_XML = b'''<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><a:t>1</a:t><a:t>keep</a:t></p:cSld><p:timing>
  <p:tnLst>
    <p:par><p:cTn id="100" dur="15000"/></p:par>
  </p:tnLst>
</p:timing></p:sld>'''


def test_patch_keeps_original_timer_indentation_despite_pptx_parser_baseline():
    intended = parse_xml(INDENTED_XML)
    assert etree.tostring(etree.fromstring(INDENTED_XML), method="c14n") != etree.tostring(intended, method="c14n")
    assert _patch_text_xml(INDENTED_XML, intended) == INDENTED_XML
    list(intended.iter(A_TEXT))[0].text = "10"
    assert _patch_text_xml(INDENTED_XML, intended) == INDENTED_XML.replace(b"<a:t>1</a:t>", b"<a:t>10</a:t>", 1)


@pytest.mark.parametrize("unexpected", ["root-attribute", "text-attribute", "comment", "timer-text", "timer-tail", "blank-tail", "duration", "namespace", "order", "text-count"])
def test_parser_baseline_still_rejects_every_unexpected_tree_edit(unexpected):
    intended = parse_xml(INDENTED_XML)
    text = list(intended.iter(A_TEXT))[0]
    text.text = "10"
    timer = intended[-1]
    if unexpected == "root-attribute":
        intended.set("unexpected", "edit")
    elif unexpected == "text-attribute":
        text.set("unexpected", "edit")
    elif unexpected == "comment":
        timer.append(etree.Comment("unexpected"))
    elif unexpected == "timer-text":
        timer.text = "unexpected"
    elif unexpected == "timer-tail":
        timer.tail = "unexpected"
    elif unexpected == "blank-tail":
        # This blank node was added AFTER parsing. A normalized final compare
        # would conceal the edit; the semantic expectation must reject it.
        timer[0].tail = "\n  "
    elif unexpected == "duration":
        timer[0][0][0].set("dur", "30000")
    elif unexpected == "namespace":
        timer[0].tag = "{urn:unexpected}tnLst"
    elif unexpected == "order":
        intended.insert(0, timer)
    elif unexpected == "text-count":
        text.getparent().remove(text)
    with pytest.raises(ValueError, match="intended|structure|tree"):
        _patch_text_xml(INDENTED_XML, intended)
