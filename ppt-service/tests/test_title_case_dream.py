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


# C13 all-caps DB input regression: all-caps words must not be split
def test_dream_motors_all_caps_not_split():
    """'DREAM MOTORS' (all-caps DB input) must not become 'Dr. Eam Motors'."""
    assert title_case("DREAM MOTORS") == "Dream Motors"


def test_drama_club_all_caps_not_split():
    """'DRAMA CLUB' (all-caps DB input) must not become 'Dr. Ama Club'."""
    assert title_case("DRAMA CLUB") == "Drama Club"


def test_dr_binny_shah_all_caps_normalized():
    """'DR BINNY SHAH' (all-caps prefix + name) must normalize to 'Dr. Binny Shah'."""
    assert title_case("DR BINNY SHAH") == "Dr. Binny Shah"


def test_title_case_capitalizes_words_after_brackets_slashes_and_dashes():
    assert title_case("PICKLE & SPICES (MANUFACTURER & TRADER)") == "Pickle & Spices (Manufacturer & Trader)"
    assert title_case("AOEM (APOGEE - OVERSEAS EDUCATION MENTORING)") == "Aoem (Apogee - Overseas Education Mentoring)"
    assert title_case("KRISHNA GIFTS(HOUSE OF CORPORATE GIFTS)") == "Krishna Gifts(House Of Corporate Gifts)"
    assert title_case("A/B [C]") == "A/B [C]"
