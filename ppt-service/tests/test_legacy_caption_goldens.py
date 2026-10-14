"""G1/G2 goldens captured once, BEFORE implementation, from recorded HEAD.

Capture is deliberately separate from pytest. Never refresh to bless a diff.
"""
import json
import sys
import io
import subprocess
import types
from pathlib import Path

import pytest
sys.path.insert(0, str(Path(__file__).parent))
from fields_fixtures import BASE_SHA, cases, legacy_data, render, serialize, synthetic_photo
from typography_contract import assert_caption_snapshot

GOLDEN = Path(__file__).parent / "fixtures" / "fields_legacy_1e8dc972.json"


@pytest.fixture(scope="module")
def baseline():
    snapshot = json.loads(GOLDEN.read_text(encoding="utf-8"))
    assert snapshot["sha"] == BASE_SHA
    return snapshot["cases"]


@pytest.mark.parametrize("key,builder,count,mode,theme", list(cases()))
def test_legacy_caption_golden(key, builder, count, mode, theme, baseline, tmp_path):
    photo = synthetic_photo(tmp_path / "fictional.png")
    raw = render(builder, legacy_data(builder, count, mode, photo), theme)
    actual = serialize(raw)
    raw.seek(0)
    assert_caption_snapshot(raw, actual, baseline[key], sponsor_footer=key.startswith("ThemeA/sponsor/"),
                            final_output=builder != "standard")


@pytest.fixture(scope="module")
def original_sponsor():
    # Original Khushi MR head from KFIX-447/source-provenance.json. Read only;
    # no checkout/index/ref/config mutations or access to another worktree.
    code = subprocess.check_output(["git", "show",
        "33fe17af28e195ddafb10948163edf856a91d416:ppt-service/templates_content.py"],
        cwd=Path(__file__).resolve().parents[2])
    module = types.ModuleType("khushi_447_original_sponsor")
    exec(compile(code, "khushi-447-original-templates-content.py", "exec"), module.__dict__)
    return module


@pytest.mark.parametrize("mode", ["ROLE_TITLE", "COMPANY_INFO", "MEMBER_NAME", "COMPANY_ONLY", "BLANK"])
def test_original_theme_a_sponsor_reproduces_frozen_footer_geometry(mode, original_sponsor, baseline, tmp_path):
    from pptx import Presentation
    from theme import THEME_PATH
    from theme_runtime import theme_build_context, apply_theme_palette
    from fields_fixtures import THEME_A
    photo = synthetic_photo(tmp_path / "fictional.png")
    prs = Presentation(THEME_PATH)
    with theme_build_context(THEME_A):
        original_sponsor.build_sponsor_slide(prs, legacy_data("sponsor", 1, mode, photo))
        apply_theme_palette(prs, THEME_A)
    raw = io.BytesIO()
    prs.save(raw)
    raw.seek(0)
    assert serialize(raw) == baseline[f"ThemeA/sponsor/1/{mode}"]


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
