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
"""
import os
from pathlib import Path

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


def test_curly_apostrophe_present_in_each_file():
    """Each of the three files must contain at least one curly variant."""
    missing = []
    for path in FILES_TO_CHECK:
        text = path.read_text(encoding="utf-8")
        if CURLY not in text:
            missing.append(path.name)
    assert not missing, (
        f"Files missing curly U+2019 'Treasurer’s': {missing}. "
        "Expected the apostrophe to be normalized, not removed."
    )
