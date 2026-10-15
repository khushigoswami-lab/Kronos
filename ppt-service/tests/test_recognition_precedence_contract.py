"""Exercise real chapter TS selection -> full Python generation -> saved PPTX.

No expected counts are injected into the JS selection or Python renderer.
Only the Prisma and published-seating I/O boundaries use fictional fixtures.
"""
from collections import Counter
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest
from PIL import Image
from pptx import Presentation

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parent
sys.path.insert(0, str(SERVICE))
from full_generation import build_slides_config, generate_full_deck


@pytest.fixture(scope="module")
def actual_chapter_payloads(tmp_path_factory):
    work = tmp_path_factory.mktemp("recognition-precedence")
    photo = work / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    captures = work / "payloads"
    env = {**os.environ, "K3_RECOGNITION_CAPTURE": str(captures),
           "K3_RECOGNITION_PHOTO": str(photo)}
    result = subprocess.run([
        "node", "node_modules/vitest/vitest.mjs", "run", "--project", "node",
        "src/lib/ppt/__tests__/recognition-precedence-contract.test.ts",
    ], cwd=ROOT, env=env, capture_output=True, text=True, encoding="utf-8")
    (work / "actual-ts-sequence.log").write_text(result.stdout + result.stderr, encoding="utf-8")
    assert result.returncode == 0, result.stdout + result.stderr
    payloads = sorted(captures.glob("*.json"))
    assert len(payloads) == 140
    return payloads, work


@pytest.mark.parametrize("slide_type", ["RULES_BASED", "DESIGNATION"])
@pytest.mark.parametrize("key", [
    "slide_18_silver_club", "slide_18b_gold_club", "slide_19_vilfredo_club",
    "slide_20_double_diamond_club", "slide_20a_triple_diamond_club",
    "slide_20b_four_diamonds_club", "slide_21_green_smiley",
])
def test_real_precedence_numbering_names_and_one_physical_source(
        actual_chapter_payloads, slide_type, key):
    payload_paths, work = actual_chapter_payloads
    cases = [p for p in payload_paths if p.name.startswith(f"{slide_type}-{key}-")]
    assert len(cases) == 10
    for capture_path in cases:
        case = json.loads(capture_path.read_text(encoding="utf-8"))
        payload = case["payload"]
        if case["chapterTheme"]:
            payload["chapter_theme"] = case["chapterTheme"]
        configs = build_slides_config(payload)
        source_names = [p["name"] for cfg in configs if cfg["_origin_id"] != "after"
                        for p in cfg["data"].get("people", [])]
        assert source_names == case["expectedNames"], capture_path.name
        assert len(source_names) == len(set(source_names)), capture_path.name
        deck_path = work / f"{capture_path.stem}.pptx"
        result = generate_full_deck(payload, str(deck_path))
        assert result.omitted == [], (capture_path.name, result.omitted)
        assert result.slides_count == case["expectedPages"] + 1, capture_path.name
        assert result.slide_keys == [key] * case["expectedPages"] + ["after"], capture_path.name
        assert case["ranges"]["after"]["start"] == result.slides_count, capture_path.name
        saved = Presentation(deck_path)
        recognition_slides = list(saved.slides)[:case["expectedPages"]]
        printed_names = [shape.text for slide in recognition_slides for shape in slide.shapes
                         if shape.has_text_frame and shape.text.startswith(("Holder ", "Qualifier "))]
        assert printed_names == case["expectedNames"], capture_path.name
        assert Counter(printed_names) == Counter({name: 1 for name in case["expectedNames"]})
        assert all("Stale" not in shape.text and "Departed" not in shape.text
                   for slide in saved.slides for shape in slide.shapes if shape.has_text_frame)
        pictures = [[s for s in slide.shapes if s.shape_type == 13] for slide in recognition_slides]
        assert sum(map(len, pictures)) == len(case["expectedNames"]), capture_path.name
        for page in pictures:
            for i, shape in enumerate(page):
                assert 0 <= shape.left < shape.left + shape.width <= saved.slide_width
                assert 0 <= shape.top < shape.top + shape.height <= saved.slide_height
                for other in page[i + 1:]:
                    assert (shape.left + shape.width <= other.left or other.left + other.width <= shape.left
                            or shape.top + shape.height <= other.top or other.top + other.height <= shape.top)
        if "-fallback-" in capture_path.stem:
            assert list(map(len, pictures)) == [3, 2, 2]
            assert len({(p.width, p.height) for page in pictures for p in page}) == 1
