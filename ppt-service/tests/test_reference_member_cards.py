"""Tests for pure Python reference member card geometry algorithm.

Translates the normative TypeScript resolveReferenceMemberCardPageGeometry
algorithm and vitest suite.
"""

from __future__ import annotations

import math
import os
import sys
from typing import Any, Dict

import pytest

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
_PPT_SERVICE_DIR = os.path.dirname(_THIS_DIR)
if _PPT_SERVICE_DIR not in sys.path:
    sys.path.insert(0, _PPT_SERVICE_DIR)

from reference_member_cards import (
    DEFAULT_SAFE_CONTENT_BOUNDS,
    reference_card_geometry,
)

ARRANGEMENTS = {
    1: [1],
    2: [2],
    3: [3],
    4: [4],
    5: [3, 2],
    6: [3, 3],
    7: [4, 3],
    8: [4, 4],
}

FIELD_SETS = [
    [],
    ["assignment"],
    ["company"],
    ["category", "company"],
]


def _overlaps(a: Dict[str, float], b: Dict[str, float], epsilon: float = 0.00001) -> bool:
    return (
        a["x"] < b["x"] + b["w"] - epsilon
        and b["x"] < a["x"] + a["w"] - epsilon
        and a["y"] < b["y"] + b["h"] - epsilon
        and b["y"] < a["y"] + a["h"] - epsilon
    )


def _assert_coordinates_rounded(obj: Any) -> None:
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in ("x", "y", "w", "h"):
                assert isinstance(v, (int, float))
                assert v == round(v, 5), f"{k}={v} is not rounded to 5 decimal places"
            else:
                _assert_coordinates_rounded(v)
    elif isinstance(obj, list):
        for item in obj:
            _assert_coordinates_rounded(item)


@pytest.mark.parametrize("count", list(range(1, 9)))
@pytest.mark.parametrize("fields", FIELD_SETS)
def test_reference_card_geometry_all_counts_and_fields(count: int, fields: list[str]) -> None:
    page = reference_card_geometry(count, fields)
    expected_rows = ARRANGEMENTS[count]

    assert page["rows"] == expected_rows
    assert len(page["cards"]) == count
    assert [c["index"] for c in page["cards"]] == list(range(count))

    safe = DEFAULT_SAFE_CONTENT_BOUNDS
    expected_fields = ["name"] + fields

    for card in page["cards"]:
        assert [t["field"] for t in card["text"]] == expected_fields
        frames = [card["portrait"]["bbox"]] + [t["bbox"] for t in card["text"]]

        for frame in frames:
            assert frame["x"] >= safe["x"] - 0.00001
            assert frame["y"] >= safe["y"] - 0.00001
            assert frame["x"] + frame["w"] <= safe["x"] + safe["w"] + 0.00001
            assert frame["y"] + frame["h"] <= safe["y"] + safe["h"] + 0.00001

        # Own caption / picture nonintersection
        for i in range(len(frames)):
            for j in range(i + 1, len(frames)):
                assert not _overlaps(frames[i], frames[j]), (
                    f"Frame overlap for count={count}, fields={fields}: {frames[i]} and {frames[j]}"
                )

        if count == 1:
            # Hero layout: portrait on left, text to the right
            assert card["text"][0]["bbox"]["x"] > card["portrait"]["bbox"]["x"] + card["portrait"]["bbox"]["w"]
        else:
            # Standard grid: portrait on top, text below
            assert card["text"][0]["bbox"]["y"] > card["portrait"]["bbox"]["y"] + card["portrait"]["bbox"]["h"]

    # Cards must not overlap each other
    cards = page["cards"]
    for i in range(len(cards)):
        for j in range(i + 1, len(cards)):
            assert not _overlaps(cards[i]["bbox"], cards[j]["bbox"]), (
                f"Card bbox overlap for count={count}: {cards[i]['bbox']} and {cards[j]['bbox']}"
            )

    # Centered partial rows
    if len(expected_rows) == 2 and expected_rows[1] < expected_rows[0]:
        last_row = page["cards"][expected_rows[0]:]
        last_row_center = (last_row[0]["bbox"]["x"] + last_row[-1]["bbox"]["x"] + last_row[-1]["bbox"]["w"]) / 2
        safe_center = safe["x"] + safe["w"] / 2
        assert math.isclose(last_row_center, safe_center, abs_tol=1e-4)

    # 5 decimal rounding
    _assert_coordinates_rounded(page)


def test_row_patterns_explicit() -> None:
    for count, expected in ARRANGEMENTS.items():
        page = reference_card_geometry(count, ["assignment"])
        assert page["rows"] == expected


def test_centered_partial_rows_explicit() -> None:
    # 5 cards: 3 in row 0, 2 in row 1
    page5 = reference_card_geometry(5, ["assignment"])
    row1_5 = page5["cards"][3:]
    center5 = (row1_5[0]["bbox"]["x"] + row1_5[-1]["bbox"]["x"] + row1_5[-1]["bbox"]["w"]) / 2
    safe_center = DEFAULT_SAFE_CONTENT_BOUNDS["x"] + DEFAULT_SAFE_CONTENT_BOUNDS["w"] / 2
    assert math.isclose(center5, safe_center, abs_tol=1e-4)

    # 7 cards: 4 in row 0, 3 in row 1
    page7 = reference_card_geometry(7, ["assignment"])
    row1_7 = page7["cards"][4:]
    center7 = (row1_7[0]["bbox"]["x"] + row1_7[-1]["bbox"]["x"] + row1_7[-1]["bbox"]["w"]) / 2
    assert math.isclose(center7, safe_center, abs_tol=1e-4)


