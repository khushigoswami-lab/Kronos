"""Render actual TS recognition rebuilds; never manufacture their page plan."""
import copy
import json
import os
from pathlib import Path
import subprocess
import sys

import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_champions_category_geometry import RECT_THEME, _photo_boxes, _saved_deck


CASES = [(19, 10, [7, 6, 6]), (10, 10, [5, 5]), (4, 8, [4]),
         (7, 8, [7]), (8, 8, [8]), (3, 2, [2, 1])]
ROLE_KEYS = ["slide_18_silver_club", "slide_21_green_smiley"]


@pytest.fixture(scope="module")
def rebuilt_payloads(tmp_path_factory):
    work = tmp_path_factory.mktemp("actual-ts-recognition-rebuilds")
    photo = work / "fictional.png"
    Image.new("RGB", (90, 100), "#317A80").save(photo)
    env = {**os.environ, "K3_FOLLOWUP_CAPTURE_DIR": str(work),
           "K3_FOLLOWUP_PHOTO_PATH": str(photo)}
    root = Path(__file__).resolve().parents[2]
    result = subprocess.run([
        "node", "node_modules/vitest/vitest.mjs", "run", "--project", "node",
        "src/lib/ppt/__tests__/morning-review-recognition-capacity.test.ts",
    ], cwd=root, env=env, capture_output=True, text=True, encoding="utf-8")
    with (work / "actual-ts-generator.log").open("x", encoding="utf-8") as log:
        log.write(result.stdout + result.stderr)
    assert result.returncode == 0, result.stdout + result.stderr
    assert len(list(work.glob("slide_*.json"))) == 12
    return work


@pytest.mark.parametrize("theme", [None, RECT_THEME], ids=["circle", "rectangle"])
@pytest.mark.parametrize("slide_key", ROLE_KEYS)
@pytest.mark.parametrize("count,capacity,wanted", CASES)
def test_rebuilt_recognition_preserves_names_photos_and_safe_physical_pages(
        tmp_path, rebuilt_payloads, theme, slide_key, count, capacity, wanted):
    configs = json.loads((rebuilt_payloads / f"{slide_key}-{count}-{capacity}.json")
                         .read_text(encoding="utf-8"))
    assert [len(config["data"]["people"]) for config in configs] == wanted
    assert [config["data"].get("_designation_layout_count") for config in configs] == [
        max(wanted) if len(wanted) > 1 else None for _ in wanted]
    people = [person for config in configs for person in config["data"]["people"]]
    expected_names = [f"Fixture {index:02d}" for index in range(count)]
    assert [person["name"] for person in people] == expected_names

    # Independent physical reference: the native unsplit multi_person renderer
    # at the largest hand-expected page size, without the layout contract.
    reference = copy.deepcopy(configs[0])
    reference["data"].pop("_designation_layout_count", None)
    reference["data"]["people"] = people[:max(wanted)]
    reference["data"]["memberCardFacts"] = [
        {"assignment": "", "category": "", "company": ""} for _ in range(max(wanted))]
    reference_path, actual_path = tmp_path / "reference", tmp_path / "actual"
    reference_path.mkdir()
    actual_path.mkdir()
    reference_deck = _saved_deck([reference], reference_path, theme)
    actual = _saved_deck(configs, actual_path, theme)
    boxes = [_photo_boxes(slide) for slide in actual.slides]
    assert [len(page) for page in boxes] == wanted
    reference_sizes = {box[2:] for box in _photo_boxes(reference_deck.slides[0])}
    assert all({box[2:] for box in page} == reference_sizes for page in boxes)
    for page in boxes:
        for index, (left, top, width, height) in enumerate(page):
            assert 0 <= left < left + width <= actual.slide_width
            assert 0 <= top < top + height <= actual.slide_height
            for other_left, other_top, other_width, other_height in page[index + 1:]:
                assert (left + width <= other_left or other_left + other_width <= left
                        or top + height <= other_top or other_top + other_height <= top)
    names = [shape.text for slide in actual.slides for shape in slide.shapes
             if shape.has_text_frame and shape.text.startswith("Fixture ")]
    assert names == expected_names
    reference_crops = {(shape.crop_left, shape.crop_top, shape.crop_right, shape.crop_bottom)
                       for shape in reference_deck.slides[0].shapes if shape.shape_type == 13}
    assert all((shape.crop_left, shape.crop_top, shape.crop_right, shape.crop_bottom)
               in reference_crops for slide in actual.slides for shape in slide.shapes
               if shape.shape_type == 13)
