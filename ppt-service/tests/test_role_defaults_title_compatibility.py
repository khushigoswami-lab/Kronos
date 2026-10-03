"""Characterize the reviewed existing ST-report title-only mapping."""
import io
import sys
import unittest
from pathlib import Path

from pptx import Presentation

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from slide_templates import build_full_presentation


class RoleDefaultsTitleCompatibility(unittest.TestCase):
    def test_existing_report_mapping_renders_one_title_without_holder_data(self):
        output = build_full_presentation(
            [{
                "template": "title_only",
                "_origin_id": "slide_70_st_report_2",
                "data": {"title": "Secretary Treasurer's Report"},
            }],
            chapter_id="owned-defaults-fixture",
            kronos_chapter_id="canonical-kronos",
        )
        deck = Presentation(io.BytesIO(output.getvalue()))
        self.assertEqual(len(deck.slides), 1)
        text = "\n".join(shape.text for shape in deck.slides[0].shapes if shape.has_text_frame)
        self.assertIn("Secretary Treasurer's Report", text)
        self.assertFalse(any(shape.shape_type == 13 for shape in deck.slides[0].shapes))


if __name__ == "__main__":
    unittest.main()
