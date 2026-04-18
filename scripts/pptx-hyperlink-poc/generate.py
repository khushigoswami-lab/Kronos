"""
POC generator: test whether python-pptx can produce a .pptx where clicking a
shape in slideshow mode opens another .pptx (via relative path) in slideshow,
then returns to the caller.

Produces N variants covering different ways of attaching the hyperlink, plus
a demo target deck. Bundles each variant as its own zip with the structure
the real system will ship:

    bundle.zip
    |- main.pptx
    `- presentations/
       |- demo.pptx
       `- demo2.pptx   (v5 only)

Run:   python scripts/pptx-hyperlink-poc/generate.py
Output: scripts/pptx-hyperlink-poc/output/
"""
from __future__ import annotations

import os
import shutil
import zipfile
from pathlib import Path

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.enum.shapes import MSO_SHAPE
from pptx.dml.color import RGBColor
from pptx.oxml.ns import qn
from lxml import etree


HERE = Path(__file__).parent
OUT = HERE / "output"
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)
RED = RGBColor(0xE8, 0x1F, 0x1F)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
BLACK = RGBColor(0x00, 0x00, 0x00)


# ---------------------------------------------------------------------------
# Demo decks (link targets)
# ---------------------------------------------------------------------------

def build_demo_deck(path: Path, label: str) -> None:
    """3-slide deck with varied content — the thing we hyperlink TO."""
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H

    blank = prs.slide_layouts[6]

    # Slide 1: big label
    s1 = prs.slides.add_slide(blank)
    tb = s1.shapes.add_textbox(Inches(1), Inches(2.5), Inches(11), Inches(2))
    tb.text_frame.text = f"{label} — slide 1 of 3"
    for p in tb.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(54)
            r.font.bold = True

    # Slide 2: rectangle + text (proxy for "has media")
    s2 = prs.slides.add_slide(blank)
    rect = s2.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(2), Inches(1.5), Inches(9), Inches(4)
    )
    rect.fill.solid()
    rect.fill.fore_color.rgb = RGBColor(0x20, 0x6B, 0xC4)
    rect.line.color.rgb = WHITE
    rect.text_frame.text = f"{label} — slide 2 (simulated media panel)"
    for p in rect.text_frame.paragraphs:
        p.alignment = 1  # center
        for r in p.runs:
            r.font.size = Pt(36)
            r.font.color.rgb = WHITE

    # Slide 3: end card
    s3 = prs.slides.add_slide(blank)
    tb = s3.shapes.add_textbox(Inches(1), Inches(3), Inches(11), Inches(1.5))
    tb.text_frame.text = f"end of {label} — press Esc or click"
    for p in tb.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(40)

    prs.save(str(path))


# ---------------------------------------------------------------------------
# Main decks (the shell with the hyperlink button)
# ---------------------------------------------------------------------------

def _add_title(slide, text: str) -> None:
    tb = slide.shapes.add_textbox(Inches(0.5), Inches(0.3), Inches(12.3), Inches(0.8))
    tb.text_frame.text = text
    for p in tb.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(24)
            r.font.bold = True
            r.font.color.rgb = RED


def _add_button(slide, label: str):
    btn = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(2.5), Inches(2.5), Inches(8.3), Inches(2.5),
    )
    btn.fill.solid()
    btn.fill.fore_color.rgb = RED
    btn.line.color.rgb = WHITE
    tf = btn.text_frame
    tf.text = label
    for p in tf.paragraphs:
        p.alignment = 1  # center
        for r in p.runs:
            r.font.size = Pt(44)
            r.font.bold = True
            r.font.color.rgb = WHITE
    return btn


def _add_subtitle(slide, text: str) -> None:
    tb = slide.shapes.add_textbox(Inches(0.5), Inches(5.5), Inches(12.3), Inches(1.5))
    tb.text_frame.text = text
    for p in tb.text_frame.paragraphs:
        p.alignment = 1
        for r in p.runs:
            r.font.size = Pt(14)
            r.font.color.rgb = RGBColor(0x55, 0x55, 0x55)


# ---- Variant 1: high-level API, relative with ./ ---------------------------

def build_variant_1_dotslash(path: Path) -> None:
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]
    s = prs.slides.add_slide(blank)
    _add_title(s, "Variant 1 — click_action.hyperlink.address = './presentations/demo.pptx'")
    btn = _add_button(s, "Start Presentation")
    btn.click_action.hyperlink.address = "./presentations/demo.pptx"
    _add_subtitle(s, "High-level python-pptx API. Path has ./ prefix.")
    # Second slide so we can see the 'return' behavior
    s2 = prs.slides.add_slide(blank)
    tb = s2.shapes.add_textbox(Inches(1), Inches(3), Inches(11), Inches(1.5))
    tb.text_frame.text = "After return — this is slide 2 of main.pptx"
    for p in tb.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(36)
    prs.save(str(path))


