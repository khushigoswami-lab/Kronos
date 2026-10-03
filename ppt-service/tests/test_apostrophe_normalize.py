"""
Regression test for N4 (Round 5): the "Sec Treas" / "Secretary Treasurer's"
label must use the curly U+2019 apostrophe everywhere it appears as user-
visible text.

History (RCA-9, 2026-05-04): the JS slide catalog and the seeded
SlideDefinition.label rows used curly U+2019 ("Treasurer’s"), but the
Python meeting_config.py + templates_misc.py + seed_data.py defaults still
used straight ASCII apostrophe ("Treasurer's"). The mismatch caused the
generator's "find slide by exact label" lookup to fall through to a wrong-
case branch in templates_misc, rendering the slide with the wrong layout.

User decision: keep both apostrophes the SAME glyph (curly U+2019) across
JS / DB / Python, normalizing the Python side rather than the JS side.

This test asserts no straight apostrophe survives in the affected files.
The seed bootstrap now emits empty shells, so it must not duplicate labels
merely to satisfy a source-text assertion. Its output is checked separately.
"""
import json
from pathlib import Path
import runpy
import shutil
import subprocess
import sys

PPT_SERVICE_DIR = Path(__file__).resolve().parent.parent

FILES_TO_CHECK = [
    PPT_SERVICE_DIR / "meeting_config.py",
    PPT_SERVICE_DIR / "templates_misc.py",
    PPT_SERVICE_DIR / "seed_data.py",
]

# Note the embedded glyphs:
#   - STRAIGHT contains a plain ASCII apostrophe (0x27).
#   - CURLY    contains U+2019 RIGHT SINGLE QUOTATION MARK.
STRAIGHT = "Treasurer's"
CURLY = "Treasurer’s"


def test_no_straight_apostrophe_in_treasurers():
    """No file may contain "Treasurer's" with a straight apostrophe."""
    offenders = []
    for path in FILES_TO_CHECK:
        text = path.read_text(encoding="utf-8")
        if STRAIGHT in text:
            # Find line numbers for a useful failure message
            for i, line in enumerate(text.splitlines(), start=1):
                if STRAIGHT in line:
                    offenders.append(f"{path.name}:{i}: {line!r}")
    assert not offenders, (
        "Found straight-apostrophe 'Treasurer\\'s' — must be curly U+2019 "
        "to match the JS catalog and DB SlideDefinition.label:\n"
        + "\n".join(offenders)
    )


def test_curly_apostrophe_present_in_actual_label_owners():
    """Catalog and renderer own visible labels; bootstrap owns only empty IDs."""
    missing = []
    for path in FILES_TO_CHECK[:2]:
        text = path.read_text(encoding="utf-8")
        if CURLY not in text:
            missing.append(path.name)
    assert not missing, (
        f"Files missing curly U+2019 'Treasurer’s': {missing}. "
        "Expected the apostrophe to be normalized, not removed."
    )


def test_seed_bootstrap_emits_only_empty_catalog_shells_in_owned_sandbox(tmp_path):
    # Never import the real seed module: its top-level code writes beside itself.
    # Execute exact source copies in an owned temporary directory instead.
    for filename in ("seed_data.py", "meeting_config.py"):
        shutil.copyfile(PPT_SERVICE_DIR / filename, tmp_path / filename)
    catalog = runpy.run_path(str(tmp_path / "meeting_config.py"))["MEETING_SLIDES"]
    subprocess.run([sys.executable, "-B", str(tmp_path / "seed_data.py")],
                   cwd=tmp_path, check=True, capture_output=True, timeout=20)
    output = json.loads((tmp_path / "data" / "meeting_data.json").read_text(encoding="utf-8"))
    assert set(output) == {"slides", "enabled"}
    assert output["enabled"] == {}
    assert set(output["slides"]) == {slide["id"] for slide in catalog}
    assert output["slides"]
    assert all(shell == {} for shell in output["slides"].values())
