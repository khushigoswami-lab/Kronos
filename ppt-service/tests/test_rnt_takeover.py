"""SYNTHETIC K4 regressions. REAL standalone receipts remain outside CI fixtures."""
import copy
import hashlib
import io
import json
import os
import runpy
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

import pytest
import pptx
from lxml import etree
from pptx import Presentation

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from rnt_swap import swap_rnt_numbers
from rnt_package import validate_pptx_bytes

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "tests/fixtures/k4/synthetic-rnt.pptx"
SOURCE_SHA = "e31499d74cc456407f0cff477a194bbdbcd0cf9d791f699ef89bfa37f6f07203"
NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}


def _assert_reconstructed_package(expected, actual):
    # Deflate bytes depend on the Python/zlib build. Compare every decompressed
    # part exactly, without weakening XML, names, metrics or media to semantics.
    with ZipFile(io.BytesIO(expected)) as before, ZipFile(io.BytesIO(actual)) as after:
        for archive in (before, after):
            names = archive.namelist()
            assert len(names) == len(set(names)), "Duplicate package part"
        assert set(before.namelist()) == set(after.namelist()), "Package part inventory changed"
        assert before.comment == after.comment
        for name in before.namelist():
            assert before.read(name) == after.read(name), f"Package part bytes changed: {name}"


def _repacked_fixture(*, compression=ZIP_DEFLATED, reverse=False, mutation=None):
    output = io.BytesIO()
    with ZipFile(SOURCE) as source, ZipFile(output, "w", compression=compression, compresslevel=1) as target:
        parts = [(item.filename, source.read(item)) for item in source.infolist()]
        if mutation is not None:
            parts = mutation(parts)
        for name, raw in reversed(parts) if reverse else parts:
            item = copy.copy(source.getinfo(name)) if name in source.namelist() else name
            target.writestr(item, raw, compress_type=compression, compresslevel=1)
    return output.getvalue()


@pytest.mark.parametrize("compression,reverse", [(ZIP_STORED, False), (ZIP_DEFLATED, False), (ZIP_DEFLATED, True)])
def test_fixture_reconstruction_accepts_different_zip_encoding(compression, reverse):
    rebuilt = _repacked_fixture(compression=compression, reverse=reverse)
    assert rebuilt != SOURCE.read_bytes(), "Control must exercise different ZIP bytes"
    _assert_reconstructed_package(SOURCE.read_bytes(), rebuilt)


@pytest.mark.parametrize("mutation", ["member-name", "metric", "media", "missing-part", "extra-part", "duplicate-part", "non-stat-xml"])
def test_fixture_reconstruction_rejects_changed_or_missing_content(mutation):
    def mutate(parts):
        if mutation == "missing-part":
            return parts[1:]
        if mutation == "extra-part":
            return parts + [("unexpected-private-artifact.bin", b"synthetic forbidden extra")]
        if mutation == "duplicate-part":
            return parts + [parts[0]]
        name = "ppt/media/synthetic-timer-1.mp4" if mutation == "media" else "ppt/slides/slide1.xml"
        changed = []
        for part, raw in parts:
            if part == name:
                if mutation == "member-name":
                    replacement = raw.replace(b"QA Synthetic 01", b"QA Altered 01")
                elif mutation == "metric":
                    replacement = raw.replace(b"<a:t>1</a:t>", b"<a:t>999</a:t>", 1)
                elif mutation == "non-stat-xml":
                    replacement = raw.replace(b'<p:cSld>', b'<p:cSld name="changed">', 1)
                else:
                    replacement = raw + b" altered synthetic media"
                assert replacement != raw, "Mutation control must change content"
                raw = replacement
            changed.append((part, raw))
        return changed

    if mutation == "duplicate-part":
        with pytest.warns(UserWarning, match="Duplicate name"):
            rebuilt = _repacked_fixture(mutation=mutate)
    else:
        rebuilt = _repacked_fixture(mutation=mutate)
    with pytest.raises(AssertionError):
        _assert_reconstructed_package(SOURCE.read_bytes(), rebuilt)


