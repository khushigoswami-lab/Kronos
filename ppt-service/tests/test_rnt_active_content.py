"""Inert synthetic OPC fixtures: no executable payload, no payload execution."""
import io
import sys
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

import pytest
from lxml import etree
from pptx import Presentation
from pptx.util import Inches

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from rnt_package import validate_pptx_bytes
from rnt_swap import swap_rnt_numbers

ROOT = Path(__file__).resolve().parents[2]
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
CT = "http://schemas.openxmlformats.org/package/2006/content-types"
P = "http://schemas.openxmlformats.org/presentationml/2006/main"


def relocated_package(signal):
    """Each signal is independently sufficient; part names carry no warning."""
    if signal == "relocated-ole":
        # A genuine synthetic OLE shape whose embedded bytes are harmless text.
        # Creating/serializing the shape never opens or executes the object.
        deck = Presentation()
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        slide.shapes.add_ole_object(io.BytesIO(b"INERT SYNTHETIC OBJECT"), "Synthetic.Inert", Inches(1), Inches(1))
        stream = io.BytesIO()
        deck.save(stream)
        with ZipFile(stream) as source:
            entries = {name: source.read(name) for name in source.namelist()}
        embedded = next(name for name in entries if name.startswith("ppt/embeddings/"))
        entries["ppt/media/synthetic-object.bin"] = entries.pop(embedded)
        for name, data in list(entries.items()):
            if name.endswith(".rels"):
                entries[name] = data.replace(("../embeddings/" + embedded.rsplit("/", 1)[-1]).encode(), b"../media/synthetic-object.bin")
            elif name == "[Content_Types].xml":
                entries[name] = data.replace(("/" + embedded).encode(), b"/ppt/media/synthetic-object.bin")
        output = io.BytesIO()
        with ZipFile(output, "w", ZIP_DEFLATED) as archive:
            for name, data in entries.items():
                archive.writestr(name, data)
        return output.getvalue()
    with ZipFile(ROOT / "tests/fixtures/k4/valid.pptx") as source:
        entries = {name: source.read(name) for name in source.namelist()}
    part = "ppt/media/synthetic-object.bin"
    entries[part] = b"INERT SYNTHETIC OBJECT; NO EXECUTABLE CONTENT"
    content = etree.fromstring(entries["[Content_Types].xml"])
    content_type = {
        "ole-content-type": "application/vnd.openxmlformats-officedocument.oleObject",
        "activex-content-type": "application/vnd.ms-office.activeX+xml",
        "macro-content-type": "application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml",
        "relocated-xml": "application/xml",
        "relocated-relationship-xml": "application/vnd.openxmlformats-package.relationships+xml",
    }.get(signal, "application/octet-stream")
    etree.SubElement(content, f"{{{CT}}}Override", PartName="/" + part, ContentType=content_type)
    entries["[Content_Types].xml"] = etree.tostring(content)
    if signal == "encoded-ole-type":
        entries["[Content_Types].xml"] = entries["[Content_Types].xml"].replace(b"application/octet-stream", b"application/vnd.openxmlformats-officedocument.ole&#79;bject")
    if signal == "relocated-xml":
        entries[part] = f'<é:oleObj xmlns:é="{P}"/>'.encode()
    if signal == "relocated-relationship-xml":
        entries[part] = f'<Relationships xmlns="{REL}"><Relationship Id="synthetic" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject" Target="synthetic-object.bin"/></Relationships>'.encode()
    rels = etree.fromstring(entries["ppt/_rels/presentation.xml.rels"])
    rel_type = {
        "ole-relationship": "http://schemas.openxmlformats.org/officeDocument/2006/relationships/oleObject",
        "control-relationship": "http://schemas.openxmlformats.org/officeDocument/2006/relationships/control",
        "vba-relationship": "http://schemas.microsoft.com/office/2006/relationships/vbaProject",
    }.get(signal, "http://schemas.openxmlformats.org/officeDocument/2006/relationships/package")
    etree.SubElement(rels, f"{{{REL}}}Relationship", Id="syntheticActive", Type=rel_type, Target="media/synthetic-object.bin")
    entries["ppt/_rels/presentation.xml.rels"] = etree.tostring(rels)
    if signal in {"ole-element", "control-element"}:
        slide = etree.fromstring(entries["ppt/presentation.xml"])
        etree.SubElement(slide, f"{{{P}}}{'control' if signal == 'control-element' else 'oleObj'}")
        entries["ppt/presentation.xml"] = etree.tostring(slide)
    result = io.BytesIO()
    with ZipFile(result, "w", ZIP_DEFLATED) as archive:
        for name, data in entries.items():
            archive.writestr(name, data)
    return result.getvalue()


@pytest.mark.parametrize("signal", [
    "relocated-ole", "ole-content-type", "activex-content-type", "macro-content-type",
    "ole-relationship", "control-relationship", "vba-relationship", "ole-element", "control-element",
    "encoded-ole-type", "relocated-xml", "relocated-relationship-xml",
])
def test_rejects_active_semantics_regardless_of_part_name(signal, tmp_path):
    raw = relocated_package(signal)
    with pytest.raises(ValueError, match="Active"):
        validate_pptx_bytes(raw)
    output = tmp_path / "refused.pptx"
    with pytest.raises(ValueError, match="Active"):
        swap_rnt_numbers(io.BytesIO(raw), {}, output)
    assert not output.exists()


def test_inert_generic_package_relationship_remains_supported():
    validate_pptx_bytes(relocated_package("legitimate-package"))


if __name__ == "__main__":
    for signal in ["relocated-ole", "ole-content-type", "activex-content-type", "macro-content-type",
                   "ole-relationship", "control-relationship", "vba-relationship", "ole-element", "control-element",
                   "encoded-ole-type", "relocated-xml", "relocated-relationship-xml", "legitimate-package"]:
        (ROOT / f"tests/fixtures/k4/{signal}.pptx").write_bytes(relocated_package(signal))
