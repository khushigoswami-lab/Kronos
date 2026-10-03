import unittest
from pptx import Presentation
from pptx.util import Inches, Pt
from master_layout import _render_text


class NativeLayoutTextFrameTests(unittest.TestCase):
    def render(self, frame=None):
        prs = Presentation()
        slide = prs.slides.add_slide(prs.slide_layouts[6])
        element = {"text": "Synthetic title", "bbox": {"x": .5, "y": .15, "w": 12.333, "h": .9}, "font": {"family": "Calibri", "size": 39.5, "weight": 700, "color": "#C8102E"}}
        if frame is not None:
            element["textFrame"] = frame
        _render_text(slide, element)
        return slide.shapes[0]

    def test_native_padding_and_half_point_size_are_retained(self):
        shape = self.render({"marginLeft": .1, "marginTop": .05, "marginRight": .1, "marginBottom": .05, "unit": "in", "wordWrap": False})
        self.assertEqual(shape.text_frame.margin_left, Inches(.1))
        self.assertEqual(shape.text_frame.margin_right, Inches(.1))
        self.assertEqual(shape.text_frame.margin_top, Inches(.05))
        self.assertEqual(shape.text_frame.margin_bottom, Inches(.05))
        self.assertFalse(shape.text_frame.word_wrap)
        self.assertEqual(shape.text_frame.paragraphs[0].font.size, Pt(39.5))

    def test_legacy_absent_contract_remains_zero_padding_and_wrapped(self):
        shape = self.render()
        self.assertEqual(shape.text_frame.margin_left, 0)
        self.assertEqual(shape.text_frame.margin_top, 0)
        self.assertTrue(shape.text_frame.word_wrap)

    def test_invalid_native_padding_fails_closed(self):
        for value in [-1, float("nan"), float("inf"), True, "1"]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.render({"marginLeft": value, "marginTop": 0, "marginRight": 0, "marginBottom": 0, "unit": "in"})

    def test_unknown_units_fail_closed(self):
        with self.assertRaises(ValueError):
            self.render({"marginLeft": 1, "marginTop": 0, "marginRight": 0, "marginBottom": 0, "unit": "px"})


if __name__ == "__main__":
    unittest.main()
