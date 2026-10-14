"""Installed metric-compatible faces are used on both supported font environments."""
from pathlib import Path
import sys
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import template_text
from test_k2_layout_text_guard import _font

STYLES = [(False, False, 'Regular'), (True, False, 'Bold'),
          (False, True, 'Italic'), (True, True, 'BoldItalic')]


@pytest.mark.parametrize('family,directory,basename', [
    ('Arial', '/usr/share/fonts/truetype/liberation', 'LiberationSans'),
    ('Arial', '/usr/share/fonts/truetype/liberation2', 'LiberationSans'),
    ('Calibri', '/usr/share/fonts/truetype/crosextra', 'Carlito'),
    ('Calibri', '/usr/share/fonts/truetype/carlito', 'Carlito'),
])
@pytest.mark.parametrize('bold,italic,style', STYLES)
def test_linux_distro_face_mapping_without_windows_fonts(monkeypatch, family, directory, basename, bold, italic, style):
    expected = f'{directory}/{basename}-{style}.ttf'
    monkeypatch.setattr(Path, 'is_file', lambda path: str(path).replace('\\', '/') == expected)
    monkeypatch.setattr('PIL.ImageFont.truetype', lambda path, size: SimpleNamespace(path=path, size=size))
    template_text._installed_font.cache_clear()
    try:
        actual = template_text._installed_font(family, bold, italic, 13.5)
        assert actual is not None, expected
        assert str(actual.path).replace('\\', '/') == expected
        assert actual.size == 270
        independent = _font(family, bold, 13.5, italic)
        assert str(independent.path).replace('\\', '/') == expected
        assert independent.size == 270
    finally:
        template_text._installed_font.cache_clear()


@pytest.mark.parametrize('family', ['Arial', 'Calibri'])
@pytest.mark.parametrize('bold,italic,style', STYLES)
def test_real_installed_face_matches_independent_metrics(family, bold, italic, style):
    actual = template_text._installed_font(family, bold, italic, 19.5)
    assert actual is not None, f'Missing metric-compatible {family} {style}'
    independent = _font(family, bold, 19.5, italic)
    assert Path(actual.path) == Path(independent.path)
    assert actual.getname()[1].replace(' ', '') in {
        style, 'Regular' if style == 'Regular' else style, 'Roman' if style == 'Regular' else style}
    for text in ['International Business Relationships', '123,456,789 Crores', 'WMi fj']:
        assert actual.getlength(text) == independent.getlength(text)
        measured = sum(template_text._glyph_width(c, 19.5, family, bold, italic) for c in text)
        # Production deliberately sums advances per character; oracle measures
        # the same individual characters here, not a production fitting result.
        assert measured == pytest.approx(sum(independent.getlength(c) for c in text) / 20 / 72)


def test_missing_face_uses_deliberate_compiled_width_fallback(monkeypatch):
    from templates_weekly import _member_width_in
    monkeypatch.setattr(Path, 'is_file', lambda _: False)
    template_text._installed_font.cache_clear()
    template_text._glyph_width.cache_clear()
    try:
        for family in ['Arial', 'Calibri']:
            assert template_text._installed_font(family, True, True, 19.5) is None
            for char in 'WMif 9':
                assert template_text._glyph_width(char, 19.5, family, True, True) == pytest.approx(
                    _member_width_in(char, 19.5, family, True) * 1.01)
    finally:
        template_text._installed_font.cache_clear()
        template_text._glyph_width.cache_clear()
