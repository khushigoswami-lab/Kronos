"""Real renderer characterization for the preview-only unassigned sequence frame."""
import io
import sys
import unittest
from pathlib import Path
from pptx import Presentation
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from slide_templates import build_full_presentation

class NewRoleEmptyChrome(unittest.TestCase):
    def test_original_sequence_without_holder_units_emits_no_final_slide(self):
        output = build_full_presentation([{"template": "sponsor_video_sequence", "_origin_id": "owned-sequence", "data": {}}], chapter_id="owned-fixture", kronos_chapter_id="canonical-reference")
        self.assertEqual(len(Presentation(io.BytesIO(output.getvalue())).slides), 0)

    def test_preview_only_empty_frame_preserves_owned_layout_without_people_video_or_units(self):
        document = {"version": 1, "templateKey": "sponsor_video_sequence", "size": {"w": 13.333, "h": 7.5, "unit": "in"}, "background": {"type": "color", "value": "#FFFFFF"}, "elements": [{"id": "owned-heading", "type": "text", "bbox": {"x": 1, "y": 1, "w": 8, "h": 1}, "text": "Owned sponsor chrome", "style": {"fontSize": 24}}], "slots": []}
        data = {}
        output = build_full_presentation([{"template": "title_only", "_origin_id": "owned-sequence", "data": data}], chapter_id="owned-fixture", kronos_chapter_id="canonical-reference", resolved_layouts={"owned-sequence": document})
        deck = Presentation(io.BytesIO(output.getvalue()))
        self.assertEqual(len(deck.slides), 1)
        self.assertEqual(document["templateKey"], "sponsor_video_sequence")
        self.assertEqual(data, {"_is_kronos_chapter": False})
        self.assertIn("Owned sponsor chrome", "\n".join(shape.text for shape in deck.slides[0].shapes if shape.has_text_frame))
        self.assertFalse(any(shape.shape_type in (13, 16) for shape in deck.slides[0].shapes))

if __name__ == "__main__":
    unittest.main()