# ---- Variant 2: high-level API, relative WITHOUT ./ ------------------------

def build_variant_2_nodotslash(path: Path) -> None:
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]
    s = prs.slides.add_slide(blank)
    _add_title(s, "Variant 2 — click_action.hyperlink.address = 'presentations/demo.pptx'")
    btn = _add_button(s, "Start Presentation")
    btn.click_action.hyperlink.address = "presentations/demo.pptx"
    _add_subtitle(s, "High-level python-pptx API. No ./ prefix.")
    s2 = prs.slides.add_slide(blank)
    tb = s2.shapes.add_textbox(Inches(1), Inches(3), Inches(11), Inches(1.5))
    tb.text_frame.text = "After return — slide 2"
    for p in tb.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(36)
    prs.save(str(path))


# ---- Variant 3: raw OPC — hand-crafted rel + <a:hlinkClick> ---------------

def build_variant_3_rawopc(path: Path) -> None:
    """Bypass python-pptx high-level hyperlink API; write the rel + XML directly.

    Mirrors what PowerPoint itself writes when you use
    Insert -> Action -> Hyperlink to -> Other Presentation.
    """
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]
    s = prs.slides.add_slide(blank)
    _add_title(s, "Variant 3 — raw OPC rel + <a:hlinkClick> on shape")
    btn = _add_button(s, "Start Presentation")
    _add_subtitle(s, "Hand-crafted external hyperlink rel. Target='./presentations/demo.pptx'.")

    # Add an external rel for the hyperlink
    slide_part = s.part
    rel_id = slide_part.relate_to(
        "./presentations/demo.pptx",
        reltype="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )

    # Inject <a:hlinkClick r:id="..."/> under the shape's <p:nvSpPr>/<p:cNvPr>
    nvSpPr = btn._element.find(qn("p:nvSpPr"))
    cNvPr = nvSpPr.find(qn("p:cNvPr"))
    nsmap = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main",
             "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships"}
    hlink = etree.SubElement(cNvPr, qn("a:hlinkClick"))
    hlink.set(qn("r:id"), rel_id)
    # action="ppaction://hlinksldjump" is what Office uses for slide-to-slide.
    # For external presentations, Office writes no action attribute — just the rel.

    # Second slide for return verification
    s2 = prs.slides.add_slide(blank)
    tb = s2.shapes.add_textbox(Inches(1), Inches(3), Inches(11), Inches(1.5))
    tb.text_frame.text = "After return — slide 2"
    for p in tb.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(36)
    prs.save(str(path))


# ---- Variant 4: raw OPC with explicit "hlinkPresentation" action ----------

