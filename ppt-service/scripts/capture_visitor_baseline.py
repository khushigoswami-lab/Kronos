"""Capture pre-change baseline for build_visitor_welcome_slide regression check.

Generates two pptx files:
  - r13-E-pre-6.pptx — 6 visitors (must remain byte-equivalent post-change)
  - r13-E-pre-7.pptx — 7 visitors (will gain a second slide post-change)

After the implementation lands, run capture_visitor_post.py with the same
seed inputs and diff slide XMLs against these baselines.
"""
import os
import sys

# Make ppt-service importable
HERE = os.path.dirname(os.path.abspath(__file__))
PPTSVC = os.path.dirname(HERE)
sys.path.insert(0, PPTSVC)

from pptx import Presentation  # noqa: E402

from templates_misc import build_visitor_welcome_slide  # noqa: E402
from theme import SLIDE_W, SLIDE_H, THEME_PATH  # noqa: E402

REPO_ROOT = os.path.dirname(PPTSVC)
BASELINE_DIR = os.path.join(REPO_ROOT, "tests", "fixtures", "baseline")
os.makedirs(BASELINE_DIR, exist_ok=True)


def _new_prs():
    prs = Presentation(THEME_PATH) if os.path.exists(THEME_PATH) else Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    return prs


def _visitors(n):
    """Deterministic list of n visitors."""
    return [
        {"visitor_name": f"Visitor {i}", "invited_by": f"Host {i}"}
        for i in range(1, n + 1)
    ]


def main(suffix):
    for n in (6, 7, 12, 13):
        prs = _new_prs()
        build_visitor_welcome_slide(prs, {"title": "Welcome Visitors", "visitors": _visitors(n)})
        path = os.path.join(BASELINE_DIR, f"r13-E-{suffix}-{n}.pptx")
        prs.save(path)
        print(f"  wrote {path} ({len(prs.slides)} slides)")


if __name__ == "__main__":
    suffix = sys.argv[1] if len(sys.argv) > 1 else "pre"
    print(f"Capturing visitor-slide baselines (suffix={suffix})...")
    main(suffix)