def test_synthetic_generator_can_read_only_the_installed_default_template():
    # Compile the public generator before enabling the guard; execute both its
    # top-level code and generate() under an audit hook. No private/repo fixture
    # input is allowed, including the committed PPTX used by the comparator.
    generator = SOURCE.with_name("generate-synthetic-rnt.py")
    code = compile(generator.read_bytes(), str(generator), "exec")
    template = (Path(pptx.__file__).parent / "templates/default.pptx").resolve()
    reads = []
    active = True

    def guard(event, args):
        if active and event == "open":
            path, mode, flags = args
            assert isinstance(path, (str, bytes)), "Generator opened a file descriptor"
            opened = Path(path.decode() if isinstance(path, bytes) else path).resolve()
            assert opened == template, "Generator attempted a non-template filesystem input"
            write_flags = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND
            assert mode == "r" and not flags & write_flags, "Generator attempted a filesystem write"
            reads.append(opened)

    sys.addaudithook(guard)
    try:
        namespace = {"__name__": "synthetic_fixture", "__file__": str(generator)}
        exec(code, namespace)
        rebuilt = namespace["generate"]()
    finally:
        # Audit hooks cannot be removed; disable this one for subsequent tests.
        active = False
    assert reads and set(reads) == {template}
    _assert_reconstructed_package(SOURCE.read_bytes(), rebuilt)


def _synthetic_names(raw):
    prs = Presentation(io.BytesIO(raw))
    names = []
    for slide in prs.slides:
        shapes = [s for s in slide.shapes if s.has_text_frame]
        stat_shapes = [s for s in shapes if len(s.text_frame.paragraphs) == 2 and s.text_frame.paragraphs[-1].text.strip() in {"1-2-1s", "Referrals", "CEUs"}]
        if len(stat_shapes) != 3:
            continue
        candidates = [s for s in shapes if s not in stat_shapes and s.text_frame.paragraphs[0].font.bold and "testimonials" not in s.text_frame.text.lower() and s.top < min(x.top for x in stat_shapes)]
        candidates.sort(key=lambda s: s.top)
        if len(candidates) != 1:
            raise AssertionError("Fixture member-name structure is ambiguous")
        names.append(candidates[0].text_frame.text.strip())
    return names


def test_synthetic_package_changes_only_three_text_nodes_and_keeps_every_other_part(tmp_path):
    raw = SOURCE.read_bytes()
    assert hashlib.sha256(raw).hexdigest() == SOURCE_SHA
    # Rebuild from source in-process, proving no private artifact is a hidden input.
    generate = runpy.run_path(str(SOURCE.with_name("generate-synthetic-rnt.py")))["generate"]
    _assert_reconstructed_package(raw, generate())
    validate_pptx_bytes(raw)
    names = _synthetic_names(raw)
    assert len(names) > 2
    assert names == ["QA Synthetic 01", "QA Synthetic 02", "QA Synthetic 03"]
    unique = next(n for n in names if names.count(n) == 1)
    out = tmp_path / "result.pptx"
    result = swap_rnt_numbers(io.BytesIO(raw), {unique: {"oneToOnes": 71, "referrals": 72, "ceus": 73}}, out)
    assert result["swapped"] == [unique], "Expected one synthetic-deck match"
    changed = 0
    media = 0
    with ZipFile(io.BytesIO(raw)) as before, ZipFile(out) as after:
        assert before.namelist() == after.namelist()
        assert before.comment == after.comment
        assert len([n for n in before.namelist() if n.endswith('.mp4')]) == 6
        for name in before.namelist():
            a, b = before.read(name), after.read(name)
            ia, ib = before.getinfo(name), after.getinfo(name)
            for attribute in ('date_time', 'compress_type', 'external_attr', 'internal_attr', 'create_system', 'extra', 'comment'):
                assert getattr(ia, attribute) == getattr(ib, attribute), (name, attribute)
            if name.startswith("ppt/media/"):
                media += 1
                assert a == b, "Synthetic media bytes changed"
            if a == b:
                continue
            changed += 1
            assert name.startswith("ppt/slides/slide") and name.endswith(".xml")
            x, y = etree.fromstring(a), etree.fromstring(b)
            ta, tb = x.findall(".//a:t", NS), y.findall(".//a:t", NS)
            assert len(ta) == len(tb)
            differences = [(u, v) for u, v in zip(ta, tb) if u.text != v.text]
            assert len(differences) == 3
            assert sorted(v.text for _, v in differences) == ["71", "72", "73"]
            for u, v in differences:
                v.text = u.text
            assert etree.tostring(x) == etree.tostring(y), "Non-stat XML changed"
    assert changed == 1 and media > 6
    assert hashlib.sha256(SOURCE.read_bytes()).hexdigest() == SOURCE_SHA


