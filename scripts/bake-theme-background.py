#!/usr/bin/env python3
"""One-shot script: bake the kronos rays background image into slide layout 11
of ppt-service/static/assets/kronos_theme.pptx.
Run once after cloning or when the theme changes. Commit the resulting .pptx.
After this, theme.py _add_bg() is a no-op."""
import os
import sys
from pptx import Presentation
from pptx.util import Emu
from pptx.oxml.ns import qn
from lxml import etree

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PPTX_PATH = os.path.join(SCRIPT_DIR, '..', 'ppt-service', 'static', 'assets', 'kronos_theme.pptx')
BG_IMAGE_PATH = os.path.join(SCRIPT_DIR, '..', 'ppt-service', 'static', 'assets', 'theme_background.jpeg')


def bake_background():
    if not os.path.exists(BG_IMAGE_PATH):
        print(f"ERROR: Background image not found: {BG_IMAGE_PATH}", file=sys.stderr)
        sys.exit(1)

    prs = Presentation(PPTX_PATH)
    layout = prs.slide_layouts[11]

    # Add the image as a relationship on the layout part
    img_part, rId = layout.part.get_or_add_image_part(BG_IMAGE_PATH)

    # Build <p:bg> element with blipFill
    bg_xml = (
        f'<p:bg xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
        f'      xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
        f'      xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        f'  <p:bgPr>'
        f'    <a:blipFill dpi="0" rotWithShape="1">'
        f'      <a:blip r:embed="{rId}"/>'
        f'      <a:stretch><a:fillRect/></a:stretch>'
        f'    </a:blipFill>'
        f'    <a:effectLst/>'
        f'  </p:bgPr>'
        f'</p:bg>'
    )
    bg_elem = etree.fromstring(bg_xml)

    # Insert as first child of cSld (before spTree)
    cSld = layout._element.find(qn('p:cSld'))
    if cSld is None:
        print("ERROR: Layout 11 has no p:cSld element", file=sys.stderr)
        sys.exit(1)

    # Remove any existing p:bg
    existing = cSld.find(qn('p:bg'))
    if existing is not None:
        cSld.remove(existing)

    cSld.insert(0, bg_elem)

    prs.save(PPTX_PATH)
    print(f"Done: baked background into layout 11 of {PPTX_PATH}")


if __name__ == '__main__':
    bake_background()
