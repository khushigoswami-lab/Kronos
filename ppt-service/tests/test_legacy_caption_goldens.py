"""G1/G2 goldens captured once, BEFORE implementation, from recorded HEAD.

Capture is deliberately separate from pytest. Never refresh to bless a diff.
"""
import json
import sys
from pathlib import Path

import pytest
sys.path.insert(0, str(Path(__file__).parent))
from fields_fixtures import BASE_SHA, cases, legacy_data, render, serialize, synthetic_photo

GOLDEN = Path(__file__).parent / "fixtures" / "fields_legacy_1e8dc972.json"


@pytest.fixture(scope="module")
def baseline():
    snapshot = json.loads(GOLDEN.read_text(encoding="utf-8"))
    assert snapshot["sha"] == BASE_SHA
    return snapshot["cases"]


@pytest.mark.parametrize("key,builder,count,mode,theme", list(cases()))
def test_legacy_caption_golden(key, builder, count, mode, theme, baseline, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    assert serialize(render(builder, legacy_data(builder, count, mode, photo), theme)) == baseline[key]


if __name__ == "__main__":
    import subprocess
    import tempfile
    assert subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip() == BASE_SHA
    assert not GOLDEN.exists(), "Goldens must never be regenerated against candidate code"
    with tempfile.TemporaryDirectory() as directory:
        photo = synthetic_photo(Path(directory) / "fictional.png")
        snapshot = {key: serialize(render(builder, legacy_data(builder, count, mode, photo), theme))
                    for key, builder, count, mode, theme in cases()}
    GOLDEN.write_text(json.dumps({"sha": BASE_SHA, "cases": snapshot}, indent=2) + "\n", encoding="utf-8")
    print(f"Captured {len(snapshot)} synthetic legacy cases at {BASE_SHA}")