def test_missing_report_name_is_not_found_not_unchanged(tmp_path):
    output = tmp_path / "miss.pptx"
    result = swap_rnt_numbers(io.BytesIO(SOURCE.read_bytes()), {"Synthetic Misspelled Person": {"oneToOnes": 1, "referrals": 2, "ceus": 3}}, output)
    assert "Synthetic Misspelled Person" in result["notFound"]
    assert not result["swapped"]
    with ZipFile(SOURCE) as a, ZipFile(output) as b:
        assert all(a.read(n) == b.read(n) for n in a.namelist())


@pytest.mark.parametrize("stats", [[], None, {"Synthetic": {"oneToOnes": -1}}, {"Synthetic": {"ceus": True}}, {"Synthetic": {"referrals": "<xml>"}}])
def test_invalid_payload_is_rejected(stats):
    with pytest.raises(ValueError):
        swap_rnt_numbers(io.BytesIO(SOURCE.read_bytes()), stats)


def test_actual_route_refuses_disk_path_input():
    from app import app
    response = app.test_client().post("/rnt-swap", json={"path": str(SOURCE), "stats": {}})
    assert response.status_code == 400


def test_actual_route_returns_synthetic_deck_as_private_response_not_static_url():
    from app import app
    response = app.test_client().post("/rnt-swap", data={"file": (io.BytesIO(SOURCE.read_bytes()), "deck.pptx"), "stats": json.dumps({})}, content_type="multipart/form-data")
    assert response.status_code == 200
    assert response.mimetype == "application/vnd.openxmlformats-officedocument.presentationml.presentation"
    assert response.headers.get("Cache-Control") == "private, no-store"
    assert "X-Rnt-Swap-Summary" in response.headers


@pytest.mark.parametrize("name", ["traversal", "duplicate", "bomb", "missing-part", "doctype", "external-file", "corrupt"])
def test_package_rejects_unsafe_archives(name):
    with pytest.raises(ValueError):
        validate_pptx_bytes((ROOT / f"tests/fixtures/k4/{name}.pptx").read_bytes())


def test_synthetic_deck_duplicate_names_remain_unchanged(tmp_path):
    raw = SOURCE.read_bytes()
    names = _synthetic_names(raw)
    copied = tmp_path / "duplicate-synthetic.pptx"
    changed = False
    with ZipFile(io.BytesIO(raw)) as a, ZipFile(copied, "w") as b:
        for item in a.infolist():
            data = a.read(item)
            if item.filename.startswith("ppt/slides/slide") and item.filename.endswith(".xml"):
                xml = etree.fromstring(data)
                nodes = xml.findall(".//a:t", NS)
                for node in nodes if {"1-2-1s", "Referrals", "CEUs"} <= {n.text for n in nodes} else []:
                    run_props = node.getparent().find("a:rPr", NS)
                    if node.text == names[1] and run_props is not None and run_props.get("b") == "1" and not changed:
                        node.text = names[0]
                        data = etree.tostring(xml)
                        changed = True
                        break
            b.writestr(item, data)
    assert changed
    output = tmp_path / "duplicate-output.pptx"
    result = swap_rnt_numbers(copied, {names[0]: {"oneToOnes": 71, "referrals": 72, "ceus": 73}}, output)
    assert len(result["duplicates"]) == 1
    assert len(result["swapped"]) == 0
    with ZipFile(copied) as a, ZipFile(output) as b:
        assert all(a.read(n) == b.read(n) for n in a.namelist())


@pytest.mark.parametrize("payload", [b"%PDF-1.4 renamed", b"PK\x03\x04" + b"0" * 8000])
def test_actual_route_rejects_renamed_pdf_and_fake_zip(payload):
    from app import app
    response = app.test_client().post("/rnt-swap", data={"file": (io.BytesIO(payload), "deck.pptx"), "stats": "{}"})
    assert response.status_code == 400


def test_legacy_static_rnt_artifacts_cannot_bypass_chapter_download_ownership():
    import uuid
    from app import app, DOWNLOADS_DIR
    filename = f"Rnt_Swapped_{uuid.uuid4().hex}.pptx"
    output = Path(DOWNLOADS_DIR) / filename
    with output.open("xb") as stream:
        stream.write(b"synthetic old private result")
    try:
        assert app.test_client().get(f"/static/downloads/{filename}").status_code == 404
    finally:
        output.unlink()
