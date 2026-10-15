"""Contract test verifying external_pptx slides and ZIP bundle packaging.

SC1: A slide with an uploaded .pptx launches it in slideshow from the extracted ZIP.
OOXML specifies an External hyperlink relationship targeting ./presentations/<slug>.pptx
with action="ppaction://hlinkpres".
SC2: A slide with nothing uploaded shows "No presentation uploaded" and no hyperlink.
SC3: Verified end-to-end via publish_bundle and OOXML inspection.
"""

from pathlib import Path
from zipfile import ZipFile
import os
import sys

from lxml import etree
from pptx import Presentation

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from theme import THEME_PATH, GRAY
from templates_content import build_external_pptx_slide
from ppt_jobs.bundle import publish_bundle
from ppt_jobs.models import ExternalAttachment


def test_external_pptx_zip_contract_with_attachment(tmp_path: Path):
    """Slide with uploaded .pptx bundles into ZIP and contains valid OOXML launch action."""
    target_rel = "./presentations/presentation-1.pptx"
    zip_member = "presentations/presentation-1.pptx"

    # 1. Build main deck with external_pptx slide
    prs = Presentation(THEME_PATH) if THEME_PATH else Presentation()
    build_external_pptx_slide(
        prs,
        {
            "title": "Speaker Feature Presentation",
            "pptx_rel_target": target_rel,
        },
    )
    main_pptx_path = tmp_path / "main.pptx"
    prs.save(main_pptx_path)

    # 2. Create the attachment file under an allowed root
    mounted_dir = tmp_path / "uploads"
    mounted_dir.mkdir(parents=True, exist_ok=True)
    attached_file = mounted_dir / "speaker_presentation.pptx"
    child = Presentation()
    child.slides.add_slide(child.slide_layouts[6])
    child.save(attached_file)

    attachment = ExternalAttachment(
        member_name=zip_member,
        source_path=str(attached_file),
        size=attached_file.stat().st_size,
        mtime_ns=attached_file.stat().st_mtime_ns,
    )

    # 3. Publish bundle into downloads directory
    downloads_dir = tmp_path / "downloads"
    artifact = publish_bundle(
        "job-external-deck",
        main_pptx_path,
        [attachment],
        downloads_dir,
        allowed_attachment_roots=[mounted_dir],
    )

    # 4. Verify ZIP archive contract
    assert artifact.path.is_file()
    with ZipFile(artifact.path, "r") as archive:
        namelist = archive.namelist()
        assert "main.pptx" in namelist
        assert zip_member in namelist
        assert archive.read(zip_member) == attached_file.read_bytes()

        # Extract main.pptx from ZIP and inspect OOXML rels and slide XML
        main_bytes = archive.read("main.pptx")
        temp_main = tmp_path / "extracted_main.pptx"
        temp_main.write_bytes(main_bytes)

    with ZipFile(temp_main, "r") as deck_archive:
        rels = etree.fromstring(deck_archive.read("ppt/slides/_rels/slide1.xml.rels"))
        slide_xml = etree.fromstring(deck_archive.read("ppt/slides/slide1.xml"))

    hyperlinks = [
        rel for rel in rels
        if rel.get("Type", "").endswith("/hyperlink")
    ]
    assert len(hyperlinks) == 1, f"Expected 1 hyperlink relation, found {len(hyperlinks)}"
    rel = hyperlinks[0]
    assert rel.get("Target") == target_rel
    assert rel.get("TargetMode") == "External"

    # Verify matching action="ppaction://hlinkpres" on the button shape
    hlink_clicks = slide_xml.xpath(
        ".//a:hlinkClick",
        namespaces={"a": "http://schemas.openxmlformats.org/drawingml/2006/main"},
    )
    assert len(hlink_clicks) >= 1
    matching_clicks = [c for c in hlink_clicks if c.get("action") == "ppaction://hlinkpres"]
    assert len(matching_clicks) == 1
    assert matching_clicks[0].attrib.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id") == rel.get("Id")


def test_external_pptx_empty_state_no_broken_button(tmp_path: Path):
    """Slide with nothing uploaded shows clear 'No presentation uploaded' and no dead hyperlink."""
    prs = Presentation(THEME_PATH) if THEME_PATH else Presentation()
    slide = build_external_pptx_slide(
        prs,
        {
            "title": "Unconfigured Presentation",
            # No pptx_rel_target
        },
    )
    output = tmp_path / "empty_external.pptx"
    prs.save(output)

    with ZipFile(output, "r") as archive:
        # Check if slide rels exist and contain no external presentation hyperlink
        try:
            rels_raw = archive.read("ppt/slides/_rels/slide1.xml.rels")
            rels = etree.fromstring(rels_raw)
            hlinks = [
                rel for rel in rels
                if rel.get("Type", "").endswith("/hyperlink") and rel.get("TargetMode") == "External"
            ]
            assert len(hlinks) == 0, f"Found unexpected external hyperlinks: {hlinks}"
        except KeyError:
            # No rels file at all means no links, which is also valid
            pass

        slide_xml = etree.fromstring(archive.read("ppt/slides/slide1.xml"))
        hlink_clicks = slide_xml.xpath(
            ".//a:hlinkClick",
            namespaces={"a": "http://schemas.openxmlformats.org/drawingml/2006/main"},
        )
        assert len(hlink_clicks) == 0

    assert not any(s.has_text_frame and "Start Presentation" in s.text for s in slide.shapes)
    # Verify button text is "No presentation uploaded"
    button_texts = [
        shape.text_frame.text
        for shape in slide.shapes
        if shape.has_text_frame and "presentation" in shape.text_frame.text.lower()
    ]
    assert any("No presentation uploaded" in t for t in button_texts)


def test_unprepared_path_cannot_recreate_a_dead_launch_button():
    """Only the bundle's prepared relative target proves an attachment will ship."""
    prs = Presentation(THEME_PATH)
    slide = build_external_pptx_slide(prs, {
        "title": "Missing Presentation",
        "pptx_path": "/uploads/chapter/missing.pptx",
    })
    texts = [s.text for s in slide.shapes if s.has_text_frame]
    assert "No presentation uploaded" in texts
    assert not any("Start Presentation" in text for text in texts)
    assert not slide._element.xpath(".//a:hlinkClick")
