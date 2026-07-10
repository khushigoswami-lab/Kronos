"""Build ppt-service/static/assets/blank_theme.pptx from kronos_theme.pptx.

Chapter Branding & Layouts (MR-E, docs/plans/2026-07-10-chapter-branding-layouts.md)
needs a chrome-free base theme for every chapter except Kronos. This script
produces it by copying `kronos_theme.pptx` and deleting every baked picture
shape (the BNI logo, LT logo, and background image bands) from Layout 11 —
the layout every slide template builds on (`prs.slide_layouts[11]`) — and
from its slide master, while leaving the slide dimensions and every
non-picture placeholder (title/text/date/footer/slide-number) untouched so
placeholder geometry stays identical between the two theme files.

Re-runnable: always starts from `kronos_theme.pptx`, so re-running after a
future `kronos_theme.pptx` update regenerates a fresh, correctly-stripped
`blank_theme.pptx` rather than compounding edits onto a prior run's output.

Usage (from ppt-service/):
    python scripts/strip-theme-chrome.py
"""
import os
import shutil
import sys

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE_TYPE

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS_DIR = os.path.join(BASE_DIR, 'static', 'assets')
SOURCE_THEME = os.path.join(ASSETS_DIR, 'kronos_theme.pptx')
BLANK_THEME = os.path.join(ASSETS_DIR, 'blank_theme.pptx')

# The layout index every slide template builds slides on
# (`prs.slides.add_slide(prs.slide_layouts[11])` — see slide_templates.py
# and every templates_*.py builder).
CHROME_LAYOUT_INDEX = 11


def _strip_pictures(shape_tree):
    """Remove every picture-type shape from a layout/master's shape tree.
    Non-picture shapes (placeholders, etc.) are left untouched."""
    removed = 0
    for shape in list(shape_tree):
        if shape.shape_type == MSO_SHAPE_TYPE.PICTURE:
            shape._element.getparent().remove(shape._element)
            removed += 1
    return removed


def main():
    if not os.path.exists(SOURCE_THEME):
        print(f"ERROR: source theme not found at {SOURCE_THEME}", file=sys.stderr)
        sys.exit(1)

    shutil.copyfile(SOURCE_THEME, BLANK_THEME)

    prs = Presentation(BLANK_THEME)
    layout = prs.slide_layouts[CHROME_LAYOUT_INDEX]

    removed_layout = _strip_pictures(layout.shapes)
    removed_master = _strip_pictures(layout.slide_master.shapes)

    prs.save(BLANK_THEME)

    print(
        f"Wrote {BLANK_THEME} "
        f"(removed {removed_layout} picture shape(s) from layout "
        f"{CHROME_LAYOUT_INDEX}, {removed_master} from its master)."
    )


if __name__ == '__main__':
    main()
