"""Full generation and preview transport the same selected-layout decision."""
import os
from pathlib import Path
import sys
from unittest.mock import patch

from pptx import Presentation

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from full_generation import generate_full_deck


def document():
    return {"version": 1, "templateKey": "title_only", "background": {"type": "theme"},
            "elements": [], "slots": [{"id": "title", "name": "title", "kind": "title",
                "bbox": {"x": 3, "y": 1, "w": 5, "h": 1},
                "defaultFont": {"family": "Arial", "size": 19, "weight": 700, "color": "#123456"}}]}


def title_x(path):
    slide = Presentation(path).slides[0]
    return next(s for s in slide.shapes if s.has_text_frame and s.text == "Synthetic").left / 914400


def test_full_generation_transports_link_selection_into_actual_pptx(tmp_path):
    key = "slide_42_new_induction_title"
    result = generate_full_deck({"slides": {key: {"title": "Synthetic"}}, "enabled": {key: True},
        "resolved_layouts": {key: document()}, "linked_layout_keys": [key]}, str(tmp_path / "full.pptx"))
    assert result.slides_count == 1
    assert result.slide_keys == [key]
    assert title_x(tmp_path / "full.pptx") == 3


def test_preview_selection_changes_actual_pptx_and_invalidates_same_data_cache():
    import app
    key = "slide_42_new_induction_title"
    observed = []
    app._preview_cache.clear()

    def soffice(command, **kwargs):
        from types import SimpleNamespace
        pptx_path = command[-1]
        observed.append(title_x(pptx_path))
        outdir = command[command.index("--outdir") + 1]
        Path(outdir, "preview.png").write_bytes(b"\x89PNG\r\n\x1a\n")
        return SimpleNamespace(returncode=0, stderr="")

    payload = {"slideKey": key, "data": {"title": "Synthetic"},
               "resolved_layouts": {key: document()}, "linked_layout_keys": []}
    with patch("app.subprocess.run", side_effect=soffice):
        client = app.app.test_client()
        assert client.post("/preview-slide", json=payload).status_code == 200
        payload["linked_layout_keys"] = [key]
        assert client.post("/preview-slide", json=payload).status_code == 200
        assert client.post("/preview-slide", json=payload).status_code == 200
    assert observed == [1, 3]
