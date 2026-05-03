"""C13 regression tests: title_case prefix regex must not split Dream/Drama words."""
import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from theme import title_case


def test_dream_motors_not_split():
    """'Dream Motors' must not become 'Dr. Eam Motors'."""
    assert title_case("Dream Motors") == "Dream Motors"


def test_drama_queen_not_split():
    """'Drama Queen' must not become 'Dr. Ama Queen'."""
    assert title_case("Drama Queen") == "Drama Queen"


def test_dr_binny_shah_still_works():
    """'Dr. Binny Shah' must still produce 'Dr. Binny Shah' after the regex fix."""
    assert title_case("Dr. Binny Shah") == "Dr. Binny Shah"


def test_ca_sharma_still_works():
    """'CA Sharma' must still produce 'CA Sharma' after the regex fix."""
    assert title_case("CA Sharma") == "CA Sharma"