def test_hero_portrait_left_text_right() -> None:
    page = reference_card_geometry(1, ["category", "company"])
    card = page["cards"][0]
    safe = DEFAULT_SAFE_CONTENT_BOUNDS

    portrait = card["portrait"]["bbox"]
    assert portrait["x"] == safe["x"]
    assert portrait["w"] == round(portrait["h"] * 0.8, 5)

    name_box = card["text"][0]["bbox"]
    assert name_box["x"] == round(portrait["x"] + portrait["w"] + 0.45, 5)
    assert name_box["w"] == round(safe["x"] + safe["w"] - name_box["x"], 5)
    assert name_box["h"] == 0.82

    detail0 = card["text"][1]["bbox"]
    assert detail0["x"] == name_box["x"]
    assert detail0["w"] == name_box["w"]
    assert detail0["h"] == 0.72

    detail1 = card["text"][2]["bbox"]
    assert detail1["x"] == name_box["x"]
    assert detail1["w"] == name_box["w"]
    assert detail1["h"] == 0.72


def test_portrait_size_progression() -> None:
    two = reference_card_geometry(2, ["assignment"])["cards"][0]["portrait"]["bbox"]
    four = reference_card_geometry(4, ["assignment"])["cards"][0]["portrait"]["bbox"]
    eight = reference_card_geometry(8, ["assignment"])["cards"][0]["portrait"]["bbox"]

    assert two["h"] > four["h"]
    assert four["h"] > eight["h"]


def test_edited_content_bounds() -> None:
    edited = {"x": 0.8, "y": 1.7, "w": 11.4, "h": 4.35}
    page = reference_card_geometry(6, ["assignment"], content_bounds=edited)

    for card in page["cards"]:
        assert card["bbox"]["y"] >= edited["y"] - 0.00001
        assert card["bbox"]["y"] + card["bbox"]["h"] <= edited["y"] + edited["h"] + 0.00001
        assert card["bbox"]["x"] >= edited["x"] - 0.00001
        assert card["bbox"]["x"] + card["bbox"]["w"] <= edited["x"] + edited["w"] + 0.00001

    # Hero single member with edited content bounds
    hero = reference_card_geometry(1, ["company"], content_bounds=edited)
    hero_card = hero["cards"][0]
    assert hero_card["bbox"]["x"] == edited["x"]
    assert hero_card["bbox"]["y"] == edited["y"]
    assert hero_card["bbox"]["w"] == edited["w"]
    assert hero_card["bbox"]["h"] == edited["h"]
    assert hero_card["portrait"]["bbox"]["x"] == edited["x"]
    assert hero_card["text"][0]["bbox"]["x"] > hero_card["portrait"]["bbox"]["x"] + hero_card["portrait"]["bbox"]["w"]


def test_default_content_bounds_values() -> None:
    assert DEFAULT_SAFE_CONTENT_BOUNDS == {
        "x": 0.66665,
        "y": 1.35,
        "w": 11.9997,
        "h": 4.95,
    }
    page = reference_card_geometry(1, [])
    assert page["cards"][0]["bbox"] == DEFAULT_SAFE_CONTENT_BOUNDS


@pytest.mark.parametrize("invalid_count", [0, -1, 9, 10, 1.5, "4", None, True, False])
def test_invalid_counts(invalid_count: Any) -> None:
    with pytest.raises(ValueError, match="Reference member count must be between 1 and 8"):
        reference_card_geometry(invalid_count, ["assignment"])


def test_invalid_fields() -> None:
    with pytest.raises(ValueError, match="Reference captions require up to two distinct details"):
        reference_card_geometry(4, ["assignment", "company", "category"])

    with pytest.raises(ValueError, match="Reference captions require up to two distinct details"):
        reference_card_geometry(4, ["assignment", "assignment"])

    with pytest.raises(ValueError, match="Reference captions require up to two distinct details"):
        reference_card_geometry(4, ["name"])


@pytest.mark.parametrize(
    "invalid_bounds",
    [
        {"x": 1.0, "y": 1.0, "w": 0.0, "h": 5.0},
        {"x": 1.0, "y": 1.0, "w": -1.0, "h": 5.0},
        {"x": 1.0, "y": 1.0, "w": 5.0, "h": 0.0},
        {"x": 1.0, "y": 1.0, "w": 5.0, "h": -2.0},
        {"x": float("nan"), "y": 1.0, "w": 5.0, "h": 5.0},
        {"x": 1.0, "y": float("inf"), "w": 5.0, "h": 5.0},
        {"x": 1.0, "y": 1.0, "w": float("inf"), "h": 5.0},
        {"x": 1.0, "y": 1.0, "w": 5.0, "h": float("-inf")},
        {"x": 1.0, "y": 1.0},
    ],
)
def test_invalid_content_bounds(invalid_bounds: Any) -> None:
    with pytest.raises(ValueError, match="Reference body must have positive finite bounds"):
        reference_card_geometry(4, ["assignment"], content_bounds=invalid_bounds)


def test_cards_do_not_fit_body() -> None:
    tiny_bounds = {"x": 1.0, "y": 1.0, "w": 0.01, "h": 0.01}
    with pytest.raises(ValueError, match="Reference cards do not fit the selected body"):
        reference_card_geometry(4, ["assignment"], content_bounds=tiny_bounds)
