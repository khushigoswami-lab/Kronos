"""Power Slot PPTX links must point at the exact ZIP bundle member."""

from zipfile import ZipFile

from lxml import etree
from pptx import Presentation

from theme import THEME_PATH
from templates_power_slot import build_power_slot_slide


def test_power_slot_uses_supplied_bundle_target_for_external_presentation(tmp_path):
    """The Power Slot uses the TS-assigned target, not the uploaded basename."""
    target = "./presentations/power-slide_46_weekly_presentation-1.pptx"
    output = tmp_path / "power-slot.pptx"
    presentation = Presentation(THEME_PATH) if THEME_PATH else Presentation()
    build_power_slot_slide(
        presentation,
        {
            "title": "Power Slot",
            "media_type": "pptx",
            "media_path": "/uploads/another-zone/same-name.pptx",
            "pptx_rel_target": target,
        },
    )
    presentation.save(output)

    with ZipFile(output) as archive:
        rels = etree.fromstring(archive.read("ppt/slides/_rels/slide1.xml.rels"))
        slide_xml = etree.fromstring(archive.read("ppt/slides/slide1.xml"))

    links = [
        rel for rel in rels
        if rel.get("Type", "").endswith("/hyperlink")
    ]
    assert len(links) == 1
    assert links[0].get("Target") == target
    assert links[0].get("TargetMode") == "External"
    hlink_click = slide_xml.xpath(
        ".//a:hlinkClick",
        namespaces={"a": "http://schemas.openxmlformats.org/drawingml/2006/main"},
    )
    assert len(hlink_click) == 1
    assert hlink_click[0].get("action") == "ppaction://hlinkpres"
