#!/usr/bin/env python3
"""
Extract chrome assets from kronos_theme.pptx layout 11.

Pulls the two embedded PNGs (top header + bottom footer) and the
theme_background.jpeg, saves them under public/static/seed-assets/. These
are referenced by the editor's factory layouts via "_seed/" assetIds so
the editor preview matches what python-pptx produces today byte-for-byte.

Re-run when kronos_theme.pptx changes. Output is committed to git.

Usage:
    python scripts/extract-layout-11.py
"""
import os
import shutil
import sys

from pptx import Presentation


REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THEME_PPTX = os.path.join(REPO_ROOT, "ppt-service/static/assets/kronos_theme.pptx")
THEME_BG = os.path.join(REPO_ROOT, "ppt-service/static/assets/theme_background.jpeg")
SEED_DIR = os.path.join(REPO_ROOT, "public/static/seed-assets")

# Layout 11 picture index → output filename. Determined by inspecting
# kronos_theme.pptx: shape[0] is the bottom footer band, shape[1] the top
# header banner.
LAYOUT_11_PICTURES = {
    0: "kronos-footer.png",
    1: "kronos-header.png",
}


def main() -> int:
    if not os.path.exists(THEME_PPTX):
        print(f"ERROR: theme pptx not found at {THEME_PPTX}", file=sys.stderr)
        return 1
    if not os.path.exists(THEME_BG):
        print(f"ERROR: theme_background.jpeg not found at {THEME_BG}", file=sys.stderr)
        return 1

    os.makedirs(SEED_DIR, exist_ok=True)

    prs = Presentation(THEME_PPTX)
    layout = prs.slide_layouts[11]
    layout_shapes = list(layout.shapes)

    extracted = []
    for idx, filename in LAYOUT_11_PICTURES.items():
        if idx >= len(layout_shapes):
            print(f"ERROR: layout 11 has {len(layout_shapes)} shapes, expected index {idx}", file=sys.stderr)
            return 1
        shape = layout_shapes[idx]
        try:
            blob = shape.image.blob
        except Exception as e:
            print(f"ERROR: shape[{idx}] is not a picture: {e}", file=sys.stderr)
            return 1
        out_path = os.path.join(SEED_DIR, filename)
        with open(out_path, "wb") as f:
            f.write(blob)
        extracted.append((filename, len(blob), shape))
        print(
            f"  {filename}: pos=({shape.left/914400:.3f},{shape.top/914400:.3f}) "
            f"size=({shape.width/914400:.3f}x{shape.height/914400:.3f})\" "
            f"{len(blob):,} bytes"
        )

    # Background image: copy theme_background.jpeg as-is.
    bg_dest = os.path.join(SEED_DIR, "kronos-bg.jpeg")
    shutil.copy2(THEME_BG, bg_dest)
    bg_size = os.path.getsize(bg_dest)
    print(f"  kronos-bg.jpeg: full-bleed background, {bg_size:,} bytes")

    print(f"\nExtracted {len(extracted) + 1} assets to {SEED_DIR}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
