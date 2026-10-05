"""R6 item 5: one malformed keep-out shape cannot abort a deck."""
import logging
import os
import sys

from pptx import Presentation
from pptx.util import Inches

PPT_SERVICE_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), os.pardir))
if PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, PPT_SERVICE_DIR)

import theme_keepout  # noqa: E402
from theme import THEME_PATH  # noqa: E402

THEME = {"id": "lt20", "name": "LT20", "chromeMode": "BASE_LAYOUT", "fontFamily": "Arial",
         "keepOutZones": [{"xIn": 0, "yIn": 0, "widthIn": 1, "heightIn": 1}]}


def test_keepout_logs_and_skips_one_bad_shape_then_processes_the_next(monkeypatch, caplog):
    prs = Presentation(THEME_PATH)
    slide = prs.slides.add_slide(prs.slide_layouts[11])
    first = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(2), Inches(0.5))
    first.text = "bad"
    second = slide.shapes.add_textbox(Inches(1), Inches(2), Inches(2), Inches(0.5))
    second.text = "good"
    calls = []

    def flaky(shape, *_args):
        calls.append(shape.name)
        if shape.shape_id == first.shape_id:
            raise ValueError("broken text frame")
        return True

    monkeypatch.setattr(theme_keepout, "_apply_to_shape", flaky)
    with caplog.at_level(logging.WARNING):
        assert theme_keepout.apply_keepout_zones(prs, THEME) == 1
    assert calls == [first.name, second.name]
    assert any("skipping shape" in record.getMessage() and first.name in record.getMessage()
               for record in caplog.records)
