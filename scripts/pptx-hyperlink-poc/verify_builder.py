"""Copy/paste-run verification for the new build_external_pptx_slide template.
Run inside the ppt-service container (requires theme + meeting_config)."""
import os
import sys
sys.path.insert(0, '/app')

from theme import THEME_PATH
print("theme exists:", os.path.exists(THEME_PATH), "at", THEME_PATH)

from pptx import Presentation
from pptx.util import Inches
prs = Presentation(THEME_PATH)
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
print("layouts:", len(prs.slide_layouts))

from templates_content import build_external_pptx_slide
build_external_pptx_slide(prs, {
    "title": "Member A",
    "pptx_rel_target": "./presentations/presentation-1.pptx",
})
build_external_pptx_slide(prs, {
    "title": "Member B",
    "pptx_path": "/uploads/slide-content/X/Y/pptx_path-abc.pptx",
})
build_external_pptx_slide(prs, {"title": "No upload yet"})
out_path = "/tmp/external_pptx_test.pptx"
prs.save(out_path)
print(f"saved {out_path}, slides={len(prs.slides)}")

import zipfile
from lxml import etree
ns = {"r": "http://schemas.openxmlformats.org/package/2006/relationships"}
with zipfile.ZipFile(out_path) as zf:
    for i in range(1, len(prs.slides) + 1):
        rels = zf.read(f"ppt/slides/_rels/slide{i}.xml.rels").decode()
        root = etree.fromstring(rels.encode())
        hlinks = [r for r in root.findall("r:Relationship", ns)
                  if "hyperlink" in r.get("Type", "").lower()]
        print(f"\nslide{i} hyperlink rels: {len(hlinks)}")
        for rel in hlinks:
            rid = rel.get("Id")
            target = rel.get("Target")
            mode = rel.get("TargetMode")
            print(f"  Id={rid}  Target={target!r}  TargetMode={mode}")

        # Also check the shape XML for hlinkClick + action
        slide_xml = zf.read(f"ppt/slides/slide{i}.xml").decode()
        if 'hlinkClick' in slide_xml:
            import re
            m = re.search(r'hlinkClick[^/]*action="([^"]+)"', slide_xml)
            if m:
                print(f"  hlinkClick action: {m.group(1)!r}")
            else:
                print("  hlinkClick present (no action attr)")
        else:
            print("  no hlinkClick on shape (expected for the 'no upload' case)")
