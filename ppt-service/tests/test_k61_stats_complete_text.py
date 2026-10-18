"""K61 complete-text contract on the actual stats builder and final theme fit."""
import sys
from pathlib import Path
import pytest
from pptx import Presentation
from pptx.util import Inches, Pt
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from theme import THEME_PATH
from templates_content import build_stats_slide
from template_text import fit_slide_text
from theme_runtime import apply_theme_palette


def presentation():
    return Presentation(THEME_PATH)


def texts(slide):
    return [shape.text_frame.text.replace('\v', '\n') for shape in slide.shapes if shape.has_text_frame]


def test_maximum_rows_literal_multiline_and_wide_text_survive_final_theme(tmp_path):
    prs = presentation()
    rows = [{'value': 'W' * 64, 'label': 'M' * 38 + '\n' + 'W' * 38 + '\n<b>₹1,000.00</b>', 'icon': 'chapters'} for _ in range(10)]
    title = 'W' * 160
    slide = build_stats_slide(prs, {'_k61_complete_stats': True, 'title': title, 'stats': rows})
    apply_theme_palette(prs, {'id': 'k61', 'name': 'k61', 'chromeMode': 'BASE_LAYOUT', 'fontFamily': 'Arial'})
    path = tmp_path / 'stats.pptx'
    prs.save(path)
    restored = Presentation(path).slides[-1]
    extracted = texts(restored)
    assert title in extracted
    for row in rows:
        assert extracted.count(row['value']) == 10
        assert extracted.count(row['label']) == 10
    assert len([s for s in slide.shapes if s.has_text_frame]) >= 21


def test_literal_ooxml_looking_sequences_are_not_shortened():
    prs = presentation()
    literal = '_x0041_' * 9
    slide = build_stats_slide(prs, {'_k61_complete_stats': True, 'title': '<b>literal</b>', 'stats': [{'value': literal, 'label': 'Literal & < >'}]})
    assert literal in texts(slide)


def test_unsupported_legacy_glyph_fails_visibly():
    with pytest.raises(ValueError, match='[Ss]tats.*(glyph|text|font)'):
        build_stats_slide(presentation(), {'_k61_complete_stats': True, 'title': 'Stats', 'stats': [{'value': '😀', 'label': 'Unsupported legacy'}]})


def test_impossible_final_geometry_refuses_success():
    prs = presentation()
    slide = build_stats_slide(prs, {'_k61_complete_stats': True, 'title': 'Stats', 'stats': [{'value': 'W' * 64, 'label': 'Complete value'}]})
    value = next(s for s in slide.shapes if s.has_text_frame and s.text_frame.text == 'W' * 64)
    value.width = Inches(.01)
    with pytest.raises(ValueError):
        fit_slide_text(slide, marked_only=True)


def test_readable_oversized_legacy_is_retained_or_fails_without_a_partial_slide():
    prs = presentation()
    legacy = 'W' * 20000
    with pytest.raises(ValueError):
        build_stats_slide(prs, {'_k61_complete_stats': True, 'title': 'Legacy', 'stats': [{'value': legacy, 'label': 'Preserved in storage'}]})


def test_every_accepted_character_survives_final_theme_and_saved_deck(tmp_path):
    repertoire = ''.join(chr(n) for n in range(0x20, 0x7f))
    repertoire += ''.join(chr(n) for n in range(0xa0, 0x100) if n != 0xad)
    repertoire += '\n\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20b9'
    chunks = [repertoire[n:n+60] for n in range(0,len(repertoire),60)]
    rows = [{'value':'x'+chunk,'label':'Literal '+chunk} for chunk in chunks]
    prs = presentation()
    build_stats_slide(prs, {'_k61_complete_stats':True,'title':'All accepted characters','stats':rows})
    apply_theme_palette(prs, {'id':'k61','name':'k61','chromeMode':'BASE_LAYOUT','fontFamily':'Arial'})
    target = tmp_path/'characters.pptx'
    prs.save(target)
    final_text = texts(Presentation(target).slides[-1])
    for row in rows:
        assert row['value'] in final_text
        assert row['label'] in final_text


def test_cards_baseline_unmarked_legacy_text_keeps_existing_renderer():
    # Card expansion is unchanged and passes unmarked data to this same builder.
    # The new glyph refusal must apply only to resolver-marked no-card content.
    slide = build_stats_slide(presentation(), {'title':'Saved card','stats':[{'value':'\U0001f600','label':'Legacy glyph'}]})
    assert '\U0001f600' in texts(slide)


def test_nonbreaking_spaces_fit_as_one_complete_span():
    from template_text import register_stats_text, _stats_font_for_text
    prs = presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    shape = slide.shapes.add_textbox(Inches(1),Inches(1),Inches(.8),Inches(4))
    text = 'W\u00a0W\u00a0W\u00a0W'
    frame = shape.text_frame
    frame.text = text
    frame.word_wrap = True
    frame.margin_left = frame.margin_right = 0
    paragraph = frame.paragraphs[0]
    paragraph.font.size = Pt(32)
    for run in paragraph.runs:
        run.font.size = Pt(32)
        run.font.name = 'Arial'
    register_stats_text(slide,shape,'value',text)
    fit_slide_text(slide)
    run = shape.text_frame.paragraphs[0].runs[0]
    face = _stats_font_for_text(text,run.font.size.pt,run.font.name,False,False)
    assert face.getlength(text)/20/72 <= .8
    assert run.font.size.pt < 32
    assert shape.text_frame.text == text


@pytest.mark.parametrize('newline', ['\r\n', '\r', '\n'])
def test_stats_line_endings_normalize_before_validation_and_final_fit(tmp_path, newline):
    from template_text import _stats_text_supported
    assert _stats_text_supported('First' + newline + 'Last')
    for control in ['\x00', '\t', '\v', '\f', '\x1f', '\x7f', '\x85']:
        assert not _stats_text_supported('First' + newline + control + 'Last')
        with pytest.raises(ValueError, match='Stats unsupported glyph/text'):
            build_stats_slide(presentation(), {'_k61_complete_stats': True, 'title': 'Stats',
                                               'stats': [{'value': '1' + newline + control, 'label': 'Label'}]})
    data = {'_k61_complete_stats': True, 'title': 'Stats' + newline + 'Title',
            'stats': [{'value': '1' + newline + '2', 'label': '_x000D_' + newline + 'Last'}]}
    prs = presentation()
    slide = build_stats_slide(prs, data)
    apply_theme_palette(prs, {'id': 'k61', 'name': 'k61', 'chromeMode': 'BASE_LAYOUT', 'fontFamily': 'Arial'})
    fit_slide_text(slide, marked_only=True)
    expected = ['Stats\nTitle', '1\n2', '_x000D_\nLast']
    for text in expected:
        assert text in texts(slide)
    assert [text for _, text in slide.part._k61_stats_fields.values()] == expected
    target = tmp_path / 'line-endings.pptx'
    prs.save(target)
    restored = Presentation(target).slides[-1]
    for text in expected:
        assert text in texts(restored)
    assert data['stats'][0]['value'] == '1' + newline + '2'
