import os
import sys

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
PPT_SERVICE_DIR = os.path.dirname(THIS_DIR)
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

from pptx import Presentation
from theme import THEME_PATH
from templates_misc import build_blank_slide
from slide_templates import TEMPLATE_MAP


def _new_prs():
    if os.path.exists(THEME_PATH):
        return Presentation(THEME_PATH)
    return Presentation()


def test_blank_slide_returns_one_slide():
    prs = _new_prs()
    before = len(prs.slides)
    result = build_blank_slide(prs)
    assert result is not None
    assert len(prs.slides) == before + 1


def test_blank_slide_registered_in_template_map():
    assert 'blank' in TEMPLATE_MAP