def build_variant_4_rawopc_action(path: Path) -> None:
    """Same as v3 but adds action='ppaction://hlinkpres' to the <a:hlinkClick>.

    'ppaction://hlinkpres' is what Office writes when you specifically pick
    'Hyperlink to -> Other PowerPoint Presentation' from the Action dialog.
    That action is what PowerPoint uses to launch the child in slideshow mode
    and return on exit. Worth testing against the actionless v3.
    """
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]
    s = prs.slides.add_slide(blank)
    _add_title(s, "Variant 4 — raw OPC + action='ppaction://hlinkpres'")
    btn = _add_button(s, "Start Presentation")
    _add_subtitle(s, "Hand-crafted rel with explicit ppaction=hlinkpres.")

    slide_part = s.part
    rel_id = slide_part.relate_to(
        "./presentations/demo.pptx",
        reltype="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )

    nvSpPr = btn._element.find(qn("p:nvSpPr"))
    cNvPr = nvSpPr.find(qn("p:cNvPr"))
    hlink = etree.SubElement(cNvPr, qn("a:hlinkClick"))
    hlink.set(qn("r:id"), rel_id)
    hlink.set("action", "ppaction://hlinkpres")

    s2 = prs.slides.add_slide(blank)
    tb = s2.shapes.add_textbox(Inches(1), Inches(3), Inches(11), Inches(1.5))
    tb.text_frame.text = "After return — slide 2"
    for p in tb.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(36)
    prs.save(str(path))


# ---- Variant 5: multiple buttons -> multiple decks ------------------------

def build_variant_5_multi(path: Path) -> None:
    """Two buttons on one slide, each linking to a different child deck —
    realistic Presentation 1 + Presentation 2 scenario."""
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]
    s = prs.slides.add_slide(blank)
    _add_title(s, "Variant 5 — two buttons, two decks (ppaction://hlinkpres)")

    # Button A
    btn_a = s.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(1), Inches(2.5), Inches(5.5), Inches(2.5),
    )
    btn_a.fill.solid()
    btn_a.fill.fore_color.rgb = RED
    btn_a.text_frame.text = "Member A"
    for p in btn_a.text_frame.paragraphs:
        p.alignment = 1
        for r in p.runs:
            r.font.size = Pt(36); r.font.bold = True; r.font.color.rgb = WHITE

    rel_a = s.part.relate_to(
        "./presentations/demo.pptx",
        reltype="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    cNvPr_a = btn_a._element.find(qn("p:nvSpPr")).find(qn("p:cNvPr"))
    hlink_a = etree.SubElement(cNvPr_a, qn("a:hlinkClick"))
    hlink_a.set(qn("r:id"), rel_a)
    hlink_a.set("action", "ppaction://hlinkpres")

    # Button B
    btn_b = s.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE,
        Inches(6.8), Inches(2.5), Inches(5.5), Inches(2.5),
    )
    btn_b.fill.solid()
    btn_b.fill.fore_color.rgb = RGBColor(0x1F, 0x6B, 0xE8)
    btn_b.text_frame.text = "Member B"
    for p in btn_b.text_frame.paragraphs:
        p.alignment = 1
        for r in p.runs:
            r.font.size = Pt(36); r.font.bold = True; r.font.color.rgb = WHITE

    rel_b = s.part.relate_to(
        "./presentations/demo2.pptx",
        reltype="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    cNvPr_b = btn_b._element.find(qn("p:nvSpPr")).find(qn("p:cNvPr"))
    hlink_b = etree.SubElement(cNvPr_b, qn("a:hlinkClick"))
    hlink_b.set(qn("r:id"), rel_b)
    hlink_b.set("action", "ppaction://hlinkpres")

    _add_subtitle(s, "Two external links from one slide.")

    s2 = prs.slides.add_slide(blank)
    tb = s2.shapes.add_textbox(Inches(1), Inches(3), Inches(11), Inches(1.5))
    tb.text_frame.text = "After return — slide 2"
    for p in tb.text_frame.paragraphs:
        for r in p.runs:
            r.font.size = Pt(36)
    prs.save(str(path))


# ---------------------------------------------------------------------------
# Zip assembly
# ---------------------------------------------------------------------------

def zip_bundle(zip_path: Path, main_pptx: Path, demos: list[tuple[str, Path]]) -> None:
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.write(main_pptx, arcname="main.pptx")
        for name, src in demos:
            zf.write(src, arcname=f"presentations/{name}")


# ---------------------------------------------------------------------------
# Orchestration
# ---------------------------------------------------------------------------

def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    # Build both demo decks once, reuse them
    demo = OUT / "_shared" / "demo.pptx"
    demo2 = OUT / "_shared" / "demo2.pptx"
    demo.parent.mkdir(parents=True, exist_ok=True)
    build_demo_deck(demo, "demo")
    build_demo_deck(demo2, "demo2")

    variants = [
        ("variant-1-dotslash", build_variant_1_dotslash, [("demo.pptx", demo)]),
        ("variant-2-nodotslash", build_variant_2_nodotslash, [("demo.pptx", demo)]),
        ("variant-3-rawopc-noaction", build_variant_3_rawopc, [("demo.pptx", demo)]),
        ("variant-4-rawopc-hlinkpres", build_variant_4_rawopc_action, [("demo.pptx", demo)]),
        ("variant-5-two-buttons", build_variant_5_multi, [("demo.pptx", demo), ("demo2.pptx", demo2)]),
    ]

    for name, builder, demos in variants:
        variant_dir = OUT / name
        variant_dir.mkdir(parents=True, exist_ok=True)
        main_pptx = variant_dir / "main.pptx"
        builder(main_pptx)
        zip_bundle(variant_dir / f"{name}.zip", main_pptx, demos)
        # Also leave an unzipped layout next to the zip for quick inspection
        staged = variant_dir / "_unzipped"
        staged.mkdir(exist_ok=True)
        shutil.copy(main_pptx, staged / "main.pptx")
        (staged / "presentations").mkdir(exist_ok=True)
        for arcname, src in demos:
            shutil.copy(src, staged / "presentations" / arcname)
        print(f"  built {name}")

    print(f"\nOutputs in {OUT}")


if __name__ == "__main__":
    main()
